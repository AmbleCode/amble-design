import { EN_STREAM_A } from "./locales/en-a";
import { EN_STREAM_B } from "./locales/en-b";
import { EN_STREAM_C } from "./locales/en-c";
import { EN_STREAM_D } from "./locales/en-d";
import { EN_GAPS } from "./locales/en-gaps";
import { EN_UI } from "./locales/en-ui";
import { EN_REDESIGN_GALLERY } from "./locales/en-redesign-gallery";
import { EN_REDESIGN_PANELS } from "./locales/en-redesign-panels";
import { EN_REDESIGN_SHELL } from "./locales/en-redesign-shell";
import { LOCALE_TABLES } from "./locales";

/**
 * Every user-visible string in the studio goes through t(). English lives here (core) and in the
 * per-stream tables client/locales/en-b|c|d.ts, so a stream adds strings without editing this
 * file. Other languages register a table in client/locales/index.ts and are selected with
 * setDesignLocale(). A missing key shows the English text, then the key itself.
 *
 * Plurals: when `vars.count === 1` and `<key>.one` exists, that entry is used.
 */
export const EN_CORE = {
  "common.retry": "Retry",
  "common.close": "Close",
  "common.closeMenu": "Close menu",

  "header.title": "Amble Design",
  "header.count.one": "1 design in {workspace}",
  "header.count": "{count} designs in {workspace}",
  "header.empty": "{workspace} has no designs yet",
  "header.undo": "Undo",
  "header.redo": "Redo",
  "header.back": "Back to designs",

  "status.loading": "Loading designs…",
  "status.readFailed": "The design project could not be read.",
  "status.refreshFailed": "Could not refresh. Showing the last copy.",

  "tabs.gallery": "Designs",
  "tabs.close": "Close {title}",
  "tabs.kit": "Kit: {name}",
  "tabs.closeKit": "Close kit",

  "gallery.search": "Search designs",
  "gallery.new": "New design",
  "gallery.filter.all": "All",
  "gallery.more": "Show more",
  "gallery.noMatch": "No designs match.",
  "gallery.empty.title": "No designs yet",
  "gallery.empty.body":
    "Create one from a starter, template or design system, or ask an agent. It appears here as soon as it is saved.",
  "gallery.open": "{title}, {kind}",

  "create.title": "New design",
  "create.titleField": "Design title",
  "create.type.page": "A web page or landing page",
  "create.type.deck": "Slides at 16:9",
  "create.type.one-pager": "A single printable sheet",
  "create.type.ui-kit": "Components and screens",
  "create.starter": "Starter layout",
  "create.browse": "Browse",
  "create.done": "Done",
  "create.system": "Design system",
  "create.system.hint": "Pick a design system to copy its tokens into the starter.",
  "create.template": "Catalogue template",
  "create.template.hint": "Pick a template to seed the new design, or use the starter above.",
  "create.search": "Search {label}",
  "create.none": "None",
  "create.submit": "Create",
  "create.copyBrief": "Copy agent brief",
  "create.import": "Import markup",
  "create.closeImport": "Close import",
  "create.viewKit": "View kit",
  "create.error.noEntry": "That template has no entry file.",
  "create.error.noKit": "This design system has no kit preview.",

  "import.label": "Artifact markup",
  "import.placeholder": "Paste <artifact> blocks or one HTML document",
  "import.submit": "Import",

  "toolbar.preview": "Preview",
  "toolbar.code": "Code",
  "toolbar.save": "Save revision",
  "toolbar.export": "Export",
  "toolbar.fullscreen": "Full screen",
  "toolbar.exitFullscreen": "Exit full screen",
  "toolbar.more": "More",
  "viewport.desktop": "Desktop",
  "viewport.tablet": "Tablet 820x1180",
  "viewport.mobile": "Mobile 390x844",
  "zoom.in": "Zoom in",
  "zoom.out": "Zoom out",
  "zoom.fit": "Fit to stage",
  "zoom.reset": "Reset zoom",

  "export.html": "Download HTML",
  "export.html.hint": "One self-contained .html file",

  "preview.unavailable":
    "Live preview runs in Amble desktop or a browser. Source editing and agent tools work here.",
  "stage.loading": "Loading design…",
  "stage.readFailed": "This design could not be read.",
  "stage.changedByAgent": "This design was changed by an agent while you have unsaved edits.",
  "stage.reload": "Reload",
  "stage.keepMine": "Keep mine",
  "stage.kit": "Kit preview: {name} (read-only)",
  "stage.closeKit": "Close kit",
  "source.label": "Design HTML source",

  "panel.close": "Close",

  "meta.rename": "Rename design",
  "meta.renameButton": "Rename",
  "meta.delete": "Delete",
  "meta.confirmDelete": "Confirm delete",
  "meta.cancel": "Cancel",
  "meta.unsaved":
    "Unsaved source changes. Save a revision to keep them and share them with the agent.",
  "meta.stored": "Artifact {id} · revision {revision} · {bytes} bytes stored",

  "busy.saving": "Saving revision",
  "busy.undoing": "Undoing",
  "busy.redoing": "Redoing",
  "busy.creating": "Creating design",
  "busy.renaming": "Renaming",
  "busy.deleting": "Deleting design",
  "busy.importing": "Importing markup",
  "busy.loadingKit": "Loading kit",
  "busy.exportingKit": "Exporting kit",
  "busy.settingSystem": "Using design system",
  "notice.saved": "Saved revision {revision}",
  "notice.imported.one": "Imported 1 design.",
  "notice.imported": "Imported {count} designs.",
  "notice.briefCopied": "Brief copied. Paste it into an agent message.",
  "notice.copyUnavailable": "Copy is unavailable on this client; select the brief text instead.",

  "screen.loadingWorkspaces": "Loading workspaces…",
  "screen.workspacesFailed": "Workspaces could not be read.",
  "screen.noWorkspaces.title": "No workspaces yet",
  "screen.noWorkspaces.body":
    "Add a project and workspace first. Amble Design keeps its artifacts in the workspace you choose here.",
  "screen.preview.on": "Preview the new Design interface (unreleased)",
  "screen.preview.off": "Back to the current Design studio",
  "screen.choose.title": "Choose a workspace",
  "screen.choose.body":
    "Each workspace keeps its own designs. Agents in the chosen workspace see the design tools automatically.",
  "screen.workspaces": "Workspaces",
  "screen.find": "Find a workspace",
  "screen.noMatch": "No workspace matches “{query}”.",
  "panel.selectWorkspace": "Select an active workspace to use Amble Design.",
  "panel.workspaceFallback": "Workspace",
} as const;

export type DesignStrings = Readonly<Record<string, string>>;

const EN: DesignStrings = {
  ...EN_CORE,
  ...EN_STREAM_A,
  ...EN_STREAM_B,
  ...EN_STREAM_C,
  ...EN_STREAM_D,
  ...EN_UI,
  ...EN_GAPS,
  ...EN_REDESIGN_SHELL,
  ...EN_REDESIGN_GALLERY,
  ...EN_REDESIGN_PANELS,
};

let activeCode = "en";
let active: DesignStrings = EN;

/** Switch language. An unknown code falls back to English. */
export function setDesignLocale(code: string): void {
  const table = LOCALE_TABLES[code];
  activeCode = table ? code : "en";
  active = table ? { ...EN, ...table } : EN;
}

export function designLocale(): string {
  return activeCode;
}

export function t(key: string, vars?: Record<string, string | number>): string {
  const plural = vars?.count === 1 ? active[`${key}.one`] : undefined;
  let text = plural ?? active[key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.split(`{${name}}`).join(String(value));
    }
  }
  return text;
}

/** Every English key, for tests that check coverage. */
export function englishKeys(): string[] {
  return Object.keys(EN);
}
