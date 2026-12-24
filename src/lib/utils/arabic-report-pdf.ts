export interface ReportSection {
  title: string;
  columns: string[];
  rows: (string | number)[][];
  totals?: (string | number)[];
  note?: string;
}

export interface ArabicReportOptions {
  title: string;
  subtitle?: string;
  cards?: { label: string; value: string }[];
  sections: ReportSection[];
  footer?: string;
}

/**
 * Opens a print-ready RTL Arabic report in a new window (Save as PDF from the
 * browser print dialog). HTML printing is used because Arabic letter shaping
 * is handled natively by the browser, unlike canvas-based PDF writers.
 */
const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] as string);

export function openArabicReportPdf(options: ArabicReportOptions) {
  const win = window.open("", "_blank", "width=1100,height=850");
  if (!win) throw new Error("المتصفح منع فتح نافذة الطباعة — اسمح بالنوافذ المنبثقة");

  const cardsHtml = (options.cards ?? [])
    .map((c) => `<div class="card"><span>${esc(c.label)}</span><b>${esc(c.value)}</b></div>`)
    .join("");

  const sectionsHtml = options.sections
    .map(
      (section) => `
      <h2>${esc(section.title)}</h2>
      <table>
        <thead><tr>${section.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
        <tbody>${
          section.rows.length
            ? section.rows
                .map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`)
                .join("")
            : `<tr><td colspan="${section.columns.length}" class="empty">لا توجد بيانات</td></tr>`
        }</tbody>
        ${
          section.totals
            ? `<tfoot><tr>${section.totals.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr></tfoot>`
            : ""
        }
      </table>
      ${section.note ? `<p class="note">${esc(section.note)}</p>` : ""}`,
    )
    .join("");

  win.document.write(`<!doctype html>
<html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(options.title)} | Focus HRMS — MadarX ERP</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Readex+Pro:wght@300;400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap">
<style>
  *{box-sizing:border-box}
  body{font-family:"Inter","Readex Pro","Segoe UI",Tahoma,Arial,sans-serif;font-variant-numeric:tabular-nums;margin:22px;color:#0f172a}
  h1,h2,.card b{font-family:"Inter","Readex Pro",sans-serif;font-variant-numeric:tabular-nums}
  .rep-header{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #0066FF;padding-bottom:12px;margin-bottom:16px}
  .rep-brand{display:flex;align-items:center;gap:12px}
  .rep-logo{height:48px;max-width:200px;object-fit:contain}
  h1{font-size:20px;margin:0 0 4px;color:#0066FF}
  h2{font-size:14px;margin:20px 0 8px;padding-bottom:4px;border-bottom:2px solid #00A3FF;color:#0066FF}
  .sub{color:#64748b;font-size:12px}
  .cards{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px}
  .card{border:1px solid #e2e8f0;border-radius:12px;padding:9px 11px;background:#f8fafc}
  .card span{font-size:10px;color:#64748b}
  .card b{display:block;font-size:14px;margin-top:3px;color:#0066FF}
  table{width:100%;border-collapse:collapse;font-size:11.5px}
  th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:right}
  th{background:#f1f5f9;color:#0f172a;font-weight:700}
  tfoot td{background:#f8fafc;font-weight:700}
  .empty{text-align:center;color:#94a3b8}
  .note{font-size:10px;color:#64748b;margin:6px 0 0}
  .foot{margin-top:18px;font-size:10px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:8px;display:flex;justify-content:space-between}
  @media print{body{margin:10mm} h2{page-break-after:avoid} tr{page-break-inside:avoid}}
</style></head><body>
<div class="rep-header">
  <div>
    <h1>${esc(options.title)}</h1>
    <div class="sub">${esc(options.subtitle ?? "")} — صدر في ${new Date().toLocaleString("ar-SA")}</div>
  </div>
  <div class="rep-brand">
    <div style="text-align:left;line-height:1.25">
      <div style="font-size:15px;font-weight:900;color:#0f172a;letter-spacing:-0.02em">Focus <span style="color:#0066ff">HRMS</span></div>
      <div style="font-size:9px;font-weight:700;color:#64748b">مدار إكس ERP • MadarX ERP</div>
    </div>
  </div>
</div>
${cardsHtml ? `<div class="cards">${cardsHtml}</div>` : ""}
${sectionsHtml}
<div class="foot">
  <span>${esc(options.footer ?? "تقرير آلي معتمد مستخرج من نظام Focus HRMS لإدارة رأس المال البشري — إحدى منظومات مدار إكس ERP (MadarX ERP).")}</span>
  <span>Focus HRMS • MadarX ERP © ${new Date().getFullYear()}</span>
</div>
<script>window.onload=()=>{window.focus();window.print();}</script>
</body></html>`);
  win.document.close();
}

export const reportMoney = (value: number) =>
  `${Number(value ?? 0).toLocaleString("ar-EG", { maximumFractionDigits: 2 })} ر.س`;
