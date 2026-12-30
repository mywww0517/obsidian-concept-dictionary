# Concept Dictionary for Obsidian

An Obsidian plugin that automatically highlights mentions of concepts from your personal dictionary. Hover to preview a concept and click to open its note. The plugin keeps your original Markdown unchanged.

## Features

- Indexes Markdown notes marked with `type: concept` in the configured concept folder.
- Matches each concept's filename and YAML `aliases`, ignoring English letter case.
- Highlights mentions in reading and editing views, with hover preview and click-to-open navigation.
- Skips YAML frontmatter, code, and existing Markdown links.
- Keeps all concept data in your vault. No remote service or model is required.

## Install

### BRAT

1. Install and enable [BRAT](https://github.com/TfTHacker/obsidian42-brat) in Obsidian.
2. In BRAT, choose **Add Beta plugin** and enter `mywww0517/obsidian-concept-dictionary`.
3. Install the latest release, then enable **Concept Dictionary** in Obsidian's Community Plugins settings.

The GitHub release includes `manifest.json`, `main.js`, and `styles.css` for BRAT.

### Manual

Download `manifest.json`, `main.js`, and `styles.css` from the [latest release](https://github.com/mywww0517/obsidian-concept-dictionary/releases/latest) into `<vault>/.obsidian/plugins/concept-dictionary/`, then enable the plugin in Obsidian.

## Use

- Run **Concept Dictionary: Create concept** from the command palette to create a concept note.
- Concept notes are stored in `Concepts/` by default. Change the folder in the plugin settings.
- A note is indexed only when it is in the configured folder and has `type: concept` in its YAML frontmatter.
- The filename is the main concept name. Add alternate names under `aliases` and a short hover description under `summary`.
- Run **Concept Dictionary: Rebuild concept index** to refresh the index manually.
- Enable Obsidian's **Page preview** core plugin to use hover previews. A native tooltip shows the summary as well.

Example concept note:

```markdown
---
type: concept
aliases:
  - LCEL
  - LangChain Expression Language
summary: LangChain's expression language for composing model calls and other steps.
---

Write your detailed notes here.
```

Names or aliases shared by multiple concepts are skipped to avoid incorrect links. When matches overlap, the longer term takes precedence.

## Build from source

```sh
npm install
npm run build
```

The production bundle is written to `main.js`. During development, `npm run dev` creates a development bundle with an inline source map.

---

# Obsidian 个人概念词典

一个 Obsidian 插件，用于自动高亮个人概念库中的术语。悬停可以预览概念，点击可以打开概念笔记。插件不会改写原始 Markdown 内容。

## 功能

- 索引配置目录中带有 `type: concept` 标记的 Markdown 笔记。
- 根据文件名和 YAML `aliases` 匹配概念，英文大小写不敏感。
- 在阅读视图和编辑视图中高亮概念，支持悬停预览和点击跳转。
- 跳过 YAML frontmatter、代码和已有 Markdown 链接。
- 概念数据保存在当前 vault 中，不需要远程服务或模型。

## 安装

### 使用 BRAT

1. 在 Obsidian 中安装并启用 [BRAT](https://github.com/TfTHacker/obsidian42-brat)。
2. 在 BRAT 中选择 **Add Beta plugin**，输入 `mywww0517/obsidian-concept-dictionary`。
3. 安装最新发行版，然后在 Obsidian 的第三方插件设置中启用 **Concept Dictionary**。

GitHub Release 会附带 BRAT 所需的 `manifest.json`、`main.js` 和 `styles.css`。

### 手动安装

从[最新发行版](https://github.com/mywww0517/obsidian-concept-dictionary/releases/latest)下载 `manifest.json`、`main.js` 和 `styles.css`，放入 `<vault>/.obsidian/plugins/concept-dictionary/`，然后在 Obsidian 中启用插件。

## 使用

- 在命令面板运行 **Concept Dictionary: Create concept** 创建概念笔记。
- 默认将概念保存到 `Concepts/`。可以在插件设置中修改目录。
- 只有位于配置目录且 YAML frontmatter 中包含 `type: concept` 的笔记会被索引。
- 文件名是概念主名称。用 `aliases` 添加别名，用 `summary` 添加悬停时显示的简短解释。
- 运行 **Concept Dictionary: Rebuild concept index** 手动重建索引。
- 启用 Obsidian 内置的 **Page preview** 核心插件以使用悬停预览。即使未启用，浏览器原生提示也会显示概念摘要。

概念笔记示例：

```markdown
---
type: concept
aliases:
  - LCEL
  - LangChain Expression Language
summary: LangChain 中用于组合模型调用步骤的表达式语言。
---

在这里记录详细笔记。
```

多个概念使用相同名称或别名时会跳过该匹配，避免错误跳转。多个匹配重叠时优先采用较长的词条。

## 从源码构建

```sh
npm install
npm run build
```

生产构建会生成 `main.js`。开发时运行 `npm run dev`，生成带内联 source map 的开发构建。
