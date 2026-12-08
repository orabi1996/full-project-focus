import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as XLSX from "xlsx";
import { Calendar } from "../components/ui/calendar";
import { ChartContainer, ChartLegendContent, ChartTooltipContent } from "../components/ui/chart";

// ResponsiveContainer measures the viewport after mount; isolate that layout
// boundary so SSR can exercise our actual tooltip/legend content contracts.
vi.mock("recharts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("recharts")>()),
  ResponsiveContainer: ({ children }: { children: ReactNode }) => children,
}));

describe("upgraded UI and spreadsheet interoperability", () => {
  it("round-trips Arabic payroll columns and three-decimal amounts through XLSX", () => {
    const rows = [{ الموظف: "موظف اختباري", العملة: "OMR", "صافي الراتب": 1234.567 }];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), "الرواتب");
    const restored = XLSX.read(XLSX.write(book, { type: "buffer", bookType: "xlsx" }), {
      type: "buffer",
    });
    expect(XLSX.utils.sheet_to_json(restored.Sheets["الرواتب"])).toEqual(rows);
  });

  it("renders the calendar with the current DayPicker class contract", () => {
    const html = renderToStaticMarkup(<Calendar month={new Date(2026, 11, 1)} mode="single" />);
    expect(html).toContain('role="grid"');
    expect(html).toContain('data-day="');
    expect(html).not.toContain("undefined");
  });

  it("renders Recharts 3 tooltip and legend content with injected payloads", () => {
    const html = renderToStaticMarkup(
      <ChartContainer config={{ salary: { label: "صافي الراتب", color: "#123456" } }}>
        <div>
          <ChartTooltipContent
            active
            payload={[
              {
                graphicalItemId: "salary",
                dataKey: "salary",
                name: "salary",
                value: 1234.567,
                payload: {},
              },
            ]}
          />
          <ChartLegendContent
            payload={[{ value: "salary", dataKey: "salary", color: "#123456", type: "square" }]}
          />
        </div>
      </ChartContainer>,
    );
    expect(html).toContain("صافي الراتب");
    expect(html).toContain("1,234.567");
  });
});
