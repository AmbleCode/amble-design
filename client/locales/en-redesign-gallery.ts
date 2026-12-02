/** Atelier redesign (2026-11-04) strings for the gallery worker. Prefix keys `gallery.` where practical. */
export const EN_REDESIGN_GALLERY: Readonly<Record<string, string>> = {
  // Continue hero over the gallery grid.
  "gallery.continue": "Continue",
  "gallery.openAction": "Open",
  "gallery.openDesign": "Open {title}",
  "gallery.lastEdited": "Last edited {time}",
  // Fold toggle on the preset pickers.
  "create.hide": "Hide {label} options",
  "create.show": "Show {label} options",
  // Compact create dialog: summary row that jumps to the pickers.
  "create.summary": "Design system: {system} · Template: {template}",
  "create.summaryJump": "Choose design system and template",
  // Gallery thumbnail loading, error and retry states.
  "gallery.thumb.loading": "Loading preview…",
  "gallery.thumb.error": "Preview unavailable",
  "gallery.thumb.retry": "Retry",
  "gallery.thumb.retryLabel": "Retry loading the preview of {title}",
  // Create dialog: primary button while the design is being made.
  "create.submitting": "Creating…",
  "create.progress": "Creating your design. This can take a few seconds.",
};
