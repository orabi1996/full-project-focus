import type {
  CycleParticipant,
  DevelopmentPlan,
  PIP,
  PerformanceCycle,
  PerformanceGoal,
} from "../data/performance-repository";
import {
  getCycleStatusLabelAr,
  getDevelopmentStatusLabelAr,
  getGoalCategoryLabelAr,
  getGoalStatusLabelAr,
  getNineBoxCellLabelAr,
  getNineBoxLevelLabelAr,
  getParticipantStatusLabelAr,
  getPerformanceRatingLabelAr,
  getPeriodTypeLabelAr,
  getPipStatusLabelAr,
  getTaskSignalLabelAr,
  type EmployeeTaskPerformanceSummary,
} from "../business/performance-tasks-bridge";
import { formatCsvCell } from "./export-helpers";
import { buildPrintTitle, renderPrintDocument } from "./print-window";

// ============================================================================
// 1. PRINTABLE A4 RTL EMPLOYEE PERFORMANCE EVALUATION CARD
// ============================================================================

export interface PrintEmployeePerformanceCardParams {
  companyNameAr: string;
  companyNameEn?: string;
  crNumber?: string;
  cycle: PerformanceCycle;
  participant: CycleParticipant;
  goals: PerformanceGoal[];
  taskSummary?: EmployeeTaskPerformanceSummary | null;
}

const PERFORMANCE_CARD_A4_CSS = `
  @page {
    size: A4 portrait;
    margin: 12mm;
  }
  * {
    box-sizing: border-box;
  }
  body {
    margin: 0;
    padding: 0;
    font-family: "Inter", "Readex Pro", "Segoe UI", Tahoma, Arial, sans-serif; font-variant-numeric: tabular-nums;
    color: #0f172a;
    background: #ffffff;
    direction: rtl;
    font-size: 11.5px;
    line-height: 1.5;
  }
  h1, h2, h3 {
    font-family: "Inter", "Readex Pro", sans-serif;
  }
  .perf-sheet {
    max-width: 190mm;
    margin: 0 auto;
    padding: 8px 4px;
  }
  .letterhead {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    border-bottom: 2.5px solid #0f172a;
    padding-bottom: 12px;
    margin-bottom: 14px;
  }
  .company-block h1 {
    margin: 0 0 2px;
    font-size: 18px;
    font-weight: 800;
    color: #0f172a;
  }
  .company-block .company-en {
    font-size: 11px;
    color: #475569;
    font-weight: 600;
  }
  .company-block .cr-meta {
    margin-top: 4px;
    font-size: 10.5px;
    color: #64748b;
  }
  .doc-meta {
    text-align: left;
    min-width: 200px;
  }
  .doc-title {
    font-size: 14px;
    font-weight: 800;
    color: #0066ff;
    margin-bottom: 4px;
  }
  .doc-sub {
    font-size: 10.5px;
    color: #475569;
  }
  .status-pill {
    display: inline-block;
    margin-top: 6px;
    padding: 2px 10px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 700;
    background: #eff6ff;
    color: #1d4ed8;
    border: 1px solid #bfdbfe;
  }
  .section {
    margin-bottom: 14px;
    page-break-inside: avoid;
  }
  .section-title {
    margin: 0 0 8px;
    font-size: 12.5px;
    font-weight: 800;
    color: #0f172a;
    padding-bottom: 4px;
    border-bottom: 1.5px solid #cbd5e1;
  }
  .info-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }
  .info-item {
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 7px 9px;
    background: #f8fafc;
  }
  .info-label {
    display: block;
    font-size: 9.5px;
    color: #64748b;
    margin-bottom: 2px;
  }
  .info-value {
    display: block;
    font-size: 11.5px;
    font-weight: 700;
    color: #0f172a;
  }
  .scores-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }
  .score-card {
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    padding: 9px 10px;
    background: #ffffff;
    text-align: center;
  }
  .score-card.highlight {
    border-color: #2563eb;
    background: #eff6ff;
  }
  .score-label {
    display: block;
    font-size: 9.5px;
    color: #475569;
    margin-bottom: 3px;
  }
  .score-value {
    display: block;
    font-size: 16px;
    font-weight: 800;
    color: #0f172a;
  }
  .score-card.highlight .score-value {
    color: #1d4ed8;
  }
  .score-sub {
    display: block;
    margin-top: 2px;
    font-size: 9.5px;
    color: #64748b;
  }
  .ninebox-banner {
    margin-top: 8px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    padding: 8px 12px;
    background: #f8fafc;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 10.5px;
  }
  th, td {
    border: 1px solid #cbd5e1;
    padding: 6px 7px;
    text-align: right;
    vertical-align: top;
  }
  th {
    background: #f1f5f9;
    font-weight: 700;
    color: #0f172a;
  }
  tfoot td {
    background: #f8fafc;
    font-weight: 800;
  }
  tr {
    page-break-inside: avoid;
  }
  .empty-cell {
    text-align: center;
    color: #64748b;
    padding: 12px;
  }
  .evidence-box {
    border: 1px solid #93c5fd;
    border-radius: 8px;
    padding: 10px 12px;
    background: #f0f9ff;
  }
  .evidence-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin-top: 6px;
  }
  .evidence-metric {
    background: #ffffff;
    border: 1px solid #dbeafe;
    border-radius: 6px;
    padding: 6px 8px;
    text-align: center;
  }
  .evidence-metric span {
    display: block;
    font-size: 9px;
    color: #475569;
  }
  .evidence-metric b {
    display: block;
    font-size: 13px;
    color: #0f172a;
    margin-top: 2px;
  }
  .evidence-signal {
    margin-top: 8px;
    font-size: 10.5px;
    color: #1e3a8a;
    font-weight: 700;
  }
  .signatures {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 14px;
    margin-top: 20px;
    page-break-inside: avoid;
  }
  .sig-box {
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    padding: 10px 12px;
    min-height: 92px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .sig-role {
    font-size: 11px;
    font-weight: 800;
    color: #0f172a;
  }
  .sig-name {
    font-size: 10px;
    color: #475569;
    margin-top: 2px;
  }
  .sig-line {
    margin-top: 24px;
    border-top: 1px dashed #94a3b8;
    padding-top: 4px;
    display: flex;
    justify-content: space-between;
    font-size: 9.5px;
    color: #64748b;
  }
  .doc-footer {
    margin-top: 16px;
    padding-top: 8px;
    border-top: 1px solid #e2e8f0;
    display: flex;
    justify-content: space-between;
    font-size: 9.5px;
    color: #64748b;
  }
`;

function formatScore(value: number | undefined | null, scaleMax = 5): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${value.toFixed(2)} / ${scaleMax.toFixed(1)}`;
}

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Pure DOM builder for the A4 RTL Employee Performance Evaluation Card.
 * Uses only `createElement` and `textContent` so user-supplied values never become HTML.
 */
export function buildEmployeePerformanceCardElement(
  params: PrintEmployeePerformanceCardParams,
  ownerDocument: Document = document,
): HTMLDivElement {
  const { companyNameAr, companyNameEn, crNumber, cycle, participant, goals, taskSummary } = params;
  const scaleMax = Number(cycle.ratingScaleMax || 5);
  const sheet = el(ownerDocument, "div", "perf-sheet");

  // 1. Company Letterhead
  const letterhead = el(ownerDocument, "div", "letterhead");
  const companyBlock = el(ownerDocument, "div", "company-block");
  companyBlock.appendChild(el(ownerDocument, "h1", undefined, companyNameAr || "المنشأة"));
  if (companyNameEn) {
    companyBlock.appendChild(el(ownerDocument, "div", "company-en", companyNameEn));
  }
  if (crNumber) {
    companyBlock.appendChild(el(ownerDocument, "div", "cr-meta", `السجل التجاري: ${crNumber}`));
  }

  const docMeta = el(ownerDocument, "div", "doc-meta");
  docMeta.appendChild(el(ownerDocument, "div", "doc-title", "بطاقة تقييم الأداء 360°"));
  docMeta.appendChild(
    el(
      ownerDocument,
      "div",
      "doc-sub",
      `${cycle.titleAr}${cycle.code ? ` (${cycle.code})` : ""}`,
    ),
  );
  docMeta.appendChild(
    el(
      ownerDocument,
      "div",
      "doc-sub",
      `تاريخ الإصدار: ${new Date().toLocaleDateString("ar-SA")}`,
    ),
  );
  docMeta.appendChild(
    el(
      ownerDocument,
      "span",
      "status-pill",
      `حالة الدورة: ${getCycleStatusLabelAr(cycle.status)}`,
    ),
  );

  letterhead.appendChild(companyBlock);
  letterhead.appendChild(docMeta);
  sheet.appendChild(letterhead);

  // 2. Employee & Cycle Info Grid
  const infoSection = el(ownerDocument, "section", "section");
  infoSection.appendChild(el(ownerDocument, "h2", "section-title", "بيانات الموظف ودورة التقييم"));
  const infoGrid = el(ownerDocument, "div", "info-grid");

  const infoItems: Array<[string, string]> = [
    [
      "اسم الموظف",
      participant.employeeNameEn
        ? `${participant.employeeNameAr} (${participant.employeeNameEn})`
        : participant.employeeNameAr,
    ],
    ["الرقم الوظيفي", participant.employeeNo || "—"],
    ["القسم / الإدارة", participant.departmentName || "—"],
    ["المسمى الوظيفي", participant.jobTitle || "—"],
    ["المدير المباشر", participant.managerName || "—"],
    ["حالة التقييم", getParticipantStatusLabelAr(participant.status)],
    ["نوع الدورة", getPeriodTypeLabelAr(cycle.periodType)],
    ["فترة التقييم", `${cycle.startDate || "—"} إلى ${cycle.endDate || "—"}`],
    [
      "أوزان التقييم المعتمدة",
      `الأهداف ${cycle.goalsWeightPct}% • الجدارات ${cycle.competenciesWeightPct}%`,
    ],
  ];

  for (const [label, value] of infoItems) {
    const item = el(ownerDocument, "div", "info-item");
    item.appendChild(el(ownerDocument, "span", "info-label", label));
    item.appendChild(el(ownerDocument, "span", "info-value", value));
    infoGrid.appendChild(item);
  }
  infoSection.appendChild(infoGrid);
  sheet.appendChild(infoSection);

  // 3. Scores Summary & 9-Box Classification
  const scoreSection = el(ownerDocument, "section", "section");
  scoreSection.appendChild(
    el(ownerDocument, "h2", "section-title", "ملخص درجات التقييم وتصنيف مصفوفة المواهب (9-Box)"),
  );
  const scoresGrid = el(ownerDocument, "div", "scores-grid");

  const effectiveScore = participant.calibratedScore ?? participant.finalOverallScore;
  const ratingAr = getPerformanceRatingLabelAr(participant.finalRatingLabel, effectiveScore);

  const scoreCards: Array<{ label: string; value: string; sub: string; highlight?: boolean }> = [
    {
      label: `درجة الأهداف (${cycle.goalsWeightPct}%)`,
      value: formatScore(participant.finalGoalScore, scaleMax),
      sub: "تقييم تحقيق الأهداف الذكية",
    },
    {
      label: `درجة الجدارات (${cycle.competenciesWeightPct}%)`,
      value: formatScore(participant.finalCompetencyScore, scaleMax),
      sub: "تقييم الجدارات والسلوكيات",
    },
    {
      label: "التقييم العام الأولي",
      value: formatScore(participant.finalOverallScore, scaleMax),
      sub: "المجموع الموزون قبل المعايرة",
    },
    {
      label: participant.calibratedScore != null ? "الدرجة النهائية المعايرة" : "التقدير النهائي",
      value:
        participant.calibratedScore != null
          ? formatScore(participant.calibratedScore, scaleMax)
          : ratingAr,
      sub:
        participant.calibratedScore != null
          ? `التقدير المعتمد: ${ratingAr}`
          : participant.isLocked
            ? "نتيجة مقفلة ومعتمدة"
            : "قبل الاعتماد النهائي",
      highlight: true,
    },
  ];

  for (const cardData of scoreCards) {
    const card = el(
      ownerDocument,
      "div",
      cardData.highlight ? "score-card highlight" : "score-card",
    );
    card.appendChild(el(ownerDocument, "span", "score-label", cardData.label));
    card.appendChild(el(ownerDocument, "span", "score-value", cardData.value));
    card.appendChild(el(ownerDocument, "span", "score-sub", cardData.sub));
    scoresGrid.appendChild(card);
  }
  scoreSection.appendChild(scoresGrid);

  const nineBoxBanner = el(ownerDocument, "div", "ninebox-banner");
  const cellCode = participant.nineBoxCell ? participant.nineBoxCell.toUpperCase() : "";
  const cellSummary = cellCode
    ? `تصنيف مصفوفة المواهب (9-Box): ${cellCode} — ${getNineBoxCellLabelAr(cellCode)}`
    : "تصنيف مصفوفة المواهب (9-Box): غير مصنف بعد";
  nineBoxBanner.appendChild(el(ownerDocument, "strong", undefined, cellSummary));
  nineBoxBanner.appendChild(
    el(
      ownerDocument,
      "span",
      undefined,
      `الأداء: ${getNineBoxLevelLabelAr(participant.nineBoxPerformance)}  |  الإمكانات: ${getNineBoxLevelLabelAr(participant.nineBoxPotential)}`,
    ),
  );
  scoreSection.appendChild(nineBoxBanner);
  sheet.appendChild(scoreSection);

  // 4. Goals & Weights Table
  const goalsSection = el(ownerDocument, "section", "section");
  goalsSection.appendChild(el(ownerDocument, "h2", "section-title", "جدول الأهداف ومؤشرات الأداء والأوزان"));
  const table = el(ownerDocument, "table");

  const thead = el(ownerDocument, "thead");
  const headRow = el(ownerDocument, "tr");
  const goalHeaders = [
    "#",
    "الهدف / مؤشر الأداء",
    "التصنيف",
    "الوزن %",
    "المستهدف",
    "المحقق",
    "الإنجاز %",
    "الحالة",
  ];
  for (const header of goalHeaders) {
    headRow.appendChild(el(ownerDocument, "th", undefined, header));
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = el(ownerDocument, "tbody");
  const safeGoals = Array.isArray(goals) ? goals : [];
  if (safeGoals.length === 0) {
    const emptyRow = el(ownerDocument, "tr");
    const emptyCell = el(ownerDocument, "td", "empty-cell", "لا توجد أهداف مسجلة لهذا الموظف في هذه الدورة");
    emptyCell.colSpan = goalHeaders.length;
    emptyRow.appendChild(emptyCell);
    tbody.appendChild(emptyRow);
  } else {
    safeGoals.forEach((goal, index) => {
      const tr = el(ownerDocument, "tr");
      tr.appendChild(el(ownerDocument, "td", undefined, String(index + 1)));
      tr.appendChild(el(ownerDocument, "td", undefined, goal.titleAr));
      tr.appendChild(el(ownerDocument, "td", undefined, getGoalCategoryLabelAr(goal.category)));
      tr.appendChild(el(ownerDocument, "td", undefined, `${Number(goal.weight || 0)}%`));
      tr.appendChild(el(ownerDocument, "td", undefined, String(goal.targetValue ?? 100)));
      tr.appendChild(el(ownerDocument, "td", undefined, String(goal.currentValue ?? 0)));
      tr.appendChild(el(ownerDocument, "td", undefined, `${Number(goal.progressPercentage || 0)}%`));
      tr.appendChild(el(ownerDocument, "td", undefined, getGoalStatusLabelAr(goal.status)));
      tbody.appendChild(tr);
    });
  }
  table.appendChild(tbody);

  if (safeGoals.length > 0) {
    const totalWeight = safeGoals.reduce((sum, g) => sum + Number(g.weight || 0), 0);
    const avgProgress =
      Math.round(
        (safeGoals.reduce((sum, g) => sum + Number(g.progressPercentage || 0), 0) /
          safeGoals.length) *
          10,
      ) / 10;
    const tfoot = el(ownerDocument, "tfoot");
    const footRow = el(ownerDocument, "tr");
    const labelCell = el(ownerDocument, "td", undefined, `إجمالي الأهداف (${safeGoals.length})`);
    labelCell.colSpan = 3;
    footRow.appendChild(labelCell);
    footRow.appendChild(el(ownerDocument, "td", undefined, `${totalWeight}%`));
    const spacer = el(ownerDocument, "td", undefined, "متوسط الإنجاز");
    spacer.colSpan = 2;
    footRow.appendChild(spacer);
    footRow.appendChild(el(ownerDocument, "td", undefined, `${avgProgress}%`));
    footRow.appendChild(el(ownerDocument, "td", undefined, "—"));
    tfoot.appendChild(footRow);
    table.appendChild(tfoot);
  }

  goalsSection.appendChild(table);
  sheet.appendChild(goalsSection);

  // 5. Operational Tasks & SLA Objective Evidence Block (when available)
  if (taskSummary && taskSummary.totalTasks > 0) {
    const evidenceSection = el(ownerDocument, "section", "section");
    evidenceSection.appendChild(
      el(ownerDocument, "h2", "section-title", "الأدلة التشغيلية الموضوعية (المهام واتفاقيات مستوى الخدمة SLA)"),
    );
    const evidenceBox = el(ownerDocument, "div", "evidence-box");
    const evidenceGrid = el(ownerDocument, "div", "evidence-grid");

    const metrics: Array<[string, string]> = [
      ["إجمالي المهام المسندة", `${taskSummary.totalTasks} (مكتملة: ${taskSummary.completedTasks})`],
      ["نسبة إنجاز المهام", `${taskSummary.completionRatePct}%`],
      ["الالتزام بـ SLA", `${taskSummary.slaCompliancePct}% (تجاوزات: ${taskSummary.slaBreachedTasks})`],
      [
        "مؤشر الدعم التشغيلي",
        taskSummary.objectiveSupportScore != null
          ? `${taskSummary.objectiveSupportScore.toFixed(2)} / 5.00`
          : "—",
      ],
    ];

    for (const [mLabel, mVal] of metrics) {
      const mEl = el(ownerDocument, "div", "evidence-metric");
      mEl.appendChild(el(ownerDocument, "span", undefined, mLabel));
      mEl.appendChild(el(ownerDocument, "b", undefined, mVal));
      evidenceGrid.appendChild(mEl);
    }

    evidenceBox.appendChild(evidenceGrid);
    evidenceBox.appendChild(
      el(
        ownerDocument,
        "div",
        "evidence-signal",
        `المؤشر التشغيلي الداعم للتقييم: ${getTaskSignalLabelAr(taskSummary.recommendedSignal)} • مهام متأخرة: ${taskSummary.overdueTasks}`,
      ),
    );
    evidenceSection.appendChild(evidenceBox);
    sheet.appendChild(evidenceSection);
  }

  // 6. 3-Column Official Signature Block
  const signatures = el(ownerDocument, "section", "signatures");
  const sigDefs: Array<{ role: string; name: string }> = [
    { role: "توقيع الموظف", name: participant.employeeNameAr || "الموظف" },
    { role: "توقيع المدير المباشر", name: participant.managerName || "المدير المباشر" },
    { role: "اعتماد مدير الموارد البشرية", name: "إدارة الموارد البشرية" },
  ];

  for (const sig of sigDefs) {
    const box = el(ownerDocument, "div", "sig-box");
    const top = el(ownerDocument, "div");
    top.appendChild(el(ownerDocument, "div", "sig-role", sig.role));
    top.appendChild(el(ownerDocument, "div", "sig-name", sig.name));
    box.appendChild(top);

    const line = el(ownerDocument, "div", "sig-line");
    line.appendChild(el(ownerDocument, "span", undefined, "التوقيع: ........................"));
    line.appendChild(el(ownerDocument, "span", undefined, "التاريخ: .... / .... / ........"));
    box.appendChild(line);
    signatures.appendChild(box);
  }
  sheet.appendChild(signatures);

  // 7. Footer
  const footer = el(ownerDocument, "footer", "doc-footer");
  footer.appendChild(
    el(
      ownerDocument,
      "span",
      undefined,
      participant.isLocked || cycle.isLocked
        ? "وثيقة تقييم أداء معتمدة ومقفلة رسمياً — صادرة من نظام الموارد البشرية."
        : "مسودة بطاقة تقييم أداء — خاضعة للاعتماد النهائي وإقفال الدورة.",
    ),
  );
  footer.appendChild(
    el(
      ownerDocument,
      "span",
      undefined,
      `${companyNameAr} • ${new Date().getFullYear()}`,
    ),
  );
  sheet.appendChild(footer);

  return sheet;
}

/**
 * Opens an isolated A4 RTL print window for an employee's Performance 360° evaluation report.
 * Uses `renderPrintDocument` and `buildPrintTitle` so all text stays literal and XSS-safe.
 */
export function printEmployeePerformanceCard(params: PrintEmployeePerformanceCardParams): Window {
  const win = window.open("", "_blank", "width=1024,height=840");
  if (!win) {
    throw new Error("المتصفح منع فتح نافذة الطباعة — يرجى السماح بالنوافذ المنبثقة ثم المحاولة مجدداً");
  }

  const title = buildPrintTitle(
    "بطاقة تقييم الأداء",
    params.participant.employeeNameAr,
    params.cycle.titleAr,
  );
  const body = buildEmployeePerformanceCardElement(params, document);

  renderPrintDocument(win.document, {
    title,
    css: PERFORMANCE_CARD_A4_CSS,
    body,
  });

  win.focus();
  if (typeof win.print === "function") {
    setTimeout(() => {
      try {
        win.print();
      } catch {
        // Ignore print errors if window was closed early
      }
    }, 200);
  }

  return win;
}

// ============================================================================
// 2. UTF-8 BOM CSV / EXCEL EXPORT UTILITIES
// ============================================================================

export type TaskSummaryLookup =
  | Record<string, EmployeeTaskPerformanceSummary>
  | Map<string, EmployeeTaskPerformanceSummary>;

function lookupTaskSummary(
  map: TaskSummaryLookup | undefined,
  employeeId: string,
): EmployeeTaskPerformanceSummary | undefined {
  if (!map || !employeeId) return undefined;
  if (map instanceof Map) return map.get(employeeId);
  return map[employeeId];
}

function sanitizeFileSegment(value: string, fallback: string): string {
  const cleaned = String(value ?? "")
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "_")
    .slice(0, 60);
  return cleaned || fallback;
}

function serializeCsvWithBom(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const headerLine = headers.map((h) => formatCsvCell(h)).join(",");
  const dataLines = rows.map((row) => row.map((cell) => formatCsvCell(cell)).join(","));
  return `\uFEFF${[headerLine, ...dataLines].join("\n")}`;
}

function triggerUtf8CsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", filename.endsWith(".csv") ? filename : `${filename}.csv`);
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Builds UTF-8 BOM CSV string for Calibration results (optionally enriched with Operational Tasks & SLA evidence).
 */
export function buildCalibrationCsv(
  participants: readonly CycleParticipant[],
  cycleTitle: string,
  taskSummaryMap?: TaskSummaryLookup,
): string {
  const headers = [
    "الدورة",
    "الرقم الوظيفي",
    "اسم الموظف",
    "القسم",
    "المسمى الوظيفي",
    "المدير المباشر",
    "الحالة",
    "درجة الأهداف",
    "درجة الجدارات",
    "التقييم العام",
    "الدرجة المعايرة",
    "التقدير النهائي",
    "تصنيف 9-Box",
    "إجمالي المهام التشغيلية",
    "نسبة إنجاز المهام %",
    "الالتزام بـ SLA %",
    "مؤشر الدعم التشغيلي (من 5)",
    "المؤشر التشغيلي",
    "حالة الإقفال",
  ];

  const rows = (participants || []).map((p) => {
    const taskSum = lookupTaskSummary(taskSummaryMap, p.employeeId);
    const effectiveScore = p.calibratedScore ?? p.finalOverallScore;
    return [
      cycleTitle,
      p.employeeNo || "",
      p.employeeNameAr || "",
      p.departmentName || "",
      p.jobTitle || "",
      p.managerName || "",
      getParticipantStatusLabelAr(p.status),
      p.finalGoalScore != null ? p.finalGoalScore.toFixed(2) : "",
      p.finalCompetencyScore != null ? p.finalCompetencyScore.toFixed(2) : "",
      p.finalOverallScore != null ? p.finalOverallScore.toFixed(2) : "",
      p.calibratedScore != null ? p.calibratedScore.toFixed(2) : "",
      getPerformanceRatingLabelAr(p.finalRatingLabel, effectiveScore),
      p.nineBoxCell ? `${p.nineBoxCell} - ${getNineBoxCellLabelAr(p.nineBoxCell)}` : "",
      taskSum ? taskSum.totalTasks : "",
      taskSum && taskSum.totalTasks > 0 ? `${taskSum.completionRatePct}%` : "",
      taskSum && taskSum.totalTasks > 0 ? `${taskSum.slaCompliancePct}%` : "",
      taskSum?.objectiveSupportScore != null ? taskSum.objectiveSupportScore.toFixed(2) : "",
      taskSum ? getTaskSignalLabelAr(taskSum.recommendedSignal) : "",
      p.isLocked ? "مقفل ومعتمد" : "مفتوح",
    ];
  });

  return serializeCsvWithBom(headers, rows);
}

/**
 * Downloads Calibration report as a UTF-8 BOM CSV file compatible with Microsoft Excel.
 */
export function exportCalibrationCsv(
  participants: readonly CycleParticipant[],
  cycleTitle: string,
  taskSummaryMap?: TaskSummaryLookup,
): string {
  const csv = buildCalibrationCsv(participants, cycleTitle, taskSummaryMap);
  const safeTitle = sanitizeFileSegment(cycleTitle, "performance-cycle");
  triggerUtf8CsvDownload(`calibration_${safeTitle}.csv`, csv);
  return csv;
}

/**
 * Builds UTF-8 BOM CSV string for 9-Box Talent Matrix participants.
 */
export function buildNineBoxCsv(
  participants: readonly CycleParticipant[],
  cycleTitle: string,
): string {
  const headers = [
    "الدورة",
    "الرقم الوظيفي",
    "اسم الموظف",
    "القسم",
    "المسمى الوظيفي",
    "المدير المباشر",
    "مستوى الأداء",
    "مستوى الإمكانات",
    "رمز خلية 9-Box",
    "تصنيف 9-Box",
    "التقييم العام",
    "الدرجة المعايرة",
    "التقدير النهائي",
    "حالة الإقفال",
  ];

  const rows = (participants || []).map((p) => {
    const effectiveScore = p.calibratedScore ?? p.finalOverallScore;
    return [
      cycleTitle,
      p.employeeNo || "",
      p.employeeNameAr || "",
      p.departmentName || "",
      p.jobTitle || "",
      p.managerName || "",
      getNineBoxLevelLabelAr(p.nineBoxPerformance),
      getNineBoxLevelLabelAr(p.nineBoxPotential),
      p.nineBoxCell || "",
      getNineBoxCellLabelAr(p.nineBoxCell),
      p.finalOverallScore != null ? p.finalOverallScore.toFixed(2) : "",
      p.calibratedScore != null ? p.calibratedScore.toFixed(2) : "",
      getPerformanceRatingLabelAr(p.finalRatingLabel, effectiveScore),
      p.isLocked ? "مقفل ومعتمد" : "مفتوح",
    ];
  });

  return serializeCsvWithBom(headers, rows);
}

/**
 * Downloads 9-Box Talent Grid report as a UTF-8 BOM CSV file compatible with Microsoft Excel.
 */
export function exportNineBoxCsv(
  participants: readonly CycleParticipant[],
  cycleTitle: string,
): string {
  const csv = buildNineBoxCsv(participants, cycleTitle);
  const safeTitle = sanitizeFileSegment(cycleTitle, "performance-cycle");
  triggerUtf8CsvDownload(`nine_box_${safeTitle}.csv`, csv);
  return csv;
}

/**
 * Builds UTF-8 BOM CSV string combining Individual Development Plans (IDP) and
 * Performance Improvement Plans (PIP).
 */
export function buildDevelopmentAndPipCsv(
  devPlans: readonly DevelopmentPlan[],
  pipPlans: readonly PIP[],
  cycleTitle: string,
): string {
  const headers = [
    "الدورة",
    "نوع الخطة",
    "اسم الموظف",
    "العنوان / أوجه القصور",
    "الحالة",
    "نسبة الإنجاز %",
    "تاريخ البداية",
    "تاريخ الإنجاز المستهدف / الانتهاء",
    "المدير المسؤول",
    "المخرجات المتوقعة / عدد البنود",
    "ملاحظات الموارد البشرية / النتيجة",
  ];

  const idpRows = (devPlans || []).map((plan) => [
    cycleTitle,
    "خطة تطوير فردية (IDP)",
    plan.employeeName || "",
    plan.titleAr || "",
    getDevelopmentStatusLabelAr(plan.status),
    `${Number(plan.overallProgressPct ?? 0)}%`,
    "",
    plan.targetCompletionDate || "",
    "",
    plan.items ? `${plan.items.length} بند تطويري` : "0 بند",
    "",
  ]);

  const pipRows = (pipPlans || []).map((pip) => [
    cycleTitle,
    "خطة تحسين أداء (PIP)",
    pip.employeeName || "",
    pip.performanceDeficiencies || "",
    getPipStatusLabelAr(pip.status),
    "",
    pip.startDate || "",
    pip.endDate || "",
    pip.managerName || "",
    pip.expectedOutcomes || "",
    pip.outcome || pip.hrNotes || "",
  ]);

  return serializeCsvWithBom(headers, [...idpRows, ...pipRows]);
}

/**
 * Downloads combined IDP & PIP report as a UTF-8 BOM CSV file compatible with Microsoft Excel.
 */
export function exportDevelopmentAndPipCsv(
  devPlans: readonly DevelopmentPlan[],
  pipPlans: readonly PIP[],
  cycleTitle: string,
): string {
  const csv = buildDevelopmentAndPipCsv(devPlans, pipPlans, cycleTitle);
  const safeTitle = sanitizeFileSegment(cycleTitle, "performance-cycle");
  triggerUtf8CsvDownload(`development_and_pip_${safeTitle}.csv`, csv);
  return csv;
}
