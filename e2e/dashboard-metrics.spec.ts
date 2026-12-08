import { expect, test } from "@playwright/test";
import { enterDemo } from "./helpers";

test("يحفظ تخصيص المؤشرات ويعيد الخيارات الافتراضية", async ({ page }) => {
  await enterDemo(page);
  const section = page.getByRole("region", { name: "المؤشرات الرئيسية" });
  const cards = section.locator(".classera-kpi-card:visible");
  await expect(cards).toHaveCount(6);

  await section.getByText("تخصيص المؤشرات", { exact: true }).click();
  const employees = section.getByRole("checkbox", { name: "الموظفون", exact: true });
  await employees.uncheck();
  await expect(cards).toHaveCount(5);

  await page.reload();
  await expect(cards).toHaveCount(5);
  await section.getByText("تخصيص المؤشرات", { exact: true }).click();
  await expect(employees).not.toBeChecked();
  await section.getByRole("button", { name: "إعادة الافتراضي" }).click();
  await expect(cards).toHaveCount(6);
});
