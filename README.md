# plugin-logseq-converter

GeWu 独立插件：**Logseq 属性兼容层**（不改写原始文件）。

**定位**：Logseq 用户仍用 Logseq，GeWu 通过插件兼容其头部 `key::` 属性，不竞争、不迁移、不进本体解析链；未安装插件的用户完全不受影响。

## 工作原理

安装并启用后，插件以 `background: true` 常驻挂载，订阅 `editor:live-changed`：

1. 打开含 Logseq 头部属性的 `.md` 时，把文件顶部连续的 `key:: value` 属性块翻译为等价 YAML 信息头，发布到编辑器的通用虚拟信息头槽位 `sharedState["markdown-editor:virtual-frontmatter:<containerId>"]`；
2. GeWu 信息头面板、视图路由、标签与别名同步按该 YAML 直接使用（面板顶部标注「来源：Logseq 兼容层」）；**原始文件字节不变**，Logseq 仍可正常读写；
3. 在信息头面板中修改属性时，插件 `apply` 回调将新 YAML 写回顶部 `key::` 行，保持 Logseq 原格式，正文与前导空行一字不动。

```logseq
alias:: 移动云MAS, 移动短信平台
tags:: 业务信息, business, 
url:: http://112.35.2.24/masmgc/login,  http://mas.10086.cn/login
supplier:: 
```

翻译为 GeWu 信息头视图：

```yaml
---
alias: [移动云MAS, 移动短信平台]
tags: [业务信息, business]
url: ["http://112.35.2.24/masmgc/login", "http://mas.10086.cn/login"]
supplier:
---
```

## 安装

- 需要 GeWu **0.53.0 及以上**（宿主提供 `background` 常驻挂载与虚拟信息头扩展点）。
- 在 GeWu「工具 → 插件管理 → 社区」搜索「Logseq 属性兼容」直接安装；或下载 Release 的 `gewu-plugin.zip` 通过「从文件安装」导入。

## 使用入口

- **自动生效**：安装启用后无需手动打开，直接打开 Logseq 笔记即可。
- **查看对照**：`工具 → 插件管理 → 已安装 → Logseq 属性兼容 → 打开`，查看当前生效状态与原文/标准信息头对照。

## 护栏

- 只处理文件顶部连续 `key::` 属性块，正文中的条目级 `key::` 属性不动；
- 文件已有 YAML frontmatter 时，兼容层不介入；
- 空值属性输出 `key:` 行以便补全，不静默丢弃；
- 仅使用事件总线与 sharedState，不申请 `kmgr` 读写权限，不写盘、不联网。

## 开发

```powershell
npm install
npm run typecheck
npm test
npm run build
```

构建产物 `dist/index.js` + `dist/manifest.json`；宿主运行时由共享代理提供（`react` / `plugin-protocol` / `kmgr-api` / `workspace` 保持 external）。
