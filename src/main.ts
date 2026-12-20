import { EditorView, ViewPlugin } from "@codemirror/view";
import { getFrontMatterInfo, MarkdownView, normalizePath, Notice, Plugin, PluginSettingTab, SettingDefinitionItem, TFile } from "obsidian";
import { getHeadings, headingVisibility, noInlineText, setInlineText } from "./editor.ts";
import { isExcluded, matches, matchesTitle, missingTitleInsertion } from "./headings.ts";

type Scope = "both" | "source" | "preview";

interface Settings {
  scope: Scope;
  hideSubtitle: boolean;
  addMissingTitle: boolean;
  excludedFolders: string[];
}

const defaults: Settings = { scope: "both", hideSubtitle: false, addMissingTitle: false, excludedFolders: [] };
const hiddenSection = "hide-page-title-section";

function visibleText(element: HTMLElement | null): string {
  return element?.checkVisibility({ visibilityProperty: true, opacityProperty: true })
    ? element.textContent ?? ""
    : "";
}

export default class HidePageTitle extends Plugin {
  settings = { ...defaults };
  private readonly revealed = new WeakSet<TFile>();
  private readonly editors = new Map<HTMLElement, EditorView>();
  private readonly observers = new Map<MarkdownView, MutationObserver>();
  private readonly documents = new Map<Document, MutationObserver>();
  private readonly readingHeadings = new WeakMap<Element, number>();
  private hiddenSections = new Set<Element>();
  private renderFrame: number | null = null;
  private titleFrame: number | null = null;
  private unloaded = false;

  async onload() {
    const saved = await this.loadData() as Partial<Settings> | null;
    this.settings = { ...defaults, ...saved };
    const editors = this.editors;
    const schedule = () => this.scheduleRefresh();

    this.registerEditorExtension([
      headingVisibility,
      ViewPlugin.fromClass(class {
        constructor(private readonly editor: EditorView) {
          editors.set(editor.dom, editor);
          schedule();
        }

        destroy() {
          editors.delete(this.editor.dom);
        }
      }),
    ]);

    let previousSource: string | undefined;
    let headings: ReturnType<typeof getHeadings>;
    this.registerMarkdownPostProcessor((section, context) => {
      const info = context.getSectionInfo(section);
      if (!info) return;
      const entries = section.querySelectorAll(":scope > h1, :scope > h2");
      if (!entries.length) return;
      if (info.text !== previousSource) {
        headings = getHeadings(info.text);
        previousSource = info.text;
      }
      for (const element of entries) {
        const level = Number(element.tagName.slice(1));
        const first = headings.get(level);
        if (first && first.start >= info.lineStart && first.start <= info.lineEnd) {
          this.readingHeadings.set(element, level);
        }
      }
      schedule();
    });

    this.registerEvent(this.app.workspace.on("layout-change", schedule));
    this.registerEvent(this.app.workspace.on("active-leaf-change", schedule));
    this.registerEvent(this.app.workspace.on("file-open", (file) => {
      schedule();
      if (file) this.queueTitleCheck(file);
    }));
    this.registerEvent(this.app.workspace.on("css-change", schedule));
    this.registerEvent(this.app.vault.on("rename", schedule));
    this.registerEvent(this.app.metadataCache.on("changed", schedule));
    this.app.workspace.onLayoutReady(() => {
      for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
        if (leaf.view instanceof MarkdownView && leaf.view.getMode() === "preview") {
          leaf.view.previewMode.rerender(true);
        }
      }
      schedule();
      this.queueTitleCheck(this.app.workspace.getActiveFile());
    });

    this.addCommand({
      id: "toggle-page-title",
      name: "Toggle page title (H1)",
      callback: () => {
        const workspace = this.app.workspace;
        const view = workspace.getActiveViewOfType(MarkdownView) ?? workspace.getMostRecentLeaf()?.view;
        if (!(view instanceof MarkdownView) || !view.file) {
          new Notice("Open a Markdown note to toggle its page title.");
          return;
        }
        if (isExcluded(view.file.path, this.settings.excludedFolders)) {
          new Notice("Hide Page Title is disabled for this folder.");
          return;
        }
        if (!this.appliesTo(view, view.file)) {
          new Notice("Hide Page Title is disabled in this view.");
          return;
        }
        if (this.revealed.delete(view.file)) {
          new Notice("Automatic H1 hiding resumed for this note.");
        } else {
          this.revealed.add(view.file);
          new Notice("Automatic H1 hiding paused for this note.");
        }
        schedule();
      },
    });
    this.addSettingTab(new HidePageTitleSettings(this));
  }

  onunload() {
    this.unloaded = true;
    if (this.titleFrame !== null) window.cancelAnimationFrame(this.titleFrame);
    if (this.renderFrame !== null) window.cancelAnimationFrame(this.renderFrame);
    for (const observer of this.observers.values()) observer.disconnect();
    for (const observer of this.documents.values()) observer.disconnect();
    for (const section of this.hiddenSections) section.classList.remove(hiddenSection);
  }

  async changeSettings(changes: Partial<Settings>) {
    this.settings = { ...this.settings, ...changes };
    this.scheduleRefresh();
    await this.saveData(this.settings);
    if (changes.addMissingTitle === true) this.queueTitleCheck(this.app.workspace.getActiveFile());
  }

  private queueTitleCheck(file: TFile | null) {
    if (!file || !this.settings.addMissingTitle) return;
    if (this.titleFrame !== null) window.cancelAnimationFrame(this.titleFrame);
    this.titleFrame = window.requestAnimationFrame(() => {
      this.titleFrame = null;
      const view = this.app.workspace.getMostRecentLeaf()?.view;
      if (view instanceof MarkdownView && this.canAddTitle(view, file)) {
        void this.addTitle(view, file).catch((error: unknown) => {
          console.error("Hide Page Title could not add an H1.", error);
          new Notice("Hide Page Title could not add an H1 to this note.");
        });
      }
    });
  }

  private canAddTitle(view: MarkdownView, file: TFile): boolean {
    return !this.unloaded && this.settings.addMissingTitle && view.file === file &&
      view.contentEl.ownerDocument.body.classList.contains("show-inline-title") &&
      !isExcluded(file.path, this.settings.excludedFolders);
  }

  private async addTitle(view: MarkdownView, file: TFile) {
    const getInsertion = (source: string) => {
      const bom = source.startsWith("\uFEFF") ? 1 : 0;
      const { contentStart } = getFrontMatterInfo(source.slice(bom));
      return missingTitleInsertion(source, file.basename, contentStart + bom);
    };

    if (view.getMode() === "source") {
      const insertion = getInsertion(view.editor.getValue());
      if (insertion) view.editor.replaceRange(insertion.text, view.editor.offsetToPos(insertion.offset));
      return;
    }

    if (!getInsertion(view.getViewData())) return;
    await this.app.vault.process(file, (source) => {
      if (!this.canAddTitle(view, file) || view.getMode() !== "preview") return source;
      const insertion = getInsertion(source);
      if (!insertion) return source;
      const { offset, text } = insertion;
      return source.slice(0, offset) + text + source.slice(offset);
    });
  }

  private appliesTo(view: MarkdownView, file: TFile): boolean {
    return (this.settings.scope === "both" || this.settings.scope === view.getMode()) &&
      !isExcluded(file.path, this.settings.excludedFolders);
  }

  private scheduleRefresh() {
    if (this.renderFrame !== null) return;
    this.renderFrame = window.requestAnimationFrame(() => {
      this.renderFrame = null;
      this.refresh();
    });
  }

  private refresh() {
    const views = new Set<MarkdownView>();
    const documents = new Set<Document>();
    const sectionsToHide = new Set<Element>();
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      if (!(leaf.view instanceof MarkdownView)) continue;
      const view = leaf.view;
      const doc = view.contentEl.ownerDocument;
      views.add(view);
      documents.add(doc);

      if (!this.observers.has(view)) {
        const observer = new MutationObserver(() => this.scheduleRefresh());
        observer.observe(view.contentEl, { subtree: true, childList: true, characterData: true });
        this.observers.set(view, observer);
      }
      if (!this.documents.has(doc)) {
        const observer = new MutationObserver(() => this.scheduleRefresh());
        observer.observe(doc.body, { attributes: true, attributeFilter: ["class"] });
        this.documents.set(doc, observer);
      }

      const file = view.file;
      const reading = view.getMode() === "preview";
      const root = reading ? view.previewMode.containerEl : view.contentEl.querySelector(".markdown-source-view");
      const inline = { ...noInlineText };
      if (file && root && this.appliesTo(view, file)) {
        if (!this.revealed.has(file) && doc.body.classList.contains("show-inline-title")) {
          inline.title = visibleText(root.querySelector(".inline-title"));
          if (inline.title) {
            const metadata = this.app.metadataCache.getFileCache(file)?.frontmatter;
            const source: unknown = metadata?.source ?? metadata?.url;
            const title: unknown = metadata?.title;
            if (typeof source === "string" && /^https?:\/\//i.test(source) && typeof title === "string") {
              inline.clippedTitle = title;
            }
          }
        }
        if (this.settings.hideSubtitle) {
          inline.subtitle = visibleText(root.querySelector(".inline-subtitle-container > .inline-subtitle-field"));
        }
      }

      const editorElement = view.contentEl.querySelector<HTMLElement>(".markdown-source-view .cm-editor");
      const editor = editorElement && this.editors.get(editorElement);
      const prior = editor && editor.state.field(headingVisibility, false)?.inline;
      const editorText = reading ? noInlineText : inline;
      if (editor && prior && (
        prior.title !== editorText.title || prior.subtitle !== editorText.subtitle ||
        prior.clippedTitle !== editorText.clippedTitle
      )) {
        editor.dispatch({ effects: setInlineText.of(editorText) });
      }

      if (reading && root && (inline.title || inline.subtitle)) {
        for (const heading of root.querySelectorAll(".markdown-preview-section > .el-h1 > h1, .markdown-preview-section > .el-h2 > h2")) {
          if (heading.closest(".markdown-reading-view") !== root) continue;
          const level = this.readingHeadings.get(heading);
          const text = heading.textContent ?? "";
          const duplicate = level === 1
            ? matchesTitle(text, inline.title, inline.clippedTitle)
            : level === 2 && matches(text, inline.subtitle);
          if (heading.parentElement && duplicate) {
            sectionsToHide.add(heading.parentElement);
          }
        }
      }
    }
    for (const [view, observer] of this.observers) {
      if (views.has(view)) continue;
      observer.disconnect();
      this.observers.delete(view);
    }
    for (const [doc, observer] of this.documents) {
      if (documents.has(doc)) continue;
      observer.disconnect();
      this.documents.delete(doc);
    }
    for (const section of this.hiddenSections) {
      if (!sectionsToHide.has(section)) section.classList.remove(hiddenSection);
    }
    for (const section of sectionsToHide) section.classList.add(hiddenSection);
    this.hiddenSections = sectionsToHide;
  }
}

class HidePageTitleSettings extends PluginSettingTab {
  constructor(private readonly plugin: HidePageTitle) {
    super(plugin.app, plugin);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: "Hide matching headings in",
        render: (setting) => {
          setting.addDropdown((dropdown) => dropdown
            .addOption("both", "Editing and reading views")
            .addOption("source", "Editing view only")
            .addOption("preview", "Reading view only")
            .setValue(this.plugin.settings.scope)
            .onChange(async (scope) => this.plugin.changeSettings({ scope: scope as Scope })));
        },
      },
      {
        name: "Add an H1 from the inline title",
        desc: "When you open a note with the inline title enabled, add an H1 above the note body if it has no H1. This writes to the note and respects excluded folders.",
        render: (setting) => {
          setting.addToggle((toggle) => toggle
            .setValue(this.plugin.settings.addMissingTitle)
            .onChange(async (addMissingTitle) => this.plugin.changeSettings({ addMissingTitle })));
        },
      },
      {
        name: "Hide matching H2 (optional)",
        desc: "Requires the Inline Subtitle plugin. Hides the first H2 when it exactly matches the displayed inline subtitle.",
        render: (setting) => {
          setting.addToggle((toggle) => toggle
            .setValue(this.plugin.settings.hideSubtitle)
            .onChange(async (hideSubtitle) => this.plugin.changeSettings({ hideSubtitle })));
        },
      },
      {
        name: "Excluded folders",
        desc: "Enter one vault-relative folder path per line. Subfolders are included.",
        render: (setting) => {
          setting.addTextArea((input) => input
            .setPlaceholder("Templates\nArchive/Published")
            .setValue(this.plugin.settings.excludedFolders.join("\n"))
            .onChange(async (value) => {
              const paths = value.split("\n").map((line) => line.trim()).filter(Boolean);
              const excludedFolders = [...new Set(paths.map((path) => path === "/" ? "/" : normalizePath(path)).filter(Boolean))];
              await this.plugin.changeSettings({ excludedFolders });
            }));
        },
      },
    ];
  }
}
