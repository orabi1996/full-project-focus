import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import * as XLSX from "xlsx";
import { enterDemo, openModule } from "./helpers";
import { IMPORT_COLUMNS, templateHeaders } from "../src/lib/business/employee-import-rules";

test("download the employee workbook and validate a round trip without saving", async ({ page }) => {
  test.setTimeout(100_000);
  await enterDemo(page);
  await openModule(page, "دليل وملفات الموظفين", "employees");
  await page.getByRole("button", {name:"استيراد من Excel", exact:true}).click();
  await expect(page).toHaveURL(/\/data-update$/);
  const pending = page.waitForEvent("download");
  await page.getByRole("button", {name:"تحميل نموذج الإكسل"}).click();
  const download = await pending;
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
  const book = XLSX.read(await readFile(await download.path()), { type: "buffer" });
  expect(book.SheetNames).toEqual(["الموظفين", "دليل الحقول"]);
  const sheet = book.Sheets[book.SheetNames[0]];
  const headers = XLSX.utils.sheet_to_json<string[]>(sheet, {header:1})[0];
  expect(headers).toEqual(templateHeaders());
  expect(headers).toHaveLength(26);
  const guide = XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[1]], {header:1});
  expect(guide.slice(1).map(row => row[1])).toEqual(IMPORT_COLUMNS.map(c => c.key));
  const row: Record<string,string> = { employee_no:"00042", first_name_ar:"موظف", last_name_ar:"تجريبي",
    job_title:"محاسب", hire_date:"2026-01-01", basic_salary:"٥٠٠٠", housing_allowance:"500",
    transport_allowance:"200", total_salary:"5700", work_email:"test@example.org" };
  const cells = IMPORT_COLUMNS.map(col => row[col.key] ?? "");
  const upload = () => page.locator('input[type="file"][aria-label="ملف الإكسل"]').setInputFiles({
    name:"test.xlsx", mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer:XLSX.write(book, {bookType:"xlsx", type:"buffer"}),
  });
  XLSX.utils.sheet_add_aoa(sheet,[cells],{origin:"A2"});
  await upload();
  const preview = page.locator("main tbody");
  await expect(preview).toContainText("00042");
  await expect(preview).toContainText("موظف تجريبي");
  await expect(preview).toContainText("محاسب");
  // Leave row 3 empty so that a duplicate is correctly reported at its physical row.
  XLSX.utils.sheet_add_aoa(sheet,[cells],{origin:"A4"});
  await upload();
  await expect(page.getByText(/صف 4: .*الرقم الوظيفي مكرر/)).toBeVisible();
  await expect(page.getByRole("button", {name:"استيراد 1 موظف"})).toBeDisabled();
  await page.getByRole("link", {name:"العودة إلى دليل الموظفين"}).click();
  await expect(page).toHaveURL(/\/employees$/);
});
