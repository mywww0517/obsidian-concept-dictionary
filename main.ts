import {
	App,
	Editor,
	MarkdownPostProcessorContext,
	MarkdownView,
	Modal,
	Notice,
	Plugin,
	PluginSettingTab,
	Setting,
	TFile,
} from "obsidian";
import { Extension, StateEffect } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate } from "@codemirror/view";

interface ConceptDictionarySettings {
	conceptFolder: string;
}

interface ConceptEntry {
	file: TFile;
	name: string;
	summary: string;
	aliases: string[];
}

interface MatchEntry {
	start: number;
	end: number;
	concept: ConceptEntry;
}

const DEFAULT_SETTINGS: ConceptDictionarySettings = {
	conceptFolder: "Concepts",
};

const CONCEPT_INDEX_CHANGED = StateEffect.define<void>();
const HOVER_SOURCE = "concept-dictionary";

export default class ConceptDictionaryPlugin extends Plugin {
	settings: ConceptDictionarySettings = DEFAULT_SETTINGS;
	private concepts: ConceptEntry[] = [];
	private matchMap = new Map<string, ConceptEntry[]>();
	private refreshTimer: number | undefined;

	async onload(): Promise<void> {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
		this.rebuildIndex();
		this.app.workspace.onLayoutReady(() => this.refreshIndexSoon());

		this.registerHoverLinkSource(HOVER_SOURCE, {
			display: "Concept Dictionary",
			defaultMod: false,
		});

		this.registerMarkdownPostProcessor((element, context) => {
			this.linkRenderedText(element, context);
		});

		this.registerEditorExtension(this.createEditorExtension());
		this.addSettingTab(new ConceptDictionarySettingTab(this.app, this));

		this.addCommand({
			id: "create-concept",
			name: "Create concept",
			callback: () => new CreateConceptModal(this.app, this).open(),
		});
		this.addCommand({
			id: "rebuild-concept-index",
			name: "Rebuild concept index",
			callback: () => {
				this.rebuildIndex();
				this.refreshEditors();
				new Notice(`Indexed ${this.concepts.length} concepts`);
			},
		});

		this.registerEvent(this.app.vault.on("create", () => this.refreshIndexSoon()));
		this.registerEvent(this.app.vault.on("delete", () => this.refreshIndexSoon()));
		this.registerEvent(this.app.vault.on("rename", () => this.refreshIndexSoon()));
		this.registerEvent(this.app.metadataCache.on("changed", () => this.refreshIndexSoon()));
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		this.rebuildIndex();
		this.refreshEditors();
	}

	private refreshIndexSoon(): void {
		window.clearTimeout(this.refreshTimer);
		this.refreshTimer = window.setTimeout(() => {
			this.rebuildIndex();
			this.refreshEditors();
		}, 50);
	}

	onunload(): void {
		window.clearTimeout(this.refreshTimer);
	}

	private rebuildIndex(): void {
		const folder = normalizeFolder(this.settings.conceptFolder);
		const entries: ConceptEntry[] = [];
		const map = new Map<string, ConceptEntry[]>();

		for (const file of this.app.vault.getMarkdownFiles()) {
			if (folder && file.path !== folder && !file.path.startsWith(`${folder}/`)) continue;
			const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
			if (String(frontmatter?.type ?? "").toLowerCase() !== "concept") continue;

			const aliases = normalizeAliases(frontmatter?.aliases);
			const entry: ConceptEntry = {
				file,
				name: file.basename,
				summary: typeof frontmatter?.summary === "string" ? frontmatter.summary.trim() : "",
				aliases,
			};
			entries.push(entry);
			for (const term of [entry.name, ...aliases]) {
				const key = term.toLocaleLowerCase();
				const candidates = map.get(key) ?? [];
				if (!candidates.some((candidate) => candidate.file.path === file.path)) candidates.push(entry);
				map.set(key, candidates);
			}
		}

		this.concepts = entries;
		this.matchMap = map;
	}

	findMatches(text: string): MatchEntry[] {
		const terms = [...this.matchMap.keys()].sort((left, right) => right.length - left.length);
		const matches: MatchEntry[] = [];
		let index = 0;
		while (index < text.length) {
			let found: { term: string; concept: ConceptEntry } | undefined;
			for (const term of terms) {
				if (text.slice(index, index + term.length).toLocaleLowerCase() !== term) continue;
				if (!hasWordBoundaries(text, index, index + term.length, term)) continue;
				const candidates = this.matchMap.get(term) ?? [];
				if (candidates.length !== 1) continue;
				found = { term, concept: candidates[0] };
				break;
			}
			if (!found) {
				index += 1;
				continue;
			}
			matches.push({ start: index, end: index + found.term.length, concept: found.concept });
			index += found.term.length;
		}
		return matches;
	}

	private linkRenderedText(root: HTMLElement, context: MarkdownPostProcessorContext): void {
		if (this.concepts.length === 0) return;
		const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
		const nodes: Text[] = [];
		let current: Node | null;
		while ((current = walker.nextNode())) {
			if (current instanceof Text && current.parentElement && !isSkippedElement(current.parentElement)) nodes.push(current);
		}

		for (const node of nodes) {
			const text = node.nodeValue ?? "";
			const matches = this.findMatches(text);
			if (matches.length === 0 || !node.parentNode) continue;
			const fragment = document.createDocumentFragment();
			let cursor = 0;
			for (const match of matches) {
				if (cursor < match.start) fragment.append(document.createTextNode(text.slice(cursor, match.start)));
				fragment.append(this.createConceptAnchor(match.concept, text.slice(match.start, match.end), context.sourcePath));
				cursor = match.end;
			}
			if (cursor < text.length) fragment.append(document.createTextNode(text.slice(cursor)));
			node.parentNode.replaceChild(fragment, node);
		}
	}

	private createConceptAnchor(concept: ConceptEntry, label: string, sourcePath: string): HTMLAnchorElement {
		const anchor = document.createElement("a");
		anchor.className = "concept-dictionary-link internal-link";
		anchor.setAttribute("data-href", concept.file.path);
		anchor.setAttribute("href", concept.file.path);
		anchor.setAttribute("title", concept.summary || concept.name);
		anchor.textContent = label;
		anchor.addEventListener("mouseover", (event) => this.showHover(event, anchor, concept.file, sourcePath));
		anchor.addEventListener("click", (event) => {
			event.preventDefault();
			event.stopPropagation();
			void this.app.workspace.openLinkText(concept.file.path, sourcePath, event.ctrlKey || event.metaKey);
		});
		return anchor;
	}

	private createEditorExtension(): Extension {
		const plugin = this;
		return ViewPlugin.fromClass(class {
			decorations: DecorationSet;

			constructor(view: EditorView) {
				this.decorations = buildEditorDecorations(view, plugin);
			}

			update(update: ViewUpdate): void {
				if (update.docChanged || update.viewportChanged || update.transactions.some((transaction) => transaction.effects.some((effect) => effect.is(CONCEPT_INDEX_CHANGED)))) {
					this.decorations = buildEditorDecorations(update.view, plugin);
				}
			}
		}, {
			decorations: (value) => value.decorations,
			eventHandlers: {
				click(event, view) {
					const target = findConceptTarget(event.target);
					if (!target) return false;
					const file = plugin.app.vault.getAbstractFileByPath(target.dataset.conceptPath ?? "");
					if (!(file instanceof TFile)) return false;
					event.preventDefault();
					void plugin.app.workspace.openLinkText(file.path, plugin.getEditorSourcePath(view));
					return true;
				},
				mouseover(event, view) {
					const target = findConceptTarget(event.target);
					if (!target) return false;
					const file = plugin.app.vault.getAbstractFileByPath(target.dataset.conceptPath ?? "");
					if (!(file instanceof TFile)) return false;
					plugin.showHover(event, target, file, plugin.getEditorSourcePath(view));
					return false;
				},
			},
		});
	}

	private getEditorSourcePath(view: EditorView): string {
		const markdownView = this.app.workspace.getActiveViewOfType(MarkdownView);
		return markdownView?.file?.path ?? "";
	}

	private refreshEditors(): void {
		for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
			const view = leaf.view;
			if (view instanceof MarkdownView) {
				view.previewMode.rerender(true);
			}
			if (view instanceof MarkdownView && view.editor instanceof Editor) {
				const editorView = (view.editor as unknown as { cm?: EditorView }).cm;
				editorView?.dispatch({ effects: CONCEPT_INDEX_CHANGED.of(undefined) });
			}
		}
	}

	private showHover(event: MouseEvent, targetEl: HTMLElement, file: TFile, sourcePath: string): void {
		this.app.workspace.trigger("hover-link", {
			event,
			source: HOVER_SOURCE,
			hoverParent: targetEl,
			targetEl,
			linktext: file.path,
			sourcePath,
		});
	}

	openConcept(file: TFile): void {
		void this.app.workspace.openLinkText(file.path, this.app.workspace.getActiveFile()?.path ?? "");
	}

	createConcept(name: string, aliases: string[], summary: string): void {
		const cleanName = name.trim();
		if (!cleanName) return;
		const folder = normalizeFolder(this.settings.conceptFolder);
		const path = `${folder ? `${folder}/` : ""}${cleanName.replace(/[\\/:*?"<>|]/g, "-")}.md`;
		if (this.app.vault.getAbstractFileByPath(path)) {
			new Notice(`A file already exists at ${path}`);
			return;
		}
		const uniqueAliases = [...new Set(aliases.map((alias) => alias.trim()).filter(Boolean))];
		const frontmatter = ["---", "type: concept", `aliases: ${JSON.stringify(uniqueAliases)}`, `summary: ${JSON.stringify(summary.trim())}`, "---", "", ""].join("\n");
		const ensureFolder = folder ? this.app.vault.createFolder(folder).catch(() => undefined) : Promise.resolve();
		void ensureFolder.then(() => this.app.vault.create(path, frontmatter)).then((file) => {
			this.openConcept(file);
		}).catch((error: unknown) => {
			new Notice(`Could not create concept: ${String(error)}`);
		});
	}
}

class CreateConceptModal extends Modal {
	private name = "";
	private aliases = "";
	private summary = "";

	constructor(app: App, private plugin: ConceptDictionaryPlugin) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("concept-dictionary-modal");
		this.titleEl.setText("Create concept");
		new Setting(this.contentEl).setName("Name").addText((text) => text.setPlaceholder("LangChain").onChange((value) => this.name = value));
		new Setting(this.contentEl).setName("Aliases").setDesc("Separate aliases with commas").addText((text) => text.setPlaceholder("LC, Lang Chain").onChange((value) => this.aliases = value));
		new Setting(this.contentEl).setName("Summary").addTextArea((text) => text.setPlaceholder("A short explanation shown on hover").onChange((value) => this.summary = value));
		new Setting(this.contentEl).addButton((button) => button.setButtonText("Create").setCta().onClick(() => {
			if (!this.name.trim()) {
				new Notice("Enter a concept name");
				return;
			}
			this.plugin.createConcept(this.name, this.aliases.split(","), this.summary);
			this.close();
		}));
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

class ConceptDictionarySettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: ConceptDictionaryPlugin) {
		super(app, plugin);
	}

	display(): void {
		this.containerEl.empty();
		this.containerEl.createEl("h2", { text: "Concept Dictionary" });
		new Setting(this.containerEl)
			.setName("Concept folder")
			.setDesc("Only files in this folder with type: concept are indexed")
			.addText((text) => text.setPlaceholder("Concepts").setValue(this.plugin.settings.conceptFolder).onChange(async (value) => {
				this.plugin.settings.conceptFolder = normalizeFolder(value);
				await this.plugin.saveSettings();
			}));
	}
}

function buildEditorDecorations(view: EditorView, plugin: ConceptDictionaryPlugin): DecorationSet {
	const text = view.state.doc.toString();
	const ignored = getIgnoredRanges(text);
	const matches = plugin.findMatches(text).filter((match) => !ignored.some((range) => match.start < range.end && match.end > range.start));
	const decorations = matches.map((match) => Decoration.mark({
		class: "concept-dictionary-link",
		attributes: {
			"data-concept-path": match.concept.file.path,
			"title": match.concept.summary || match.concept.name,
		},
	}).range(match.start, match.end));
	return Decoration.set(decorations, true);
}

function getIgnoredRanges(text: string): Array<{ start: number; end: number }> {
	const ranges: Array<{ start: number; end: number }> = [];
	const lines = text.split("\n");
	let offset = 0;
	let inFrontmatter = false;
	let frontmatterSeen = false;
	let fenceMarker = "";

	for (const line of lines) {
		const lineEnd = offset + line.length;
		if (!frontmatterSeen && offset === 0 && /^---\s*$/.test(line)) {
			inFrontmatter = true;
			frontmatterSeen = true;
			ranges.push({ start: offset, end: lineEnd });
		} else if (inFrontmatter) {
			ranges.push({ start: offset, end: lineEnd });
			if (/^(---|\.\.\.)\s*$/.test(line)) inFrontmatter = false;
		} else {
			const fence = line.match(/^\s*(```+|~~~+)/);
			if (fenceMarker) {
				ranges.push({ start: offset, end: lineEnd });
				if (fence && fence[1][0] === fenceMarker[0] && fence[1].length >= fenceMarker.length) fenceMarker = "";
			} else if (fence) {
				fenceMarker = fence[1];
				ranges.push({ start: offset, end: lineEnd });
			} else {
				collectIgnoredMatches(line, /`+[^`]*`+/g, offset, ranges);
				collectIgnoredMatches(line, /!?(?:\[[^\]]*\]\([^)]*\)|\[[^\]]+\]\[[^\]]*\]|\[\[[^\]]+\]\])/g, offset, ranges);
			}
		}
		offset = lineEnd + 1;
	}
	return ranges;
}

function collectIgnoredMatches(line: string, pattern: RegExp, offset: number, ranges: Array<{ start: number; end: number }>): void {
	let match: RegExpExecArray | null;
	while ((match = pattern.exec(line))) ranges.push({ start: offset + match.index, end: offset + match.index + match[0].length });
}

function isSkippedElement(element: HTMLElement): boolean {
	return Boolean(element.closest("a, code, pre, .frontmatter, .metadata-container, .concept-dictionary-link"));
}

function findConceptTarget(target: EventTarget | null): HTMLElement | null {
	if (!(target instanceof Element)) return null;
	return target.closest<HTMLElement>(".concept-dictionary-link[data-concept-path]");
}

function normalizeFolder(folder: string): string {
	return folder.trim().replace(/^\/+|\/+$/g, "");
}

function normalizeAliases(value: unknown): string[] {
	if (Array.isArray(value)) return value.filter((alias): alias is string => typeof alias === "string").map((alias) => alias.trim()).filter(Boolean);
	if (typeof value === "string") return value.split(",").map((alias) => alias.trim()).filter(Boolean);
	return [];
}

function hasWordBoundaries(text: string, start: number, end: number, term: string): boolean {
	const first = term[0] ?? "";
	const last = term[term.length - 1] ?? "";
	if (isLatinWordCharacter(first) && start > 0 && isAdjacentWordCharacter(text[start - 1])) return false;
	if (isLatinWordCharacter(last) && end < text.length && isAdjacentWordCharacter(text[end])) return false;
	return true;
}

function isLatinWordCharacter(character: string): boolean {
	return /[\p{Script=Latin}\p{N}_]/u.test(character);
}

function isAdjacentWordCharacter(character: string): boolean {
	return /[\p{L}\p{N}_]/u.test(character) && !/\p{Script=Han}/u.test(character);
}
