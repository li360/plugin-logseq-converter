/**
 * Logseq 头部 key:: 属性块 ⇄ 标准 YAML frontmatter 双向翻译（纯函数）
 *
 * 定位：兼容层，不改写原始文件。只处理文件开头连续的属性行，
 * 绝不扫描正文中的条目级 key:: 属性；属性块之外的正文一字不动。
 * 输出格式对齐 GeWu frontmatter.ts（行内数组 + 同规则引号转义），
 * 面板编辑后按原格式写回 `key:: value` 行，Logseq 与 GeWu 均可继续读取。
 */

export interface LogseqProperty {
  key: string
  values: string[]
  raw: string
}

export interface ParsedHeader {
  /** 属性块之前的前导空行（原样） */
  prefix: string
  properties: LogseqProperty[]
  /** 属性块原文（逐行含原换行，用于精确替换） */
  headerText: string
  /** 属性块之后的正文（原样） */
  suffix: string
}

export interface TranslationResult {
  hasHeader: boolean
  /** 等价 YAML 信息头正文（不含 `---` 围栏） */
  yaml: string
  headerText: string
  /** 属性块之后的正文（原样） */
  suffix: string
  properties: LogseqProperty[]
  /** 值为空的属性键（仍输出 `key:` 以便在面板中编辑） */
  emptyKeys: string[]
}

/** 始终以数组形式输出的键（标签 / 别名） */
const ALWAYS_LIST_KEYS = new Set(["tags", "alias", "aliases"])

const HEADER_LINE_RE = /^([\p{L}_][\p{L}\p{N}_-]*)::[ \t]*(.*)$/u
const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/

/** 拆分已有 YAML frontmatter（不改动原文） */
export function splitFrontmatter(text: string): { frontmatter: string | null; body: string } {
  const m = text.match(FRONTMATTER_RE)
  if (!m) return { frontmatter: null, body: text }
  return { frontmatter: m[1], body: text.slice(m[0].length) }
}

/** 仅处理 Markdown 笔记文件 */
export function isMarkdownPath(path: string): boolean {
  return /\.(md|markdown)$/i.test(path)
}

/** 逗号分隔值：trim、去空项、去重、保序 */
export function parseValues(raw: string): string[] {
  const out: string[] = []
  for (const part of raw.split(",")) {
    const v = part.trim()
    if (v && !out.includes(v)) out.push(v)
  }
  return out
}

/** 与 GeWu frontmatter.ts::formatValue 同规则：仅对 YAML 敏感值加引号 */
function formatYamlValue(value: string): string {
  if (value === "") return '""'
  const needsQuote = /[\s:,[\]{}#"'\n]/.test(value) || /^[-?:!&*%@`|>]/.test(value)
  return needsQuote ? JSON.stringify(value) : value
}

function formatYamlLine(key: string, values: string[]): string {
  if (values.length === 0) return `${key}:`
  if (values.length > 1 || ALWAYS_LIST_KEYS.has(key.toLowerCase())) {
    return `${key}: [${values.map(formatYamlValue).join(", ")}]`
  }
  return `${key}: ${formatYamlValue(values[0])}`
}

/** 解析 YAML 顶层单键值（行内数组 / 标量 / 空值；缩进与注释忽略） */
export function parseYamlEntries(yaml: string): Array<{ key: string; values: string[] }> {
  const out: Array<{ key: string; values: string[] }> = []
  for (const rawLine of yaml.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith("#") || /^\s/.test(rawLine)) continue
    const m = line.match(/^([^:\s#][^:]*):(?:\s+(.*))?$/)
    if (!m) continue
    const key = m[1].trim()
    const rest = (m[2] ?? "").trim()
    if (rest === "") {
      out.push({ key, values: [] })
      continue
    }
    const inline = rest.match(/^\[(.*)\]$/)
    if (inline) {
      // 行内数组按逗号切分，兼容带引号的值
      const values = parseInlineArray(inline[1])
      out.push({ key, values })
    } else {
      out.push({ key, values: [unquoteYaml(rest)] })
    }
  }
  return out
}

function parseInlineArray(inner: string): string[] {
  const values: string[] = []
  let buf = ""
  let quoted: '"' | "'" | null = null
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]
    if (quoted) {
      if (ch === "\\" && quoted === '"' && i + 1 < inner.length) {
        buf += ch + inner[++i]
        continue
      }
      if (ch === quoted) quoted = null
      buf += ch
    } else if (ch === '"' || ch === "'") {
      quoted = ch
      buf += ch
    } else if (ch === ",") {
      const v = unquoteYaml(buf.trim())
      if (v && !values.includes(v)) values.push(v)
      buf = ""
    } else {
      buf += ch
    }
  }
  const last = unquoteYaml(buf.trim())
  if (last && !values.includes(last)) values.push(last)
  return values
}

function unquoteYaml(raw: string): string {
  const s = raw.trim()
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    try { return JSON.parse(s) as string } catch { return s.slice(1, -1) }
  }
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) return s.slice(1, -1)
  return s
}

/** 只解析文件开头连续 key:: 属性块；空白行之后即停止，不误伤正文 */
export function parseLogseqHeader(text: string): ParsedHeader {
  const normalized = text.replace(/^\uFEFF/, "")
  const lines = normalized.split(/(?<=\n)/)
  let start = 0
  while (start < lines.length && lines[start].trim() === "") start++
  const prefix = lines.slice(0, start).join("")
  let end = start
  const properties: LogseqProperty[] = []
  while (end < lines.length) {
    const line = lines[end].replace(/\r?\n$/, "")
    const m = line.match(HEADER_LINE_RE)
    if (!m) break
    properties.push({ key: m[1], values: parseValues(m[2]), raw: line })
    end++
  }
  return {
    prefix,
    properties,
    headerText: lines.slice(start, end).join(""),
    suffix: lines.slice(end).join(""),
  }
}

/** 将 Logseq 头部属性块翻译为等价 YAML 信息头（不改写原文件） */
export function translateLogseqHeader(text: string): TranslationResult {
  const { frontmatter } = splitFrontmatter(text)
  const parsed = parseLogseqHeader(frontmatter === null ? text : frontmatter)
  const emptyKeys: string[] = []
  for (const p of parsed.properties) if (p.values.length === 0) emptyKeys.push(p.key)
  const yaml = parsed.properties.map((p) => formatYamlLine(p.key, p.values)).join("\n")
  return {
    hasHeader: parsed.properties.length > 0,
    yaml,
    headerText: parsed.headerText,
    suffix: parsed.suffix,
    properties: parsed.properties,
    emptyKeys,
  }
}

/**
 * 把信息头面板编辑后的新文档（含虚拟 YAML 头）写回原 Logseq 格式。
 * 只替换顶部属性块，正文与前导空行一字不动；返回 null 表示拒绝写回。
 */
export function applyYamlToLogseqHeader(nextDocument: string, originalText: string): string | null {
  const { frontmatter } = splitFrontmatter(nextDocument)
  if (frontmatter === null) return null
  const entries = parseYamlEntries(frontmatter)
  const original = parseLogseqHeader(originalText)
  if (original.properties.length === 0) return null

  const eol = original.headerText.includes("\r\n") ? "\r\n" : "\n"
  const hadTrailingEol = original.headerText.endsWith("\n")
  const lines = entries.map((e) => {
    const key = e.key.replace(/\s+/g, "")
    if (!/^[\p{L}_][\p{L}\p{N}_-]*$/u.test(key)) return null
    return `${key}::${e.values.length > 0 ? " " + e.values.join(", ") : ""}`
  })
  if (lines.some((l) => l === null)) return null
  const newHeader = lines.length > 0
    ? lines.join(eol) + (hadTrailingEol ? eol : "")
    : ""
  return original.prefix + newHeader + original.suffix
}
