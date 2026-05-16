import {
  App,
  Component,
  MarkdownRenderer,
  Modal,
  Notice,
  Platform,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
} from "obsidian";

interface MobilePdfSettings {
  pageSize: string;
  orientation: string;
  zoom: number;
  margins: string;
}

const DEFAULT_SETTINGS: MobilePdfSettings = {
  pageSize: "A4",
  orientation: "portrait",
  zoom: 100,
  margins: "normal",
};

const PAGE_SIZES = ["A4", "A5", "A3", "Letter", "Legal"] as const;

const MARGIN_VALUES: Record<string, string> = {
  none: "0mm",
  small: "10mm",
  normal: "20mm",
  large: "30mm",
};

// Container and style element IDs used during print
const PRINT_CONTAINER_ID = "mobile-pdf-export-container";
const PRINT_STYLE_ID = "mobile-pdf-export-styles";

export default class MobilePdfPlugin extends Plugin {
  settings: MobilePdfSettings = DEFAULT_SETTINGS;

  async onload() {
    await this.loadSettings();

    this.addCommand({
      id: "export-to-pdf-mobile",
      name: "Export current note to PDF",
      callback: () => this.openExportModal(),
    });

    // Ribbon shows in the mobile action menu
    this.addRibbonIcon("printer", "Export to PDF", () =>
      this.openExportModal()
    );

    this.addSettingTab(new MobilePdfSettingTab(this.app, this));
  }

  private openExportModal() {
    const file = this.app.workspace.getActiveFile();
    if (!file) {
      new Notice("No active note to export");
      return;
    }
    new ExportModal(this.app, this, file).open();
  }

  async exportToPdf(file: TFile, settings: MobilePdfSettings) {
    const notice = new Notice("Preparing PDF…", 0);
    try {
      const markdown = await this.app.vault.read(file);

      // Render markdown using Obsidian's own renderer so embeds,
      // callouts, math etc. all work correctly.
      const component = new Component();
      component.load();

      const renderEl = createDiv({ cls: "markdown-rendered" });
      await MarkdownRenderer.render(
        this.app,
        markdown,
        renderEl,
        file.path,
        component
      );

      // Small wait for async post-processors (Dataview, MathJax, etc.)
      await sleep(200);

      notice.hide();
      this.triggerPrint(file.basename, renderEl, settings);

      component.unload();
    } catch (err) {
      notice.hide();
      console.error("[Mobile PDF Export]", err);
      new Notice("Export failed — see console for details");
    }
  }

  private triggerPrint(
    title: string,
    renderEl: HTMLElement,
    settings: MobilePdfSettings
  ) {
    const { pageSize, orientation, zoom, margins } = settings;
    const marginValue = MARGIN_VALUES[margins] ?? "20mm";
    const zoomFactor = zoom / 100;

    // ── Build the print container ──────────────────────────────────────────
    // We append it directly to <body> so it inherits the full Obsidian theme
    // (CSS variables, font stacks, colour palette) without needing to copy
    // any stylesheets manually.
    const container = document.createElement("div");
    container.id = PRINT_CONTAINER_ID;

    // Mirror Obsidian's reading-view DOM structure so every theme rule that
    // targets .markdown-preview-view applies correctly.
    const previewView = container.createDiv({
      cls: "markdown-preview-view markdown-rendered",
    });
    const previewSizer = previewView.createDiv({
      cls: "markdown-preview-sizer markdown-preview-section",
    });
    previewSizer.appendChild(renderEl);

    document.body.appendChild(container);

    // ── Inject print-specific CSS ──────────────────────────────────────────
    // Strategy: hide the entire body via visibility:hidden (keeps layout
    // intact so CSS variables still resolve), then expose only our container.
    // This is the canonical "print a specific element" technique.
    const style = document.createElement("style");
    style.id = PRINT_STYLE_ID;
    style.textContent = buildPrintStyle(
      PRINT_CONTAINER_ID,
      pageSize,
      orientation,
      marginValue,
      zoomFactor,
      title
    );
    document.head.appendChild(style);

    // ── iOS hint ───────────────────────────────────────────────────────────
    if (Platform.isIosApp) {
      new Notice(
        'Tip: in the print preview tap the share icon → "Save to Files" to save as PDF.',
        8000
      );
    }

    window.print();

    // Cleanup: give the print dialog time to capture before we remove nodes.
    // On desktop this is instant; on mobile the dialog is async.
    setTimeout(() => {
      document.getElementById(PRINT_CONTAINER_ID)?.remove();
      document.getElementById(PRINT_STYLE_ID)?.remove();
    }, 3000);
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}

// ── Print CSS builder ────────────────────────────────────────────────────────

function buildPrintStyle(
  containerId: string,
  pageSize: string,
  orientation: string,
  margin: string,
  zoom: number,
  title: string
): string {
  return `
/* ── Mobile PDF Export — screen (hide container) ── */
#${containerId} {
  display: none;
}

/* ── Mobile PDF Export — print rules ── */
@media print {
  /* Page geometry */
  @page {
    size: ${pageSize} ${orientation};
    margin: ${margin};
  }

  /* Hide the whole document, then reveal only our container.
     Using visibility (not display) keeps computed styles alive so that
     CSS custom properties (--text-normal, etc.) continue to resolve. */
  body {
    visibility: hidden !important;
    background: white !important;
  }

  /* Known Obsidian chrome that uses position:fixed — suppress explicitly
     so it doesn't bleed onto every printed page. */
  .workspace-ribbon,
  .status-bar,
  .titlebar,
  .mobile-toolbar,
  .prompt,
  .modal-container {
    display: none !important;
  }

  #${containerId} {
    visibility: visible !important;
    display: block !important;
    position: absolute !important;
    inset: 0 !important;
    width: 100% !important;
    background: transparent !important;
  }

  /* All descendants of the container become visible again */
  #${containerId} * {
    visibility: visible !important;
  }

  /* Content scaling — WebKit's zoom property is the most reliable way
     to scale print content without affecting page-break behaviour. */
  #${containerId} .markdown-preview-view {
    zoom: ${zoom};
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    color-adjust: exact;
    font-family: inherit;
    width: 100%;
    padding: 0;
    margin: 0;
  }

  /* Avoid breaking inside headings, code blocks, images */
  h1, h2, h3, h4, h5, h6 { page-break-after: avoid; break-after: avoid; }
  pre, blockquote, table, img, figure { page-break-inside: avoid; break-inside: avoid; }
  tr { page-break-inside: avoid; break-inside: avoid; }

  /* Strip interactive elements that make no sense on paper */
  .copy-code-button,
  .collapse-indicator,
  .edit-block-button,
  .markdown-embed-link {
    display: none !important;
  }
}
`;
}

// ── Export settings modal ────────────────────────────────────────────────────

class ExportModal extends Modal {
  private plugin: MobilePdfPlugin;
  private file: TFile;
  private local: MobilePdfSettings;
  private saveAsDefault = false;

  constructor(app: App, plugin: MobilePdfPlugin, file: TFile) {
    super(app);
    this.plugin = plugin;
    this.file = file;
    this.local = { ...plugin.settings };
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    this.modalEl.addClass("mobile-pdf-modal");

    // ── Header ───────────────────────────────────────────────────────────
    contentEl.createEl("h2", { text: "Export to PDF" });
    contentEl.createEl("p", {
      text: this.file.basename,
      cls: "mobile-pdf-subtitle",
    });

    // iOS-specific guidance banner
    if (Platform.isIosApp) {
      const banner = contentEl.createDiv({ cls: "mobile-pdf-ios-banner" });
      banner.createSpan({ text: "ℹ️  " });
      banner.createSpan({
        text: 'After tapping Export, you\'ll see iOS\'s print preview. Tap the share icon (box with arrow) → "Save to Files" to save your PDF.',
      });
    } else if (Platform.isAndroidApp) {
      const banner = contentEl.createDiv({ cls: "mobile-pdf-ios-banner" });
      banner.createSpan({ text: "ℹ️  " });
      banner.createSpan({
        text: "After tapping Export, use your device's print/share menu to save as PDF.",
      });
    }

    // ── Settings ─────────────────────────────────────────────────────────
    new Setting(contentEl)
      .setName("Page size")
      .setDesc("Paper size for the exported PDF")
      .addDropdown((dd) => {
        PAGE_SIZES.forEach((s) => dd.addOption(s, s));
        dd.setValue(this.local.pageSize);
        dd.onChange((v) => (this.local.pageSize = v));
      });

    new Setting(contentEl)
      .setName("Orientation")
      .addDropdown((dd) => {
        dd.addOption("portrait", "Portrait");
        dd.addOption("landscape", "Landscape");
        dd.setValue(this.local.orientation);
        dd.onChange((v) => (this.local.orientation = v));
      });

    // Zoom with live label update
    const zoomSetting = new Setting(contentEl)
      .setName("Zoom")
      .setDesc(`${this.local.zoom}%`);

    zoomSetting.addSlider((sl) => {
      sl.setLimits(50, 200, 10)
        .setValue(this.local.zoom)
        .setDynamicTooltip()
        .onChange((v) => {
          this.local.zoom = v;
          zoomSetting.setDesc(`${v}%`);
        });
    });

    new Setting(contentEl)
      .setName("Margins")
      .addDropdown((dd) => {
        dd.addOption("none", "None");
        dd.addOption("small", "Small  (10 mm)");
        dd.addOption("normal", "Normal (20 mm)");
        dd.addOption("large", "Large  (30 mm)");
        dd.setValue(this.local.margins);
        dd.onChange((v) => (this.local.margins = v));
      });

    new Setting(contentEl)
      .setName("Save as default")
      .setDesc("Remember these settings for future exports")
      .addToggle((t) => {
        t.setValue(false).onChange((v) => (this.saveAsDefault = v));
      });

    // ── Buttons ───────────────────────────────────────────────────────────
    const buttonRow = contentEl.createDiv({ cls: "mobile-pdf-button-row" });

    const exportBtn = buttonRow.createEl("button", {
      text: "Export",
      cls: "mod-cta",
    });
    exportBtn.addEventListener("click", async () => {
      if (this.saveAsDefault) {
        Object.assign(this.plugin.settings, this.local);
        await this.plugin.saveSettings();
      }
      this.close();
      await this.plugin.exportToPdf(this.file, this.local);
    });

    const cancelBtn = buttonRow.createEl("button", { text: "Cancel" });
    cancelBtn.addEventListener("click", () => this.close());
  }

  onClose() {
    this.contentEl.empty();
  }
}

// ── Plugin settings tab ──────────────────────────────────────────────────────

class MobilePdfSettingTab extends PluginSettingTab {
  plugin: MobilePdfPlugin;

  constructor(app: App, plugin: MobilePdfPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Mobile PDF Export" });
    containerEl.createEl("p", {
      text: "Default settings applied when opening the Export dialog.",
      cls: "setting-item-description",
    });

    new Setting(containerEl)
      .setName("Default page size")
      .addDropdown((dd) => {
        PAGE_SIZES.forEach((s) => dd.addOption(s, s));
        dd.setValue(this.plugin.settings.pageSize);
        dd.onChange(async (v) => {
          this.plugin.settings.pageSize = v;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Default orientation")
      .addDropdown((dd) => {
        dd.addOption("portrait", "Portrait");
        dd.addOption("landscape", "Landscape");
        dd.setValue(this.plugin.settings.orientation);
        dd.onChange(async (v) => {
          this.plugin.settings.orientation = v;
          await this.plugin.saveSettings();
        });
      });

    const zoomSetting = new Setting(containerEl)
      .setName("Default zoom")
      .setDesc(`${this.plugin.settings.zoom}%`);

    zoomSetting.addSlider((sl) => {
      sl.setLimits(50, 200, 10)
        .setValue(this.plugin.settings.zoom)
        .setDynamicTooltip()
        .onChange(async (v) => {
          this.plugin.settings.zoom = v;
          zoomSetting.setDesc(`${v}%`);
          await this.plugin.saveSettings();
        });
    });

    new Setting(containerEl)
      .setName("Default margins")
      .addDropdown((dd) => {
        dd.addOption("none", "None");
        dd.addOption("small", "Small  (10 mm)");
        dd.addOption("normal", "Normal (20 mm)");
        dd.addOption("large", "Large  (30 mm)");
        dd.setValue(this.plugin.settings.margins);
        dd.onChange(async (v) => {
          this.plugin.settings.margins = v;
          await this.plugin.saveSettings();
        });
      });
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
