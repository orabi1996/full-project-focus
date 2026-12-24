/** Escape a value for HTML text or double-quoted attribute contexts. */
export function escapeHtmlText(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Build a print document title from plain-text parts (never interpreted as markup). */
export function buildPrintTitle(...parts: Array<string | null | undefined>): string {
  return parts.map((p) => String(p ?? "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" - ");
}

/** Shared Google Fonts stylesheet for Focus HRMS print windows (Readex Pro + Inter + IBM Plex Mono). */
export const PRINT_GOOGLE_FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Readex+Pro:wght@300;400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600;700&display=swap";

export const PRINT_FONT_SANS =
  '"Inter", "Readex Pro", "Segoe UI", Tahoma, Arial, system-ui, sans-serif';
export const PRINT_FONT_DISPLAY =
  '"Inter", "Readex Pro", "Segoe UI", Tahoma, Arial, system-ui, sans-serif';
export const PRINT_FONT_MONO =
  '"IBM Plex Mono", "Readex Pro", monospace';

const PRINT_BASE_TYPOGRAPHY_CSS = `
html, body { font-family: ${PRINT_FONT_SANS}; font-variant-numeric: tabular-nums; line-height: 1.6; }
h1, h2, h3 { font-family: ${PRINT_FONT_DISPLAY}; letter-spacing: -0.01em; }
code, pre, .font-mono { font-family: ${PRINT_FONT_MONO}; }
`;

/**
 * Populate a print window using DOM APIs only: the title is set via textContent
 * and the body node is cloned, so user-controlled values stay literal text.
 */
export function renderPrintDocument(target: Document, opts: { title: string; css: string; body: Node }) {
  target.open();
  target.write('<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"></head><body></body></html>');
  target.close();
  const titleEl = target.createElement("title");
  titleEl.textContent = opts.title;
  target.head.appendChild(titleEl);
  if (target.defaultView) {
    const fontLink = target.createElement("link");
    fontLink.rel = "stylesheet";
    fontLink.href = PRINT_GOOGLE_FONTS_HREF;
    target.head.appendChild(fontLink);
  }
  const style = target.createElement("style");
  style.textContent = `${PRINT_BASE_TYPOGRAPHY_CSS}\n${opts.css}`;
  target.head.appendChild(style);
  target.body.appendChild(target.importNode(opts.body, true));
}

/** Serialize a standalone HTML file with an escaped title and trusted React-rendered body markup. */
export function buildStandaloneHtml(title: string, css: string, bodyHtml: string): string {
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>${escapeHtmlText(title)}</title><link rel="stylesheet" href="${PRINT_GOOGLE_FONTS_HREF}"><style>${PRINT_BASE_TYPOGRAPHY_CSS}${css.replace(/<\/style/gi, "<\\/style")}</style></head><body>${bodyHtml}</body></html>`;
}
