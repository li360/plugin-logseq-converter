# plugin-logseq-converter 子项目

**目录：** `E:\GeWu\plugin-logseq-converter`（独立外部插件仓库，与 `MyProj` 平级）
**职责：** Logseq 头部 `key:: value` 属性块的**运行时兼容层**：翻译为标准 YAML 供 GeWu 编辑器使用，不改写原始文件；面板编辑按原 `key::` 格式写回。

## 边界

- 不修改 `MyProj` 中的 Logseq 解析逻辑；不挂接宿主导入主链；不申请 `kmgr` 权限。
- 依赖 `PluginManifest.background` 常驻挂载（`containerId === "__background__"`），订阅 `editor:live-changed`，通过 `sharedState["markdown-editor:virtual-frontmatter:<containerId>"]` + `markdown-editor:virtual-frontmatter-changed` 与 Markdown 编辑器交互。
- 输出格式与 `MyProj/packages/plugin-markdown-editor/src/frontmatter.ts` 对齐（行内数组 + 同规则引号转义）；写回格式与 Logseq 对齐（`key:: v1, v2`）。
- 只处理顶部连续属性块；正文与前导空行一字不动；已有 YAML frontmatter 时不介入。

## 文件

```text
src/convert.ts        ← 纯函数双向翻译（核心事实源）
src/convert.test.ts   ← 覆盖真实 Logseq 案例、往返保真、CRLF、正文安全
src/index.tsx         ← 常驻兼容层 + 可见对照面板 + manifest default export
src/manifest.test.ts  ← manifest 契约测试
manifest.json         ← 外部插件声明（background: true，无 kmgr 权限）
build.mjs             ← esbuild 打包，宿主运行时 external
```
