import { expect, test, type Page } from "@playwright/test";

import { enterDemo, failOnPageErrors, openModule } from "./helpers";

interface MockEmployeeRow {
  id: string;
  employee_no: string;
  first_name_ar: string;
  last_name_ar: string;
  first_name_en: string;
  last_name_en: string;
  full_name: string;
  email: string;
  phone: string;
  job_title: string;
  status: "active" | "probation" | "on_leave" | "suspended";
  hire_date: string;
  contract_type: "full_time" | "part_time" | "contract";
  work_type: "onsite" | "hybrid" | "remote";
  department_id: string;
  department_name: string;
  subsidiary_id: string;
  subsidiary_name: string;
  work_location_id: string;
  work_location_name: string;
  avatar_url: string | null;
  avatar_storage_path: string | null;
  completion_score: number;
  nationality: string;
  qiwa_contract_no: string | null;
  gender: "male" | "female";
  job_grade: string;
}

const MOCK_EMPLOYEES: MockEmployeeRow[] = [
  {
    id: "emp-core-001",
    employee_no: "EMP-1001",
    first_name_ar: "سارة",
    last_name_ar: "المنصور",
    first_name_en: "Sara",
    last_name_en: "Al-Mansour",
    full_name: "سارة المنصور",
    email: "sara.mansour@madarx.demo",
    phone: "+966500001001",
    job_title: "مدير عمليات الموارد البشرية",
    status: "active",
    hire_date: "2023-03-15",
    contract_type: "full_time",
    work_type: "onsite",
    department_id: "dept-hr",
    department_name: "إدارة الموارد البشرية",
    subsidiary_id: "sub-hq",
    subsidiary_name: "المقر الرئيسي - الرياض",
    work_location_id: "loc-ruh",
    work_location_name: "الرياض",
    avatar_url: null,
    avatar_storage_path: null,
    completion_score: 96,
    nationality: "سعودي",
    qiwa_contract_no: "QW-2023-1001",
    gender: "female",
    job_grade: "G8",
  },
  {
    id: "emp-core-002",
    employee_no: "EMP-1002",
    first_name_ar: "طارق",
    last_name_ar: "عبدالله",
    first_name_en: "Tariq",
    last_name_en: "Abdullah",
    full_name: "طارق عبدالله",
    email: "tariq.abdullah@madarx.demo",
    phone: "+966500001002",
    job_title: "مهندس برمجيات أول",
    status: "probation",
    hire_date: "2026-02-01",
    contract_type: "full_time",
    work_type: "hybrid",
    department_id: "dept-eng",
    department_name: "قطاع التقنية والهندسة",
    subsidiary_id: "sub-hq",
    subsidiary_name: "المقر الرئيسي - الرياض",
    work_location_id: "loc-ruh",
    work_location_name: "الرياض",
    avatar_url: null,
    avatar_storage_path: null,
    completion_score: 84,
    nationality: "مصري",
    qiwa_contract_no: "QW-2026-1002",
    gender: "male",
    job_grade: "G7",
  },
];

async function mockEmployeeDirectory(page: Page) {
  await page.route("**/rest/v1/rpc/get_employee_directory_kpis", async (route) => {
    await route.fulfill({
      json: {
        available: true,
        total_employees: MOCK_EMPLOYEES.length,
        total_employed: MOCK_EMPLOYEES.length,
        active_employees: 1,
        saudi_employees: 1,
        expat_employees: 1,
        non_saudi_employees: 1,
        unknown_nationality_count: 0,
        saudization_rate: 50,
        probation_count: 1,
        on_leave_count: 0,
        expiring_docs_count: 0,
        hr_restricted: false,
      },
    });
  });

  await page.route("**/rest/v1/rpc/get_employee_directory", async (route) => {
    let body: Record<string, unknown> = {};
    try {
      body = (route.request().postDataJSON() as Record<string, unknown>) ?? {};
    } catch {
      body = {};
    }

    const search = typeof body.p_search === "string" ? body.p_search.trim().toLowerCase() : "";
    const status = typeof body.p_status === "string" ? body.p_status : "";
    const quickPreset = typeof body.p_quick_preset === "string" ? body.p_quick_preset : "";

    const filtered = MOCK_EMPLOYEES.filter((emp) => {
      if (search) {
        const haystack = [
          emp.full_name,
          emp.first_name_ar,
          emp.last_name_ar,
          emp.employee_no,
          emp.job_title,
          emp.email,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      if (status && emp.status !== status) return false;
      if (quickPreset === "saudi" && emp.nationality !== "سعودي") return false;
      if (quickPreset === "expat" && emp.nationality === "سعودي") return false;
      if (quickPreset === "probation" && emp.status !== "probation") return false;
      if (quickPreset === "on_leave" && emp.status !== "on_leave") return false;
      if (quickPreset === "remote_hybrid" && !["remote", "hybrid"].includes(emp.work_type)) {
        return false;
      }
      if (quickPreset === "complete_profile" && emp.completion_score < 95) return false;
      return true;
    });

    await route.fulfill({
      json: {
        items: filtered,
        total_count: filtered.length,
        page: 1,
        page_size: 25,
      },
    });
  });
}

async function selectRadixTab(page: Page, name: string | RegExp) {
  const tab = page.getByRole("tab", { name });
  await tab.scrollIntoViewIfNeeded();
  await tab.click();
  await expect(tab).toHaveAttribute("data-state", "active");
}

test.describe("الموارد البشرية الأساسية: لوحة القيادة والموظفين والتهيئة والتنقلات", () => {
  test.describe.configure({ timeout: 60_000 });

  test("الدخول التجريبي يعرض لوحة القيادة والمؤشرات التنفيذية بدون أخطاء (US-CORE-006 / US-CORE-007)", async ({
    page,
  }) => {
    const assertNoErrors = failOnPageErrors(page);
    await enterDemo(page);

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByText("مركز القيادة والرقابة التشغيلية المعتمدة")).toBeVisible();

    for (const kpiLabel of [
      "الانضباط والحضور اليوم",
      "نسبة التوطين",
      "طلبات بانتظار القرار",
      "مسير الرواتب (WPS)",
      "رادار الامتثال والوثائق",
    ]) {
      await expect(page.getByText(kpiLabel).first()).toBeVisible();
    }

    // Period selector presets switch cleanly without page errors
    for (const preset of ["اليوم", "آخر 7 أيام", "هذا الشهر"]) {
      const presetBtn = page.getByRole("button", { name: preset, exact: true });
      await presetBtn.scrollIntoViewIfNeeded();
      await presetBtn.click();
    }

    assertNoErrors();
  });

  test("دليل الموظفين: التحميل والبحث والتصفية السريعة والمتقدمة وتبديل العرض (US-CORE-019 / US-CORE-020)", async ({
    page,
  }) => {
    const assertNoErrors = failOnPageErrors(page);
    await enterDemo(page);
    await mockEmployeeDirectory(page);

    await openModule(page, "دليل وملفات الموظفين", "employees");
    await expect(page.getByRole("heading", { name: /دليل وملفات الموظفين الموحد/ })).toBeVisible();

    // KPI summary strip renders
    await expect(page.getByText("على رأس العمل / في الخدمة")).toBeVisible();
    await expect(page.getByText(/الكوادر الوطنية/)).toBeVisible();
    await expect(page.getByText(/الكوادر المقيمة/)).toBeVisible();

    // Both mocked employees render in directory
    await expect(page.getByText("سارة المنصور")).toBeVisible();
    await expect(page.getByText("طارق عبدالله")).toBeVisible();

    // Search filters directory results
    const searchInput = page.locator('input[placeholder*="بحث بالاسم"]');
    await searchInput.fill("سارة");
    await expect(page.getByText("سارة المنصور")).toBeVisible();
    await expect(page.getByText("طارق عبدالله")).toHaveCount(0);

    // Clear search and test quick preset filter
    await searchInput.fill("");
    await expect(page.getByText("طارق عبدالله")).toBeVisible();

    const probationPill = page.getByRole("button", { name: /تحت التجربة/ }).first();
    await probationPill.scrollIntoViewIfNeeded();
    await probationPill.click();
    await expect(page.getByText("طارق عبدالله")).toBeVisible();
    await expect(page.getByText("سارة المنصور")).toHaveCount(0);

    // Reset quick preset via "الكل"
    await page.getByRole("button", { name: /الكل \(/ }).click();
    await expect(page.getByText("سارة المنصور")).toBeVisible();

    // Advanced filter drawer + status filter + reset (desktop-focused workflow)
    if (!test.info().project.name.includes("mobile")) {
      await page.getByRole("button", { name: /تصفية متقدمة/ }).click();
      await expect(page.getByText("لوحة التصفية المتقدمة والتخصيص الشامل")).toBeVisible();

      const statusSelect = page.locator("select", {
        has: page.locator('option[value="probation"]'),
      });
      await statusSelect.selectOption("probation");
      await expect(page.getByText("طارق عبدالله")).toBeVisible();
      await expect(page.getByText("سارة المنصور")).toHaveCount(0);

      await page.getByRole("button", { name: /إعادة ضبط/ }).click();
      await expect(page.getByText("سارة المنصور")).toBeVisible();
      await expect(page.getByText("طارق عبدالله")).toBeVisible();

      // Switch between Cards and Table views
      await page.getByRole("button", { name: "بطاقات", exact: true }).click();
      await expect(page.getByText("سارة المنصور")).toBeVisible();
      await page.getByRole("button", { name: "جدول", exact: true }).click();
      await expect(page.getByText("سارة المنصور")).toBeVisible();
    }

    assertNoErrors();
  });

  test("معالج إضافة موظف جديد (5 خطوات): الفتح والترجمة الصوتية والتنقل بين الخطوات (US-CORE-021 / US-CORE-022)", async ({
    page,
  }) => {
    test.skip(test.info().project.name.includes("mobile"), "المسار المكتبي فقط لمعالج الـ 5 خطوات");
    const assertNoErrors = failOnPageErrors(page);
    await enterDemo(page);

    await openModule(page, "دليل وملفات الموظفين", "employees");

    await page.getByRole("button", { name: "إضافة موظف جديد", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(
      /إضافة موظف جديد \(5 خطوات مرتبة\)|معالج تسجيل وتعيين موظف جديد \(5 خطوات شاملة\)/,
    );
    await expect(dialog).toContainText("الخطوة 1 من 5");

    // Step 1: Arabic name input triggers automatic English transliteration & live preview
    await dialog.getByPlaceholder("مثال: محمد").fill("محمد");
    await dialog.getByPlaceholder("مثال: العتيبي").fill("العتيبي");
    await expect(dialog.getByPlaceholder("Mohammed")).not.toHaveValue("");
    await expect(dialog).toContainText("محمد العتيبي");

    // Navigate cleanly across all 5 wizard steps
    for (const nextStep of [2, 3, 4, 5]) {
      await dialog.getByRole("button", { name: new RegExp(`التالي \\(الخطوة ${nextStep}\\)`) }).click();
      await expect(dialog).toContainText(`الخطوة ${nextStep} من 5`);
    }

    await expect(
      dialog.getByRole("button", { name: /إنهاء وحفظ وفتح ملف الموظف 360/ }),
    ).toBeVisible();

    // Close wizard cleanly
    await dialog.getByRole("button", { name: "إلغاء", exact: true }).click();
    await expect(dialog).toBeHidden();

    assertNoErrors();
  });

  test("شاشة تهيئة الموظفين الجدد وفترة التجربة (/onboarding) تعرض التبويبات والمحتوى بدون أخطاء (US-CORE-030 – US-CORE-035)", async ({
    page,
  }) => {
    const assertNoErrors = failOnPageErrors(page);
    await enterDemo(page);

    await openModule(page, "التهيئة وفترة التجربة", "onboarding");
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(
      page.getByRole("heading", { name: /تهيئة الموظفين الجدد وفترة التجربة/ }),
    ).toBeVisible();

    // Overview KPI cards
    for (const label of [
      "الملفات النشطة",
      "جاهز للمباشرة",
      "مراجعات تجربة مستحقة",
      "نسبة اجتياز التجربة",
    ]) {
      await expect(page.getByText(label).first()).toBeVisible();
    }

    // Cases tab renders search bar and filter cleanly
    const casesTabBtn = page.getByRole("button", { name: /ملفات التهيئة/ }).first();
    await casesTabBtn.scrollIntoViewIfNeeded();
    await casesTabBtn.click();
    await expect(page.getByPlaceholder("بحث بالاسم، الرقم الوظيفي، المسمى...")).toBeVisible();

    // Remaining onboarding tabs render cleanly
    const tabChecks: Array<[RegExp, string]> = [
      [/جاهزية المباشرة/, "مصفوفة جاهزية المباشرة لليوم الأول"],
      [/إدارة فترة التجربة/, "إدارة وحوكمة فترات التجربة"],
      [/النماذج القياسية/, "نماذج التهيئة المعتمدة للمنشأة"],
      [/مكتبة المهام/, "مكتبة المهام المعيارية للتهيئة"],
    ];

    for (const [tabPattern, expectedContent] of tabChecks) {
      const tabBtn = page.getByRole("button", { name: tabPattern }).first();
      await tabBtn.scrollIntoViewIfNeeded();
      await tabBtn.click();
      await expect(page.getByText(expectedContent).first()).toBeVisible();
    }

    // Create Onboarding Case modal opens cleanly on desktop
    if (!test.info().project.name.includes("mobile")) {
      await page.getByRole("button", { name: /بدء تهيئة موظف جديد/ }).click();
      await expect(page.getByRole("heading", { name: "بدء رحلة تهيئة موظف جديد" })).toBeVisible();
    }

    assertNoErrors();
  });

  test("شاشة تنقلات الموظفين ودورة الحياة الوظيفية (/movements) تعرض التبويبات والمحتوى بدون أخطاء (US-CORE-036 – US-CORE-040)", async ({
    page,
  }) => {
    const assertNoErrors = failOnPageErrors(page);
    await enterDemo(page);

    await openModule(page, "تنقلات الموظفين والترقيات", "movements");
    await expect(page).toHaveURL(/\/movements$/);
    await expect(
      page.getByRole("heading", { name: /تنقلات الموظفين ودورة الحياة الوظيفية/ }),
    ).toBeVisible();

    // Summary KPIs render
    for (const label of ["إجمالي الحركات", "قيد المراجعة", "مجدولة مستقبلاً", "سارية وفعالة"]) {
      await expect(page.getByText(label).first()).toBeVisible();
    }

    // Switch through all Movements tabs cleanly
    const tabChecks: Array<[string | RegExp, string]> = [
      [/طلبات قيد المراجعة/, "طلبات الحركات الوظيفية قيد المراجعة"],
      [/حركات مجدولة مستقبلاً/, "الحركات المجدولة مستقبلاً"],
      [/حركات سارية/, "الحركات السارية والفعالة"],
      [/التكليفات والإعارات/, "إدارة التكليفات والإعارات المؤقتة"],
      [/السجل الزمني لكافة الحركات/, "السجل الزمني لكافة التنقلات"],
      [/التنقلات الجماعية/, "استوديو التنقلات الجماعية (Bulk Operations)"],
    ];

    for (const [tabPattern, expectedHeading] of tabChecks) {
      await selectRadixTab(page, tabPattern);
      await expect(page.getByText(expectedHeading).first()).toBeVisible();
    }

    // Create Movement modal opens cleanly on desktop
    if (!test.info().project.name.includes("mobile")) {
      await page.getByRole("button", { name: /طلب حركة وظيفية/ }).click();
      await expect(page.getByRole("dialog")).toContainText("طلب حركة وظيفية جديدة");
    }

    assertNoErrors();
  });
});
