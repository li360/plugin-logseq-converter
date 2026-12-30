import { describe, expect, it } from "vitest"
import { applyYamlToLogseqHeader, isMarkdownPath, parseLogseqHeader, parseYamlEntries, translateLogseqHeader } from "./convert"

const SAMPLE_A = `alias:: 网络安全等保测评, 
tags:: 业务信息, business, 
log_url:: 
supplier:: 
access:: 
type:: 
status:: 
host:: 
application::
describe::
`

const SAMPLE_B = `alias:: 移动云MAS, 移动短信平台
tags:: 业务信息, business, 
url:: http://112.35.2.24/masmgc/login,  http://mas.10086.cn/login
supplier:: 
access:: 
type:: 
parent:: 
year:: 
status:: 
host:: 
path:: 
application::
describe::
`

const BODY = "\n# 正文标题\n\n这里还有一条 status:: 不改动的条目级属性。\n"

describe("isMarkdownPath", () => {
  it("仅匹配 .md / .markdown", () => {
    expect(isMarkdownPath("D:/notes/a.md")).toBe(true)
    expect(isMarkdownPath("D:/notes/a.markdown")).toBe(true)
    expect(isMarkdownPath("D:/notes/a.MD")).toBe(true)
    expect(isMarkdownPath("D:/notes/a.txt")).toBe(false)
  })
})

describe("translateLogseqHeader", () => {
  it("翻译用户样例 A：多值、尾逗号、空值键", () => {
    const r = translateLogseqHeader(SAMPLE_A)
    expect(r.hasHeader).toBe(true)
    expect(r.yaml).toBe("alias: [网络安全等保测评]\ntags: [业务信息, business]\nlog_url:\nsupplier:\naccess:\ntype:\nstatus:\nhost:\napplication:\ndescribe:")
    expect(r.emptyKeys).toEqual(["log_url", "supplier", "access", "type", "status", "host", "application", "describe"])
  })

  it("翻译用户样例 B：多 URL 按 YAML 敏感规则加引号", () => {
    const r = translateLogseqHeader(SAMPLE_B)
    expect(r.yaml).toBe("alias: [移动云MAS, 移动短信平台]\ntags: [业务信息, business]\nurl: [\"http://112.35.2.24/masmgc/login\", \"http://mas.10086.cn/login\"]\nsupplier:\naccess:\ntype:\nparent:\nyear:\nstatus:\nhost:\npath:\napplication:\ndescribe:")
  })

  it("只翻译顶部连续属性块，正文一字不动；已有 YAML 头时不翻译", () => {
    const text = SAMPLE_B + BODY
    const r = translateLogseqHeader(text)
    expect(r.headerText).toBe(SAMPLE_B)
    expect(text.endsWith(r.suffix)).toBe(true)
    expect(r.suffix).toBe(BODY)
    expect(translateLogseqHeader(`---\ntags: [a]\n---\n${SAMPLE_A}`).hasHeader).toBe(false)
  })
})

describe("applyYamlToLogseqHeader", () => {
  it("面板编辑后写回 key:: 行，正文与前导空行一字不动", () => {
    const original = "\n" + SAMPLE_A + BODY
    const r = translateLogseqHeader(original)
    const virtualDoc = `---\n${r.yaml}\n---\n${original}`
    // 模拟面板新增属性并修改 tags
    const nextYaml = r.yaml.replace("tags: [业务信息, business]", "tags: [业务信息, 安全]") + "\nowner: 张三"
    const applied = applyYamlToLogseqHeader(`---\n${nextYaml}\n---\n${original}`, original)
    expect(applied).not.toBeNull()
    expect(applied?.startsWith("\nalias:: 网络安全等保测评\ntags:: 业务信息, 安全\n")).toBe(true)
    expect(applied).toContain("owner:: 张三")
    expect(applied?.endsWith(BODY)).toBe(true)
  })

  it("往返语义保真：属性键值一致、正文一字不动、不产生 YAML 围栏", () => {
    const original = SAMPLE_B + BODY
    const before = parseLogseqHeader(original)
    const r = translateLogseqHeader(original)
    const applied = applyYamlToLogseqHeader(`---\n${r.yaml}\n---\n${original}`, original)
    expect(applied).not.toContain("---")
    expect(applied?.endsWith(BODY)).toBe(true)
    const after = parseLogseqHeader(applied!)
    expect(after.properties.map((p) => [p.key, p.values])).toEqual(
      before.properties.map((p) => [p.key, p.values]),
    )
  })

  it("删除全部属性时移除头部块，正文保留", () => {
    const original = SAMPLE_A + BODY
    const applied = applyYamlToLogseqHeader("---\n\n---\n" + original, original)
    expect(applied).toBe(BODY)
  })

  it("保留 CRLF 行尾", () => {
    const original = "alias:: A\r\ntags:: x, y\r\n\r\n正文\r\n"
    const r = translateLogseqHeader(original)
    const applied = applyYamlToLogseqHeader(`---\n${r.yaml}\n---\n${original}`, original)
    expect(applied).toBe(original)
  })

  it("解析行内数组与引号值", () => {
    expect(parseYamlEntries('tags: [业务信息, "a, b"]\nurl: "http://x/y"\nempty:')).toEqual([
      { key: "tags", values: ["业务信息", "a, b"] },
      { key: "url", values: ["http://x/y"] },
      { key: "empty", values: [] },
    ])
  })
})
