# مواصفة الباقات، التسعير، وتقييد الميزات (SaaS Packaging, Pricing & Feature-Gating Spec)

**المسؤول:** طارق الشريف (`PM-04` — مدير المنتج)  
**المنتج:** MadarX / Focus HRMS (SaaS Multi-Tenant — React 19 + TanStack Start + Supabase)  
**النطاق:** التغطية الكاملة لـ **34 شاشة** في النظام عبر **3 باقات تجارية** + مخطط `PlanFeatureFlags` الهندسي + متطلبات الفوترة الإلكترونية (`ZATCA Phase 2`).  
**تاريخ الإصدار:** الربع الرابع 2026 (حزمة الإطلاق التجريبي — Pilot Pack)

---

## 1. استراتيجية الباقات والتموضع التجاري (3-Tier SaaS Architecture)

صُممت باقات **MadarX** لتغطية رحلة نمو المنشأة الخليجية من شركة متوسطة في دولة واحدة إلى مجموعة شركات إقليمية متعددة الدول خاضعة لأعلى معايير السيادة الرقمية وحوكمة الذكاء الاصطناعي (`PDPL / SDAIA`):

1. **`MadarX Growth` (باقة النمو التشغيلي):**  
   مخصصة للشركات الصغيرة والمتوسطة (`25 – 250 موظفاً`) في **دولة واحدة** تبحث عن تشغيل فوري ومتكامل للموارد البشرية الأساسية، الحضور والورديات، الإجازات، مسير الرواتب وحماية الأجور (`WPS`)، الخدمة الذاتية (`ESS`)، وسير العمل والموافقات.
2. **`MadarX Enterprise` (الباقة المؤسسية الشاملة):**  
   مخصصة للشركات المتوسطة والكبرى (`150 – 2,500+ موظف`) التي تحتاج **جميع الوحدات الـ 34** لإدارة دورة حياة الموهبة الكاملة (التوظيف `ATS`، الأداء `360°`، المواهب `9-Box` والتعاقب، التعلم والمهارات، الارتباط المؤسسي، علاقات الموظفين، الأصول والعهد، تخطيط القوى العاملة، التقارير المخصصة، والربط الحكومي والمحاسبي `Integrations`).
3. **`MadarX Multi-Country & Sovereign AI` (باقة المجموعات الإقليمية والذكاء السيادي):**  
   مخصصة للمجموعات القابضة والجهات المنظّمة (`500 – 10,000+ موظف`) العاملة في **أكثر من دولة** وتطلب حزم الدول السبع (`SA, AE, EG, KW, QA, BH, OM`)، و**وكيل عمليات الذكاء الاصطناعي المحكوم (`Governed AI Operations Agent`)**، وسلسلة التدقيق المشفرة (`Audit Hash Chain`)، واستضافة سحابية مخصصة داخل المملكة (`Dedicated KSA Hosting`)، واتفاقية مستوى خدمة مؤسسية (`Enterprise SLA 99.95%`).

---

## 2. مصفوفة الميزات والوحدات التفصيلية للشاشات الـ 34 (Exact 34-Screen Feature Matrix)

> **مفتاح الرموز:** `✅ مشمول بالكامل` · `⚡ مشمول بحدود الباقة` · `➕ إضافة اختيارية (Add-on)` · `❌ غير مشمول`  
> **المرجع البرمجي:** جميع المسارات مطابقة لـ `src/routes/_authenticated/*` و`src/routes/login.tsx` ومصفوفة `src/lib/auth/permissions.ts`.

### أ. النواة التأسيسية والهوية وإدارة الموظفين (10 شاشات)

| # | الشاشة | المسار (`Route`) | رمز الوحدة (`moduleId`) | `MadarX Growth` | `MadarX Enterprise` | `Multi-Country & Sovereign AI` | ملاحظات تقييد الميزة (`Feature Gate`) |
|---|---|---|---|---|---|---|---|
| 1 | تسجيل الدخول وبوابة MFA | `/login` | `auth` | ✅ (Email + MFA) | ✅ (+ OIDC / Google) | ✅ (+ SAML SSO / نفاذ) | فرض MFA إلزامياً للأدوار الحساسة في Enterprise+. |
| 2 | لوحة المؤشرات التنفيذية | `/dashboard` | `dashboard` | ✅ (مؤشرات أساسية) | ✅ (مؤشرات 360°) | ✅ (تجميع متعدد الدول) | توحيد العملات عبر الدول في الباقة الثالثة. |
| 3 | التهيئة والإعدادات العامة | `/setup` | `setup` | ⚡ (دولة واحدة) | ✅ (كافة التبويبات) | ✅ (سياسات متعددة الكيانات) | حجب تبويبات تهيئة المواهب والتكاملات عن Growth. |
| 4 | الهيكل التنظيمي والمقار | `/organization` | `organization` | ⚡ (كيان قانوني 1) | ✅ (حتى 5 كيانات) | ✅ (كيانات غير محدودة) | تقييد `max_legal_entities` عبر Feature Flags. |
| 5 | دليل الموظفين | `/employees` | `employees` | ✅ | ✅ | ✅ | يشمل التصدير والبحث والفلترة والترقيم. |
| 6 | ملف الموظف الشامل 360° | `/employees/$employeeId` | `employees` | ⚡ (بيانات أساسية + رواتب) | ✅ (+ أداء/مهارات/عهد) | ✅ (+ سجل دولي وتدقيق) | إخفاء تبويبات الأداء والمواهب في Growth. |
| 7 | مستودع الوثائق والعقود | `/documents` | `documents` | ⚡ (10 GB) | ✅ (100 GB + تنبيهات) | ✅ (1 TB + توقيع وأرشفة) | تطبيق حد التخزين `storage_quota_gb`. |
| 8 | المباشرة وفترة التجربة | `/onboarding` | `onboarding` / `probation` | ⚡ (قوائم مباشرة أساسية) | ✅ (كامل + تقييم 90 يوم) | ✅ (+ أتمتة عابرة للدول) | ربط ذري من `ATS → Onboarding` في Enterprise+. |
| 9 | الحركات والترقيات الوظيفية | `/movements` | `movements` | ❌ | ✅ | ✅ (+ نقل بين الدول) | ربط مباشر بسوق التنقل الداخلي في `/talent`. |
| 10 | التحديث الجماعي للبيانات | `/data-update` | `data_update` | ⚡ (استيراد Excel أساسي) | ✅ (تحديث جماعي + تدقيق) | ✅ (+ API Bulk Sync) | متاح لـ `super_admin` و`hr_manager` فقط. |

### ب. الحضور والوقت والإجازات والخدمة الذاتية (5 شاشات)

| # | الشاشة | المسار (`Route`) | رمز الوحدة (`moduleId`) | `MadarX Growth` | `MadarX Enterprise` | `Multi-Country & Sovereign AI` | ملاحظات تقييد الميزة (`Feature Gate`) |
|---|---|---|---|---|---|---|---|
| 11 | الحضور والانصراف والبصمة | `/attendance` | `attendance` | ✅ (GPS + 3 أجهزة بصمة) | ✅ (أجهزة غير محدودة + API) | ✅ (متعدد المناطق الزمنية) | يشمل نقطة `/api/public/biometric/punch`. |
| 12 | إدارة الورديات والجدولة | `/shifts` | `shifts` | ✅ (حتى 5 جداول) | ✅ (ورديات مرنة ومناوبات) | ✅ (قوانين عمل 7 دول) | يشمل حساب العمل الإضافي والليلي تلقائياً. |
| 13 | إدارة الإجازات والأرصدة | `/leaves` | `leaves` | ✅ | ✅ (+ سياسات مخصصة) | ✅ (إجازات 7 دول) | يشمل الترحيل وحساب بدل الإجازة والمرضية. |
| 14 | الخدمة الذاتية للموظفين (ESS) | `/ess` | `ess` | ✅ (رواتب/إجازات/طلبات) | ✅ (+ أهداف/تدريب/تقدير) | ✅ (+ تطبيق/بوابة متعددة اللغات) | إخفاء بطاقات الوحدات غير المفعّلة تلقائياً. |
| 15 | سير العمل والاعتمادات | `/workflows` | `workflow` | ⚡ (مسارات قياسية 3 مستويات) | ✅ (مسارات شرطية وتفويض) | ✅ (اعتمادات عابرة للكيانات) | تفعيل التفويض والتصعيد الآلي (SLA Escalation) في Enterprise+. |

### ج. الرواتب والتعويضات والعمليات المالية (5 شاشات)

| # | الشاشة | المسار (`Route`) | رمز الوحدة (`moduleId`) | `MadarX Growth` | `MadarX Enterprise` | `Multi-Country & Sovereign AI` | ملاحظات تقييد الميزة (`Feature Gate`) |
|---|---|---|---|---|---|---|---|
| 16 | مسيرات الرواتب وحماية الأجور | `/payroll` | `payroll` | ✅ (دولة واحدة + WPS/GOSI) | ✅ (+ تسويات ونهاية خدمة) | ✅ (رواتب 7 دول متعددة العملات) | دعم ملفات بنوك WPS (مدد / SIF / بنوك الخليج). |
| 17 | تفاصيل مسير الرواتب | `/payroll/$runId` | `payroll` | ✅ (اعتماد + قسائم راتب) | ✅ (+ قيود محاسبية ومقارنة) | ✅ (+ ترحيل ERP آلي) | منع التعديل بعد القفل (`Locked Payroll Run`). |
| 18 | إدارة السلف والقروض | `/loans` | `loans` | ✅ (استقطاع تلقائي) | ✅ (+ جدولة وإعفاء وإعادة هيكلة) | ✅ (متعدد العملات) | ربط آلي باستقطاع مسير الرواتب. |
| 19 | مصروفات الموظفين والمطالبات | `/expenses` | `expenses` | ⚡ (مطالبات أساسية) | ✅ (+ ميزانيات وسقوف وOCR) | ✅ (تحويل عملات + ضرائب) | ربط صرف المطالبات بالمسير أو المالية. |
| 20 | إدارة التعويضات والسلالم | `/compensation` | `compensation` | ❌ | ✅ (سلالم درجات ومراجعة رواتب) | ✅ (+ مقارنات إقليمية وميزانيات) | يربط نتائج المعايرة بزيادات الاستحقاق. |

### د. قطاع المواهب، الاستقطاب، الأداء والتطوير (6 شاشات)

| # | الشاشة | المسار (`Route`) | رمز الوحدة (`moduleId`) | `MadarX Growth` | `MadarX Enterprise` | `Multi-Country & Sovereign AI` | ملاحظات تقييد الميزة (`Feature Gate`) |
|---|---|---|---|---|---|---|---|
| 21 | استقطاب المواهب وتتبع المتقدمين | `/recruitment` | `ats` | ➕ (إضافة اختيارية) | ✅ (ATS + Scorecards + عروض) | ✅ (+ فرز AI مطموس PII وHITL) | يشمل موافقة PDPL وبنك المواهب والتحويل الذري. |
| 22 | تخطيط القوى العاملة والميزانيات | `/workforce` | `workforce` | ❌ | ✅ (خطط/فجوات/توقعات) | ✅ (+ محاكي نطاقات المهني وتوحيد دولي) | ربط مباشر بـ `Requisitions` في ATS. |
| 23 | إدارة وتطوير الأداء 360° | `/performance` | `performance` | ❌ | ✅ (OKRs + 360° + معايرة + IDP/PIP) | ✅ (+ ربط ذكي بالتعويضات والتدريب) | يشمل تجميد المشاركين ومصفوفة 9-Box. |
| 24 | التدريب والمهارات والشهادات | `/learning` | `learning` | ❌ | ✅ (دورات/جلسات/مهارات/شهادات) | ✅ (+ ربط IDP وتدريب إلزامي متعدد الدول) | يشمل قائمة الانتظار Waitlist وتدقيق التراخيص. |
| 25 | المواهب والتعاقب والتنقل الداخلي | `/talent` | `talent` | ❌ | ✅ (مسارات/9-Box/تعاقب/تنقل داخلي) | ✅ (+ تعاقب قيادي على مستوى المجموعة) | يولّد قرارات حركات وظيفية في `/movements`. |
| 26 | الارتباط المؤسسي والنبض والتقدير | `/engagement` | `engagement` | ⚡ (حائط التقدير فقط) | ✅ (استبيانات سرية `<5` + eNPS + خطط) | ✅ (+ تحليل اتجاهات AI بدون PII) | فرض حجب المجموعات الصغرى (`<5`) في كل الباقات. |

### هـ. علاقات الموظفين، الأصول، التقارير والتكاملات (4 شاشات)

| # | الشاشة | المسار (`Route`) | رمز الوحدة (`moduleId`) | `MadarX Growth` | `MadarX Enterprise` | `Multi-Country & Sovereign AI` | ملاحظات تقييد الميزة (`Feature Gate`) |
|---|---|---|---|---|---|---|---|
| 27 | علاقات الموظفين والمخالفات | `/employee-relations` | `employee_relations` | ❌ | ✅ (تحقيقات، جزاءات، تظلمات) | ✅ (+ لوائح عمل 7 دول) | موافقات نظامية متوافقة مع جدول المخالفات. |
| 28 | إدارة الأصول والعهد | `/assets` | `assets` | ❌ | ✅ (تسليم، استرجاع، إخلاء طرف) | ✅ (+ ربط مباشر بالتصفية النهائية) | يمنع إقفال إخلاء الطرف مع وجود عهد معلّقة. |
| 29 | التقارير والتحليلات المخصصة | `/reports` | `reports` | ⚡ (تقارير قياسية PDF/Excel) | ✅ (منشئ تقارير مخصصة + جدولة) | ✅ (+ تصدير BI / Data Warehouse) | فرض حد التقارير المخصصة في Feature Flags. |
| 30 | التكاملات الحكومية والأنظمة | `/integrations` | `integrations` | ⚡ (تصدير ملفات WPS/GOSI فقط) | ✅ (مقيم/قوى/مدد/ERP/Webhooks) | ✅ (ربط API مباشر لـ 7 دول + DLQ) | صلاحية إدارة الأسرار محصورة في `super_admin`. |

### و. الحوكمة، السيادة، التوسع الدولي والذكاء الاصطناعي (4 شاشات)

| # | الشاشة | المسار (`Route`) | رمز الوحدة (`moduleId`) | `MadarX Growth` | `MadarX Enterprise` | `Multi-Country & Sovereign AI` | ملاحظات تقييد الميزة (`Feature Gate`) |
|---|---|---|---|---|---|---|---|
| 31 | مصفوفة الصلاحيات (RBAC) | `/rbac` | `rbac` | ⚡ (أدوار قياسية جاهزة) | ✅ (أدوار مخصصة + نطاقات أقسام) | ✅ (+ سياسات حوكمة متعددة الكيانات) | متاح لـ `super_admin` و`auditor`. |
| 32 | سجل التدقيق والامتثال | `/audit` | `audit` | ⚡ (سجل أساسي 90 يوماً) | ✅ (سجل تفصيلي 2 سنة) | ✅ (**Audit Hash Chain** غير قابل للتلاعب + 7 سنوات) | توثيق تشفيري متسلسل للمراجعة النظامية. |
| 33 | حزم الدول والتشريعات الإقليمية | `/country-packs` | `country_packs` | ⚡ (دولة واحدة مفعّلة) | ⚡ (حتى دولتين — أو إضافة دولة) | ✅ (**جميع الدول الـ 7:** SA, AE, EG, KW, QA, BH, OM) | تشمل التأمينات والضرائب ونهاية الخدمة لكل دولة. |
| 34 | مساعد مدار إكس الذكي (AI Copilot) | `/ai-copilot` | `ai_copilot` | ❌ | ⚡ (استعلامات وتقارير ذكية إرشادية — 500 طلب/شهر) | ✅ (**Governed AI Operations Agent** + طمس PII + HITL + 5,000+ طلب/شهر) | تنفيذ عبر Backend Proxy آمن فقط دون إرسال PII من المتصفح. |

---

## 3. التسعير والمقارنة التنافسية مع سوق الخليج (Pricing Benchmarks — SAR)

### أ. هيكل تسعير MadarX (ريال سعودي — غير شامل ضريبة القيمة المضافة 15%)

| البند التجاري | `MadarX Growth` | `MadarX Enterprise` | `MadarX Multi-Country & Sovereign AI` |
|---|---|---|---|
| **السعر الشهري للموظف (`PEPM` — دفع شهري)** | **29 ر.س** / موظف / شهر | **59 ر.س** / موظف / شهر | **95 ر.س** / موظف / شهر |
| **السعر الشهري للموظف (اشتراك سنوي — خصم 20%)** | **23 ر.س** / موظف / شهر | **47 ر.س** / موظف / شهر | **76 ر.س** / موظف / شهر |
| **الحد الأدنى للاشتراك (Platform Minimum)** | 725 ر.س / شهر (25 موظفاً) | 4,700 ر.س / شهر (100 موظف سنوياً) | 19,000 ر.س / شهر (250 موظفاً سنوياً) |
| **رسوم التأسيس والتهيئة (لمرة واحدة)** | 2,500 ر.س (أو مجاني للسنوي) | 12,000 ر.س | 35,000 ر.س (يشمل تهيئة الاستضافة السيادية) |
| **الاستضافة ومستوى الخدمة (SLA)** | سحابة مشتركة معزولة — `99.5%` | سحابة إقليمية عالية التوافر — `99.9%` | **Dedicated KSA Hosting (الرياض/جدة)** — `99.95%` + دعم `24/7` |

#### عرض الإطلاق التجريبي (Pilot Beta Promo — أول 25 شركة تأسيسية في السعودية والخليج)
- **فترة تجريبية محكومة:** 60 يوماً بتشغيل متوازٍ (`Parallel Payroll Run`) مع استشارة تهيئة مجانية.
- **خصم الروّاد (`Founding Partner Discount`):** **35% خصم على السنة الأولى** (أي **38 ر.س/موظف** لـ `Enterprise` و**62 ر.س/موظف** لـ `Multi-Country & Sovereign AI` عند التعاقد السنوي) مع تثبيت السعر لعامين.
- **حوافز الانتقال:** ترحيل مجاني لبيانات الموظفين والأرصدة من Excel أو الأنظمة المنافسة + إعفاء 100% من رسوم التأسيس.

### ب. المقارنة المرجعية مع المنافسين في السوق الخليجي (2026 Benchmarks)

| معيار المقارنة | **MadarX** (سنوي) | **Jisr (جسر)** | **ZenHR (زن إتش آر)** | **Bayzat (بيزات)** | ميزة MadarX التنافسية |
|---|---|---|---|---|---|
| **النطاق السعري التقديري (PEPM)** | **23 – 76 ر.س** | ~25 – 55 ر.س (+ إضافات) | ~22 – 52 ر.س (+ إضافات) | ~30 – 65 ر.س (مربوط غالباً بالتأمين) | شفافية السعر بدون فواتير مجزأة لكل وحدة مواهب. |
| **عمق إدارة المواهب والأداء** | **كامل (ATS + 360° + 9-Box + Succession + LMS + Mobility)** | أساسي/متوسط (أداء وتوظيف محدودان) | جيد (ATS + أداء بدون 9-Box وتعاقب) | محدود في التعاقب والتعلم | منصة واحدة تغني عن شراء Elevatus أو LMS منفصل. |
| **تغطية الدول والتشريعات** | **7 دول مدمجة** (SA, AE, EG, KW, QA, BH, OM) | السعودية بالدرجة الأولى | الخليج ومصر والأردن | الإمارات والسعودية | محرك قواعد رواتب ونهاية خدمة موحّد للمجموعات الإقليمية. |
| **الذكاء الاصطناعي وامتثال PDPL** | **Governed AI + Zero-PII Proxy + Audit Hash Chain + KSA Dedicated** | مساعدات محدودة | تقارير وأتمتة قياسية | أتمتة تذاكر وتأمين | تموضع فريد للجهات المنظّمة والشركات الكبرى في السعودية. |

### ج. الإضافات الاختيارية (`Add-ons Catalog`)
- **تفعيل دولة إضافية** على باقة `Enterprise`: `1,500 ر.س / شهر / دولة`.
- **تفعيل وحدة التوظيف `ATS`** على باقة `Growth`: `12 ر.س / موظف / شهر` (أو باقة ثابتة `900 ر.س / شهر`).
- **حزمة رصيد ذكاء اصطناعي إضافي:** `1,200 ر.س` لكل `5,000` استدعاء محكوم إضافي.
- **مدير حساب تقني مخصص (`TAM`) وربط ERP مخصص (SAP/Oracle/Odoo):** حسب نطاق العمل (`SOW`).

---

## 4. المخطط التقني لتقييد الميزات (`PlanFeatureFlags` JSON Schema)

يُخزن هذا الكائن لكل شركة في جدول `tenant_subscriptions.feature_flags` (JSONB) مع نسخة موثقة في الخادم، ويُقرأ في الواجهة عبر `useEntitlements()` بالتوازي مع `RouteGuard` وفي الخادم عبر `RLS / Edge Functions` (عدم الاعتماد على الواجهة وحدها أبداً).

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://madarx.sa/schemas/plan-feature-flags.v1.json",
  "title": "PlanFeatureFlags",
  "description": "Server-authoritative SaaS plan entitlements, module gates, quotas, and governance flags for MadarX HRMS.",
  "type": "object",
  "required": [
    "schema_version",
    "plan_tier",
    "billing_cycle",
    "status",
    "seat_limits",
    "country_entitlements",
    "module_gates",
    "quotas",
    "governance_flags",
    "sla"
  ],
  "additionalProperties": false,
  "properties": {
    "schema_version": { "type": "string", "const": "1.0.0" },
    "plan_tier": {
      "type": "string",
      "enum": ["growth", "enterprise", "multi_country_sovereign_ai"]
    },
    "billing_cycle": { "type": "string", "enum": ["monthly", "annual", "pilot_beta"] },
    "status": {
      "type": "string",
      "enum": ["trialing", "active", "past_due", "grace_period", "suspended"]
    },
    "trial_ends_at": { "type": ["string", "null"], "format": "date-time" },
    "seat_limits": {
      "type": "object",
      "required": ["contracted_seats", "soft_overage_pct", "hard_block_on_limit", "max_legal_entities"],
      "properties": {
        "contracted_seats": { "type": "integer", "minimum": 1 },
        "soft_overage_pct": { "type": "integer", "minimum": 0, "maximum": 50, "default": 10 },
        "hard_block_on_limit": { "type": "boolean", "default": false },
        "max_legal_entities": { "type": "integer", "minimum": 1 }
      }
    },
    "country_entitlements": {
      "type": "object",
      "required": ["max_countries", "enabled_country_codes", "multi_currency_consolidation"],
      "properties": {
        "max_countries": { "type": "integer", "minimum": 1, "maximum": 7 },
        "enabled_country_codes": {
          "type": "array",
          "items": { "type": "string", "enum": ["SA", "AE", "EG", "KW", "QA", "BH", "OM"] },
          "minItems": 1,
          "uniqueItems": true
        },
        "multi_currency_consolidation": { "type": "boolean" }
      }
    },
    "module_gates": {
      "type": "object",
      "description": "Exact boolean/level gates mapped to moduleId in src/lib/auth/permissions.ts",
      "required": [
        "dashboard", "setup", "organization", "employees", "documents",
        "onboarding", "probation", "movements", "data_update",
        "attendance", "shifts", "leaves", "ess", "workflow",
        "payroll", "loans", "expenses", "compensation",
        "ats", "workforce", "performance", "learning", "talent", "engagement",
        "employee_relations", "assets", "reports", "integrations",
        "rbac", "audit", "country_packs", "ai_copilot"
      ],
      "additionalProperties": false,
      "properties": {
        "dashboard": { "type": "string", "enum": ["basic", "executive_360", "multi_country"] },
        "setup": { "type": "boolean" },
        "organization": { "type": "boolean" },
        "employees": { "type": "boolean" },
        "documents": { "type": "boolean" },
        "onboarding": { "type": "string", "enum": ["off", "basic", "full_atomic"] },
        "probation": { "type": "boolean" },
        "movements": { "type": "boolean" },
        "data_update": { "type": "string", "enum": ["basic_import", "full_bulk", "api_bulk"] },
        "attendance": { "type": "boolean" },
        "shifts": { "type": "boolean" },
        "leaves": { "type": "boolean" },
        "ess": { "type": "boolean" },
        "workflow": { "type": "string", "enum": ["standard", "conditional_delegation", "cross_entity"] },
        "payroll": { "type": "string", "enum": ["single_country_wps", "enterprise_settlements", "multi_country_erp"] },
        "loans": { "type": "boolean" },
        "expenses": { "type": "string", "enum": ["off", "basic", "full_ocr"] },
        "compensation": { "type": "boolean" },
        "ats": { "type": "string", "enum": ["off", "core_ats", "ai_screening_hitl"] },
        "workforce": { "type": "string", "enum": ["off", "standard", "nitaqat_simulator"] },
        "performance": { "type": "boolean" },
        "learning": { "type": "boolean" },
        "talent": { "type": "boolean" },
        "engagement": { "type": "string", "enum": ["off", "recognition_only", "full_surveys_enps"] },
        "employee_relations": { "type": "boolean" },
        "assets": { "type": "boolean" },
        "reports": { "type": "string", "enum": ["standard", "custom_builder", "bi_warehouse"] },
        "integrations": { "type": "string", "enum": ["wps_export_only", "gov_and_erp", "multi_country_api_dlq"] },
        "rbac": { "type": "string", "enum": ["preset_roles", "custom_roles", "multi_entity_policies"] },
        "audit": { "type": "string", "enum": ["basic_90d", "detailed_2y", "hash_chain_7y"] },
        "country_packs": { "type": "boolean" },
        "ai_copilot": { "type": "string", "enum": ["off", "advisory_only", "governed_operations_agent"] }
      }
    },
    "quotas": {
      "type": "object",
      "required": [
        "storage_quota_gb",
        "max_biometric_devices",
        "max_custom_reports",
        "ai_monthly_requests",
        "audit_retention_days",
        "webhook_endpoints"
      ],
      "properties": {
        "storage_quota_gb": { "type": "integer", "minimum": 5 },
        "max_biometric_devices": { "type": "integer", "minimum": 0 },
        "max_custom_reports": { "type": "integer", "minimum": 0 },
        "ai_monthly_requests": { "type": "integer", "minimum": 0 },
        "audit_retention_days": { "type": "integer", "minimum": 90 },
        "webhook_endpoints": { "type": "integer", "minimum": 0 }
      }
    },
    "governance_flags": {
      "type": "object",
      "required": [
        "audit_hash_chain_enabled",
        "dedicated_ksa_hosting",
        "sso_saml_enabled",
        "mfa_mandatory_for_admins",
        "pdpl_auto_retention_purge",
        "ai_zero_pii_proxy_enforced",
        "ai_hitl_approval_required",
        "engagement_min_group_suppression"
      ],
      "properties": {
        "audit_hash_chain_enabled": { "type": "boolean" },
        "dedicated_ksa_hosting": { "type": "boolean" },
        "sso_saml_enabled": { "type": "boolean" },
        "mfa_mandatory_for_admins": { "type": "boolean" },
        "pdpl_auto_retention_purge": { "type": "boolean" },
        "ai_zero_pii_proxy_enforced": { "type": "boolean", "const": true },
        "ai_hitl_approval_required": { "type": "boolean", "const": true },
        "engagement_min_group_suppression": { "type": "integer", "minimum": 5, "default": 5 }
      }
    },
    "sla": {
      "type": "object",
      "required": ["uptime_pct", "support_channel", "p1_response_minutes"],
      "properties": {
        "uptime_pct": { "type": "number", "enum": [99.5, 99.9, 99.95] },
        "support_channel": { "type": "string", "enum": ["email_chat", "priority_phone", "dedicated_tam_24x7"] },
        "p1_response_minutes": { "type": "integer", "enum": [240, 60, 15] }
      }
    }
  }
}
```

### قواعد التنفيذ الهندسي لتقييد الميزات (Engineering Guardrails)
1. **ثنائية الحماية (`RouteGuard` + `Supabase RLS`):** يُحدّث `RouteGuard.tsx` لفحص `canAccessPlanModule(subscriptionFlags, moduleId)` قبل فحص `canAccessModule(currentRole, moduleId)`؛ وفي حال عدم شمول الوحدة في الباقة تُعرض بطاقة ترقية نظيفة (`Upgrade Callout`) بدلاً من خطأ `403 RBAC` مربك. كما تُفرض نفس الأعلام داخل RPCs (مثل منع تشغيل `ai_copilot` أو إضافة دولة ثانية في قاعدة البيانات).
2. **ثوابت الامتثال غير القابلة للتعطيل:** `ai_zero_pii_proxy_enforced: true` و`ai_hitl_approval_required: true` و`engagement_min_group_suppression >= 5` ثوابت نظامية في المخطط لا يجوز خفضها في أي باقة.
3. **سياسة التجاوز المرن للمقاعد (`Soft Seat Overage`):** عند تجاوز عدد الموظفين النشطين لـ `contracted_seats` بنسبة تصل إلى `10%`، لا يُمنع إنشاء موظف جديد (لحماية استمرارية التشغيل والرواتب)، بل يُطلق تنبيه فوترة وتُضاف المقاعد الإضافية تلقائياً في دورة التسوية التالية (`True-Up`).

---

## 5. متطلبات الفوترة الإلكترونية السعودية (`ZATCA Phase 2`) وإدارة الاشتراكات

بما أن **MadarX** تُسوّق وتُفوتر رسمياً لشركات داخل المملكة العربية السعودية والخليج، يجب أن يلتزم محرك فوترة الاشتراكات (Billing Engine) بمتطلبات **المرحلة الثانية (الربط والتكامل — ZATCA Fatoora Phase 2)** منذ اليوم الأول:

1. **نوع الفاتورة والربط اللحظي (B2B Standard Tax Invoice Clearance):**
   - تصدر جميع فواتير الاشتراكات للعملاء المسجلين ضريبياً كفواتير ضريبية قياسية (`Standard Tax Invoice — Type 388`) بصيغة `XML (UBL 2.1)` متوافقة مع مواصفة الزكاة والضريبة والجمارك.
   - يجب تمرير كل فاتورة عبر واجهة **الاعتماد اللحظي (`ZATCA Clearance API`)** قبل إرسال ملف `PDF/A-3` المدمج به الـ XML للعميل.
2. **الحقول التشفيرية والضريبية الإلزامية في كل فاتورة:**
   - الرقم التسلسلي المتتابع (`ICV`)، المعرّف الفريد (`UUID`)، بصمة الفاتورة السابقة (`PIH — Previous Invoice Hash`)، الختم التشفيري (`ECDSA Cryptographic Stamp / CSID`)، ورمز الاستجابة السريعة (`QR Code TLV` بـ 9 حقول).
   - الرقم الضريبي للمورّد (`MadarX VAT 15 digits`) + الرقم الضريبي للعميل (`Buyer VAT`) + العنوان الوطني السعودي (`Short Address / Building / Street / District / City / Postal Code`).
3. **حساب الضرائب متعدد الدول (`Multi-Country Tax Rules`):**
   - عملاء المملكة العربية السعودية: `15% VAT` (مع إصدار فاتورة `ZATCA Clearance`).
   - عملاء خارج المملكة (الإمارات/قطر/الكويت/البحرين/عُمان/مصر) المفوترين من الكيان السعودي: تصدير خدمات (`Zero-Rated Export of Services — 0%` وفق شروط المادة 33 من اللائحة التنفيذية لضريبة القيمة المضافة مع إثبات مقر العميل خارج المملكة وإصدار فاتورة ZATCA بصفر ضريبة ورمز إعفاء `VATEX-SA-32`).
4. **تسوية المقاعد والإشعارات الدائنة/المدينة (`Seat Proration & Credit/Debit Notes`):**
   - تُحتسب الفاتورة على أساس **عدد الموظفين النشطين (`Active + On Leave + Probation`)** في لقطة اليوم الأول من كل فترة فوترة (أو متوسط الذروة الشهرية).
   - أي ترقية باقة أو إضافة مقاعد خلال الدورة تُصدر بها **فاتورة إضافية أو إشعار مدين (`Debit Note — Type 383`)** مربوط برقم الفاتورة الأصلية؛ وأي إلغاء أو خطأ فوترة أو خصم ترويجي لاحق يُصدر به **إشعار دائن (`Credit Note — Type 381`)** معتمد من ZATCA (يُحظر تعديل أو حذف الفاتورة المعتمدة نهائياً).
5. **قنوات التحصيل والأتمتة:**
   - **باقة Growth:** دفع إلكتروني متكرر عبر `مدى (Mada)` / البطاقات الائتمانية / `Apple Pay` (بوابة محلية مرخصة من البنك المركزي السعودي مثل Moyasar أو HyperPay) مع فترة سماح `7 أيام` قبل التقييد القرائي.
   - **باقتا Enterprise وMulti-Country:** فواتير `PO / Net-30` عبر التحويل البنكي (`IBAN`) أو نظام **سداد (`SADAD Biller`)** مع تسوية آلية وفترة سماح `15 يوماً` وإشعارات تصعيد قبل أي تعليق للخدمة (مع إبقاء حق تنزيل البيانات مفتوحاً دوماً).
