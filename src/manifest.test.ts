import { describe, it, expect } from "vitest"
import manifest from "../manifest.json"

describe("manifest", () => {
  it("符合 GeWu 外部插件 manifest 契约（常驻兼容层）", () => {
    expect(manifest.id).toMatch(/^plugin-[a-z0-9-]+$/)
    expect(manifest.name).toBe("Logseq 属性兼容")
    expect(manifest.version).toBe("0.2.0")
    expect(manifest.minAppVersion).toBe("0.53.0")
    expect(manifest.background).toBe(true)
    expect(manifest.capabilities).toEqual([])
    expect(manifest.emits).toContain("markdown-editor:virtual-frontmatter-changed")
    expect(Array.isArray(manifest.handles)).toBe(true)
  })
})
