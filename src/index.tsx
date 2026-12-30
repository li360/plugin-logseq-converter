/**
 * plugin-logseq-converter — Logseq 头部属性兼容层（v0.2.0）
 *
 * 常驻后台挂载（background: true）：订阅 editor:live-changed，把当前文件顶部连续的
 * key:: value 属性块翻译为等价 YAML 信息头，发布到编辑器的通用虚拟信息头槽位
 * sharedState["markdown-editor:virtual-frontmatter:<containerId>"]。
 * 原文件一字不改，Logseq 仍可正常读写；信息头面板编辑经 apply 回调按 key:: 格式写回。
 * 通过「插件管理 → 已安装 → 打开」可查看当前文件的翻译对照与生效状态。
 */
import { useEffect, useRef, useState, type CSSProperties } from "react"
import type { EditorLiveState, PluginContext, PluginManifest } from "plugin-protocol"
import { applyYamlToLogseqHeader, isMarkdownPath, translateLogseqHeader } from "./convert"

const VIRTUAL_KEY_PREFIX = "markdown-editor:virtual-frontmatter:"
const VIRTUAL_CHANGED_EVENT = "markdown-editor:virtual-frontmatter-changed"
const VIRTUAL_SOURCE = "Logseq 兼容层"

interface VirtualFrontmatter {
  path: string
  yaml: string
  source: string
  headerLength?: number
  rawHeader?: string
  apply?: (nextDocument: string, originalContent: string) => string | null
}

interface PreviewState {
  path: string
  rawHeader: string
  yaml: string
  emptyKeys: string[]
}

const btn: CSSProperties = {
  padding: "6px 12px", border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)",
  background: "transparent", color: "var(--color-text-primary)", cursor: "pointer",
  fontSize: "var(--font-size-sm)",
}

export function LogseqCompat({ containerId, emit, on, sharedState, containers }: PluginContext) {
  const isBackground = containerId === "__background__"
  const [preview, setPreview] = useState<PreviewState | null>(null)
  const lastLogRef = useRef("")

  const log = (message: string) => {
    emit("log:entry", { timestamp: new Date().toISOString(), level: "info", source: "logseq-compat", message })
  }

  useEffect(() => {
    if (!on) return
    const handleLive = (payload: EditorLiveState, source: "event" | "catchup") => {
      if (!payload?.path || !isMarkdownPath(payload.path)) {
        const key = `skip:${source}:${payload?.path ?? "(无路径)"}`
        if (lastLogRef.current !== key) {
          lastLogRef.current = key
          log(`忽略非 Markdown 路径: ${payload?.path ?? "(无路径)"}`)
        }
        return
      }
      const translated = translateLogseqHeader(payload.content)
      const vf: VirtualFrontmatter | null = translated.hasHeader
        ? {
            path: payload.path,
            yaml: translated.yaml,
            source: VIRTUAL_SOURCE,
            headerLength: translated.headerText.length,
            rawHeader: translated.headerText,
            apply: (nextDocument, originalContent) => applyYamlToLogseqHeader(nextDocument, originalContent),
          }
        : null

      // 同一路径的连续按键不重复打印，只在路径或命中状态变化时记录
      const logKey = `${source}|${payload.containerId}|${payload.path}|${translated.hasHeader}`
      if (lastLogRef.current !== logKey) {
        lastLogRef.current = logKey
        log(
          `${source} containerId=${payload.containerId} path=${payload.path} ` +
          `hasHeader=${translated.hasHeader} properties=${translated.properties.length} yaml=${translated.yaml.length} headerLength=${translated.headerText.length}`,
        )
      }

      if (isBackground) {
        sharedState?.set(`${VIRTUAL_KEY_PREFIX}${payload.containerId}`, vf)
        emit(VIRTUAL_CHANGED_EVENT, { containerId: payload.containerId, provider: "plugin-logseq-converter" })
      } else {
        setPreview(
          translated.hasHeader
            ? {
                path: payload.path,
                rawHeader: translated.headerText,
                yaml: translated.yaml,
                emptyKeys: translated.emptyKeys,
              }
            : null,
        )
      }
    }

    if (isBackground) log("常驻兼容层已挂载并订阅 editor:live-changed")
    const off = on("editor:live-changed", (payload: EditorLiveState) => handleLive(payload, "event"))

    // 订阅前编辑器可能已发出首条 editor:live-changed（React effect 按组件树顺序执行，
    // 后台插件排在编辑器之后）。从共享状态补偿读取各容器当前编辑态，消除这一竞态。
    const ids = Array.from(new Set(["c4", ...(containers?.map((c) => c.containerId) ?? [])]))
    for (const id of ids) {
      const live = sharedState?.get<EditorLiveState | null>(`editor:live:${id}`)
      if (live?.path) handleLive(live, "catchup")
    }
    return off
  }, [isBackground, on, sharedState, emit, containers])

  if (isBackground) return null

  // 可见面板 — 状态与翻译对照（不是主入口；兼容层已在后台自动生效）
  // 必须每次 render 重新构造局部数组：此前对 useState 数组 push 会随重渲染累积重复行
  const ids = Array.from(new Set(["c4", ...(containers?.map((c) => c.containerId) ?? [])]))
  const activePaths: string[] = []
  let lastActiveVf: VirtualFrontmatter | null = null
  for (const id of ids) {
    const vf = sharedState?.get<VirtualFrontmatter | null>(`${VIRTUAL_KEY_PREFIX}${id}`)
    if (vf?.path) {
      activePaths.push(`${id}: ${vf.path.split(/[\\/]/).pop()}`)
      if (!lastActiveVf) lastActiveVf = vf
    }
  }
  // 从「打开」进入时编辑器可能已让出 c4 并清空 editor:live:*，
  // 此时退回展示 sharedState 中最近一次生效的虚拟信息头对照，避免空占位
  const display: PreviewState | null = preview ?? (
    lastActiveVf?.rawHeader
      ? { path: lastActiveVf.path, rawHeader: lastActiveVf.rawHeader, yaml: lastActiveVf.yaml, emptyKeys: [] }
      : null
  )

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: 20, height: "100%", boxSizing: "border-box", overflow: "auto" }}>
      <div>
        <div style={{ fontSize: "var(--font-size-xl)", fontWeight: 600 }}>Logseq 属性兼容 · 状态与翻译对照</div>
        <div style={{ fontSize: "var(--font-size-sm)", color: "var(--color-text-secondary)", marginTop: 6, lineHeight: 1.7 }}>
          兼容层已在后台自动生效，<strong>无需在此操作</strong>。本面板仅用于查看当前生效状态，以及 Logseq 原文与标准 YAML 信息头的对应关系。
          打开含 <code>key:: value</code> 头部的笔记时，编辑器信息头面板会直接显示等价 YAML，<strong>原始文件不改写</strong>；
          在信息头面板中修改属性会按原 <code>key::</code> 格式写回，正文一字不动。
        </div>
      </div>

      <div style={{ padding: 12, background: "var(--color-bg-secondary)", borderRadius: "var(--radius-sm)", fontSize: "var(--font-size-sm)", lineHeight: 1.6 }}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>当前生效状态</div>
        {activePaths.length > 0
          ? activePaths.map((p) => <div key={p}>✓ {p}</div>)
          : <div style={{ color: "var(--color-text-secondary)" }}>当前无生效中的 Logseq 虚拟信息头。请在 Markdown 编辑器中打开一份带 <code>key::</code> 头部的笔记。</div>}
      </div>

      {display ? (
        <>
          <div style={{ fontSize: "var(--font-size-sm)", color: "var(--color-text-secondary)" }}>
            最近生效文件：<strong>{display.path.split(/[\\/]/).pop()}</strong>
            {display.emptyKeys.length > 0 && ` · ${display.emptyKeys.length} 个空值键（输出为空值行，可在面板中补全）`}
          </div>
          <div style={{ display: "flex", gap: 12, minHeight: 160 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: "var(--font-size-sm)", fontWeight: 600, marginBottom: 6 }}>Logseq 原文（key::）</div>
              <pre style={{ margin: 0, padding: 10, background: "var(--color-bg-secondary)", borderRadius: "var(--radius-sm)", overflow: "auto", maxHeight: 280, fontSize: "var(--font-size-sm)", lineHeight: 1.6 }}>
                {display.rawHeader}
              </pre>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: "var(--font-size-sm)", fontWeight: 600, marginBottom: 6 }}>GeWu 标准信息头（YAML）</div>
              <pre style={{ margin: 0, padding: 10, background: "var(--color-bg-secondary)", borderRadius: "var(--radius-sm)", overflow: "auto", maxHeight: 280, fontSize: "var(--font-size-sm)", lineHeight: 1.6 }}>
                {`---\n${display.yaml}\n---`}
              </pre>
            </div>
          </div>
        </>
      ) : (
        <div style={{ padding: 16, border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", fontSize: "var(--font-size-sm)", color: "var(--color-text-secondary)", lineHeight: 1.6 }}>
          尚未捕获到 Logseq 头部属性。在 Markdown 编辑器中打开含 <code>key::</code> 头部的笔记后，这里会显示原文与标准信息头的对照。
        </div>
      )}

      <div style={{ fontSize: "var(--font-size-sm)", color: "var(--color-text-disabled)", lineHeight: 1.6 }}>
        边界：若文件已有 YAML frontmatter，则优先使用文件自身信息头，兼容层不介入；正文中的条目级 <code>key::</code> 属性始终不动。
      </div>
      <div>
        <button style={btn} onClick={() => emit("overlay:close", null)}>关闭</button>
      </div>
    </div>
  )
}

const manifest: PluginManifest = {
  id: "plugin-logseq-converter",
  name: "Logseq 属性兼容",
  version: "0.2.0",
  icon: "🔄",
  description: "常驻兼容层：Logseq 头部 key:: 属性翻译为标准信息头供编辑器使用，不改写原文件",
  author: "GeWu 社区插件",
  minAppVersion: "0.52.0",
  background: true,
  component: LogseqCompat,
  emits: [VIRTUAL_CHANGED_EVENT, "overlay:close"],
  handles: [],
  capabilities: [],
  helpContent: "安装后自动生效：打开含 Logseq 头部 key:: 属性的 .md 时，信息头面板显示等价标准 YAML；编辑将按原 key:: 格式写回，正文不动。",
}

export default manifest
