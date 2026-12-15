import { expect, test, type Page } from "@playwright/test";

import { enterDemo, failOnPageErrors, openModule } from "./helpers";

const FORBIDDEN_EXTERNAL_API_COPY = /OpenAI|أدخل مفتاح|ادخل مفتاح/i;

async function openAICopilot(page: Page) {
  await enterDemo(page);
  await openModule(page, "مساعد MadarX الذكي", "ai-copilot");
  await expect(page.getByTestId("ai-copilot-view")).toBeVisible();
  await expect(page.getByTestId("ai-chat-messages")).toBeVisible();
  await expect(
    page
      .locator('[data-testid="ai-chat-message"][data-message-role="assistant"]')
      .first()
  ).toBeVisible();
}

test.describe("مساعد MadarX الذكي ووكيل العمليات (AI Copilot & Operations Agent)", () => {
  test.describe.configure({ timeout: 60_000 });

  test("يفتح شاشة المساعد الذكي في الوضع التجريبي ويعرض أزرار وكيل العمليات الفورية بدون أخطاء JS", async ({
    page,
  }) => {
    const assertNoErrors = failOnPageErrors(page);
    await openAICopilot(page);

    await expect(page.getByTestId("ai-chat-workspace")).toBeVisible();
    await expect(page.getByTestId("ai-quick-prompts")).toBeVisible();

    for (const chipId of [
      "ai-quick-prompt-probation",
      "ai-quick-prompt-attendance",
      "ai-quick-prompt-workflow",
      "ai-quick-prompt-documents",
      "ai-quick-prompt-headcount",
      "ai-quick-prompt-diagnostic",
    ]) {
      await expect(page.getByTestId(chipId)).toBeVisible();
    }

    await expect(page.getByTestId("ai-chat-input")).toBeVisible();
    await expect(page.getByTestId("ai-chat-send-btn")).toBeVisible();

    assertNoErrors();
  });

  test("يجيب زر «مين في فترة التجربة؟» من بيانات النظام الحية دون طلب مفتاح OpenAI", async ({
    page,
  }) => {
    const assertNoErrors = failOnPageErrors(page);
    await openAICopilot(page);

    const assistantMessages = page.locator(
      '[data-testid="ai-chat-message"][data-message-role="assistant"]'
    );
    const initialCount = await assistantMessages.count();

    const probationChip = page.getByTestId("ai-quick-prompt-probation");
    await probationChip.scrollIntoViewIfNeeded();
    await probationChip.click();

    await expect(assistantMessages).toHaveCount(initialCount + 1);
    const latestAssistantMsg = assistantMessages.last();
    await expect(latestAssistantMsg).toBeVisible();
    await expect(latestAssistantMsg).toContainText(
      /فترة التجربة|المادة 53|تحت التجربة/
    );
    await expect(latestAssistantMsg).not.toContainText(
      FORBIDDEN_EXTERNAL_API_COPY
    );
    await expect(page.getByTestId("ai-chat-messages")).not.toContainText(
      FORBIDDEN_EXTERNAL_API_COPY
    );

    assertNoErrors();
  });

  test("يجيب أزرار الطلبات المعلقة وفحص النظام باستجابات تشغيلية فورية من بيانات المنظومة", async ({
    page,
  }) => {
    const assertNoErrors = failOnPageErrors(page);
    await openAICopilot(page);

    const assistantMessages = page.locator(
      '[data-testid="ai-chat-message"][data-message-role="assistant"]'
    );
    let expectedCount = await assistantMessages.count();

    const workflowChip = page.getByTestId("ai-quick-prompt-workflow");
    await workflowChip.scrollIntoViewIfNeeded();
    await workflowChip.click();

    expectedCount += 1;
    await expect(assistantMessages).toHaveCount(expectedCount);
    const workflowReply = assistantMessages.last();
    await expect(workflowReply).toContainText(
      /الطلبات المعلقة|سير الموافقات|معاملات معلقة/
    );
    await expect(workflowReply).not.toContainText(FORBIDDEN_EXTERNAL_API_COPY);

    const diagnosticChip = page.getByTestId("ai-quick-prompt-diagnostic");
    await diagnosticChip.scrollIntoViewIfNeeded();
    await diagnosticChip.click();

    expectedCount += 1;
    await expect(assistantMessages).toHaveCount(expectedCount);
    const diagnosticReply = assistantMessages.last();
    await expect(diagnosticReply).toContainText(
      /الفحص التشغيلي|التشخيص التشغيلي|خطة العمل الفورية|سليم 100%/
    );
    await expect(diagnosticReply).not.toContainText(
      FORBIDDEN_EXTERNAL_API_COPY
    );

    assertNoErrors();
  });

  test("يعرض بطاقة تأكيد إنشاء الموظف عند إرسال أمر إضافة موظف نصياً", async ({
    page,
  }) => {
    const assertNoErrors = failOnPageErrors(page);
    await openAICopilot(page);

    const prompt =
      "أضف موظف اسمه عادل الشمري محاسب عام براتب 8500 ريال هوية 1022334455";
    const chatInput = page.getByTestId("ai-chat-input");
    const sendButton = page.getByTestId("ai-chat-send-btn");

    await chatInput.scrollIntoViewIfNeeded();
    await chatInput.fill(prompt);
    await expect(sendButton).toBeEnabled();
    await sendButton.click();

    const confirmationCard = page.getByTestId("ai-employee-confirmation-card");
    await expect(confirmationCard).toBeVisible();
    await expect(confirmationCard).toContainText(
      "مسودة تعيين موظف جديد (مراجعة الموارد البشرية إلزامية)"
    );
    await expect(
      confirmationCard.getByPlaceholder("غير مستخرج — أدخل الاسم الأول")
    ).toHaveValue("عادل");
    await expect(
      confirmationCard.getByPlaceholder("غير مستخرج — أدخل اسم العائلة")
    ).toHaveValue(/الشمري/);
    await expect(
      confirmationCard.getByPlaceholder("غير مستخرج — أدخل رقم الهوية")
    ).toHaveValue("1022334455");
    await expect(
      confirmationCard.getByPlaceholder("غير مستخرج — أدخل رقم الجوال")
    ).toHaveValue("");
    await expect(
      confirmationCard.getByPlaceholder("غير مستخرج — أدخل البريد الإلكتروني")
    ).toHaveValue("");
    await expect(
      confirmationCard.getByTestId("ai-missing-fields-alert")
    ).toBeVisible();
    await expect(
      confirmationCard.getByTestId("ai-hr-review-checkbox")
    ).toBeVisible();
    await expect(
      confirmationCard.getByTestId("ai-hr-review-checkbox")
    ).not.toBeChecked();
    await expect(
      confirmationCard.getByTestId("ai-confirm-employee-btn")
    ).toBeVisible();
    await expect(
      confirmationCard.getByTestId("ai-confirm-employee-btn")
    ).toBeDisabled();

    assertNoErrors();
  });

  test("يدعم التبديل بين جميع تبويبات المساعد الذكي بدون أخطاء JavaScript", async ({
    page,
  }) => {
    const assertNoErrors = failOnPageErrors(page);
    await openAICopilot(page);

    const reportsTab = page.getByTestId("ai-tab-reports");
    await reportsTab.scrollIntoViewIfNeeded();
    await reportsTab.click();
    await expect(
      page.getByText(/اختر التقرير أو الوحدة المراد تحليلها ذكياً|مؤشر الصحة والامتثال/).first()
    ).toBeVisible();

    const insightsTab = page.getByTestId("ai-tab-insights");
    await insightsTab.scrollIntoViewIfNeeded();
    await insightsTab.click();
    await expect(
      page.getByText(/مركز الرؤى والتنبيهات الاستباقية/).first()
    ).toBeVisible();

    const governanceTab = page.getByTestId("ai-tab-governance");
    await governanceTab.scrollIntoViewIfNeeded();
    await governanceTab.click();
    await expect(
      page.getByText(/سجل الأدوات المحكومة بالصلاحيات/).first()
    ).toBeVisible();
    await expect(
      page.getByText(/بطاقة الفحص الذهبي للأمان/).first()
    ).toBeVisible();

    const chatTab = page.getByTestId("ai-tab-chat");
    await chatTab.scrollIntoViewIfNeeded();
    await chatTab.click();
    await expect(page.getByTestId("ai-chat-workspace")).toBeVisible();
    await expect(page.getByTestId("ai-chat-input")).toBeVisible();

    assertNoErrors();
  });
});
