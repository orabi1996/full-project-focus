import { expect, test } from "@playwright/test";
import { enterDemo, openModule } from "./helpers";

test("تستخدم شاشة التدريب مساحة العمل المتاحة على الكمبيوتر والجوال", async ({page}, info) => {
  test.setTimeout(90000);
  if (info.project.name === "chromium") await page.setViewportSize({width: 1920, height: 1080});
  await enterDemo(page);
  await openModule(page, "التدريب والمهارات والشهادات", "learning");
  const route = page.locator("main > .hr-workspace > .space-y-6").first();
  await expect(route).toBeVisible();
  await expect.poll(() => route.evaluate(el => {
    const main = el.closest("main")!;
    const style = getComputedStyle(el);
    const usable = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return main.clientWidth - usable;
  })).toBeLessThanOrEqual(33);
  await expect.poll(() => route.evaluate(el => el.closest("main")!.scrollWidth - el.closest("main")!.clientWidth)).toBeLessThanOrEqual(1);
});
