"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => MobilePdfPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");
var DEFAULT_SETTINGS = {
  pageSize: "A4",
  orientation: "portrait",
  zoom: 100,
  margins: "normal"
};
var PAGE_SIZES = ["A4", "A5", "A3", "Letter", "Legal"];
var MARGIN_VALUES = {
  none: "0mm",
  small: "10mm",
  normal: "20mm",
  large: "30mm"
};
var PRINT_CONTAINER_ID = "mobile-pdf-export-container";
var PRINT_STYLE_ID = "mobile-pdf-export-styles";
var MobilePdfPlugin = class extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    this.settings = DEFAULT_SETTINGS;
  }
  async onload() {
    await this.loadSettings();
    this.addCommand({
      id: "export-to-pdf-mobile",
      name: "Export current note to PDF",
      callback: () => this.openExportModal()
    });
    this.addRibbonIcon(
      "printer",
      "Export to PDF",
      () => this.openExportModal()
    );
    this.addSettingTab(new MobilePdfSettingTab(this.app, this));
  }
  openExportModal() {
    const file = this.app.workspace.getActiveFile();
    if (!file) {
      new import_obsidian.Notice("No active note to export");
      return;
    }
    new ExportModal(this.app, this, file).open();
  }
  async exportToPdf(file, settings) {
    const notice = new import_obsidian.Notice("Preparing PDF\u2026", 0);
    try {
      const markdown = await this.app.vault.read(file);
      const component = new import_obsidian.Component();
      component.load();
      const renderEl = createDiv({ cls: "markdown-rendered" });
      await import_obsidian.MarkdownRenderer.render(
        this.app,
        markdown,
        renderEl,
        file.path,
        component
      );
      await sleep(200);
      notice.hide();
      this.triggerPrint(file.basename, renderEl, settings);
      component.unload();
    } catch (err) {
      notice.hide();
      console.error("[Mobile PDF Export]", err);
      new import_obsidian.Notice("Export failed \u2014 see console for details");
    }
  }
  triggerPrint(title, renderEl, settings) {
    var _a;
    const { pageSize, orientation, zoom, margins } = settings;
    const marginValue = (_a = MARGIN_VALUES[margins]) != null ? _a : "20mm";
    const zoomFactor = zoom / 100;
    const container = document.createElement("div");
    container.id = PRINT_CONTAINER_ID;
    const previewView = container.createDiv({
      cls: "markdown-preview-view markdown-rendered"
    });
    const previewSizer = previewView.createDiv({
      cls: "markdown-preview-sizer markdown-preview-section"
    });
    previewSizer.appendChild(renderEl);
    document.body.appendChild(container);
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
    if (import_obsidian.Platform.isIosApp) {
      new import_obsidian.Notice(
        'Tip: in the print preview tap the share icon \u2192 "Save to Files" to save as PDF.',
        8e3
      );
    }
    window.print();
    setTimeout(() => {
      var _a2, _b;
      (_a2 = document.getElementById(PRINT_CONTAINER_ID)) == null ? void 0 : _a2.remove();
      (_b = document.getElementById(PRINT_STYLE_ID)) == null ? void 0 : _b.remove();
    }, 3e3);
  }
  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }
  async saveSettings() {
    await this.saveData(this.settings);
  }
};
function buildPrintStyle(containerId, pageSize, orientation, margin, zoom, title) {
  return `
/* \u2500\u2500 Mobile PDF Export \u2014 screen (hide container) \u2500\u2500 */
#${containerId} {
  display: none;
}

/* \u2500\u2500 Mobile PDF Export \u2014 print rules \u2500\u2500 */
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

  /* Known Obsidian chrome that uses position:fixed \u2014 suppress explicitly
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

  /* Content scaling \u2014 WebKit's zoom property is the most reliable way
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
var ExportModal = class extends import_obsidian.Modal {
  constructor(app, plugin, file) {
    super(app);
    this.saveAsDefault = false;
    this.plugin = plugin;
    this.file = file;
    this.local = { ...plugin.settings };
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    this.modalEl.addClass("mobile-pdf-modal");
    contentEl.createEl("h2", { text: "Export to PDF" });
    contentEl.createEl("p", {
      text: this.file.basename,
      cls: "mobile-pdf-subtitle"
    });
    if (import_obsidian.Platform.isIosApp) {
      const banner = contentEl.createDiv({ cls: "mobile-pdf-ios-banner" });
      banner.createSpan({ text: "\u2139\uFE0F  " });
      banner.createSpan({
        text: `After tapping Export, you'll see iOS's print preview. Tap the share icon (box with arrow) \u2192 "Save to Files" to save your PDF.`
      });
    } else if (import_obsidian.Platform.isAndroidApp) {
      const banner = contentEl.createDiv({ cls: "mobile-pdf-ios-banner" });
      banner.createSpan({ text: "\u2139\uFE0F  " });
      banner.createSpan({
        text: "After tapping Export, use your device's print/share menu to save as PDF."
      });
    }
    new import_obsidian.Setting(contentEl).setName("Page size").setDesc("Paper size for the exported PDF").addDropdown((dd) => {
      PAGE_SIZES.forEach((s) => dd.addOption(s, s));
      dd.setValue(this.local.pageSize);
      dd.onChange((v) => this.local.pageSize = v);
    });
    new import_obsidian.Setting(contentEl).setName("Orientation").addDropdown((dd) => {
      dd.addOption("portrait", "Portrait");
      dd.addOption("landscape", "Landscape");
      dd.setValue(this.local.orientation);
      dd.onChange((v) => this.local.orientation = v);
    });
    const zoomSetting = new import_obsidian.Setting(contentEl).setName("Zoom").setDesc(`${this.local.zoom}%`);
    zoomSetting.addSlider((sl) => {
      sl.setLimits(50, 200, 10).setValue(this.local.zoom).setDynamicTooltip().onChange((v) => {
        this.local.zoom = v;
        zoomSetting.setDesc(`${v}%`);
      });
    });
    new import_obsidian.Setting(contentEl).setName("Margins").addDropdown((dd) => {
      dd.addOption("none", "None");
      dd.addOption("small", "Small  (10 mm)");
      dd.addOption("normal", "Normal (20 mm)");
      dd.addOption("large", "Large  (30 mm)");
      dd.setValue(this.local.margins);
      dd.onChange((v) => this.local.margins = v);
    });
    new import_obsidian.Setting(contentEl).setName("Save as default").setDesc("Remember these settings for future exports").addToggle((t) => {
      t.setValue(false).onChange((v) => this.saveAsDefault = v);
    });
    const buttonRow = contentEl.createDiv({ cls: "mobile-pdf-button-row" });
    const exportBtn = buttonRow.createEl("button", {
      text: "Export",
      cls: "mod-cta"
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
};
var MobilePdfSettingTab = class extends import_obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Mobile PDF Export" });
    containerEl.createEl("p", {
      text: "Default settings applied when opening the Export dialog.",
      cls: "setting-item-description"
    });
    new import_obsidian.Setting(containerEl).setName("Default page size").addDropdown((dd) => {
      PAGE_SIZES.forEach((s) => dd.addOption(s, s));
      dd.setValue(this.plugin.settings.pageSize);
      dd.onChange(async (v) => {
        this.plugin.settings.pageSize = v;
        await this.plugin.saveSettings();
      });
    });
    new import_obsidian.Setting(containerEl).setName("Default orientation").addDropdown((dd) => {
      dd.addOption("portrait", "Portrait");
      dd.addOption("landscape", "Landscape");
      dd.setValue(this.plugin.settings.orientation);
      dd.onChange(async (v) => {
        this.plugin.settings.orientation = v;
        await this.plugin.saveSettings();
      });
    });
    const zoomSetting = new import_obsidian.Setting(containerEl).setName("Default zoom").setDesc(`${this.plugin.settings.zoom}%`);
    zoomSetting.addSlider((sl) => {
      sl.setLimits(50, 200, 10).setValue(this.plugin.settings.zoom).setDynamicTooltip().onChange(async (v) => {
        this.plugin.settings.zoom = v;
        zoomSetting.setDesc(`${v}%`);
        await this.plugin.saveSettings();
      });
    });
    new import_obsidian.Setting(containerEl).setName("Default margins").addDropdown((dd) => {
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
};
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
