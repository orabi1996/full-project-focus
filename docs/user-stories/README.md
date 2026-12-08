# فهرس قصص المستخدم الشامل لنظام مدار إكس (MadarX HRMS User Stories Master Index)

> **تاريخ الإعداد:** ديسمبر 2026  
> **الإعداد:** فريق إدارة المنتجات (5 Product Managers) بناءً على الفحص الفعلي لكافة ملفات المسارات والمكونات ومصفوفة الصلاحيات (`RBAC`) في النظام.  
> **التغطية الكاملة:** **34 شاشة** (100% من شاشات النظام) | **175 قصة مستخدم** بمعايير قبول (`Given / When / Then`) وقواعد تحقق وسيناريوهات اختبارات آلية (QA).

---

## ملخص ملفات قصص المستخدم حسب القطاع

| # | مدير المنتج | الملف | عدد الشاشات | عدد القصص | الشاشات المغطاة |
| :-: | :--- | :--- | :-: | :-: | :--- |
| **1** | **سارة المنصور** (PM-01) | [01-core-hr-auth-stories.md](./01-core-hr-auth-stories.md) | 7 | **40** | `/login`, `/dashboard`, `/organization`, `/employees`, `/employees/$employeeId`, `/onboarding`, `/movements` |
| **2** | **خالد العتيبي** (PM-02) | [02-time-leaves-ops-stories.md](./02-time-leaves-ops-stories.md) | 6 | **30** | `/attendance`, `/shifts`, `/leaves`, `/workflows`, `/ess`, `/data-update` |
| **3** | **نورة القحطاني** (PM-03) | [03-payroll-finance-stories.md](./03-payroll-finance-stories.md) | 7 | **35** | `/payroll`, `/payroll/$runId`, `/loans`, `/expenses`, `/compensation`, `/country-packs`, `/setup` |
| **4** | **طارق الشريف** (PM-04) | [04-talent-performance-stories.md](./04-talent-performance-stories.md) | 6 | **30** | `/recruitment`, `/performance`, `/workforce`, `/learning`, `/talent`, `/engagement` |
| **5** | **ريم الحربي** (PM-05) | [05-ai-governance-assets-stories.md](./05-ai-governance-assets-stories.md) | 8 | **40** | `/ai-copilot`, `/employee-relations`, `/assets`, `/documents`, `/reports`, `/integrations`, `/rbac`, `/audit` |
| — | **الإجمالي** | **5 وثائق قطاعية** | **34 شاشة** | **175 قصة** | **تغطية شاملة بنسبة 100%** |

---

## أبرز الأولويات المنتجاتية (Product Backlog P0) المكتشفة من الفحص الفعلي للكود

1. **اتساق حوكمة RBAC على مستوى الواجهات:** تعميم فحوصات `canManageModule` / `canViewPayroll` على الأزرار الداخلية في شاشات `/attendance`، `/onboarding`، `/movements`، `/rbac` (وضع القراءة لـ `auditor`)، `/compensation`، `/country-packs`، `/talent`، `/engagement`، و`/ai-copilot`.
2. **إصلاح نموذج الموقع الجغرافي في `/organization`:** إضافة حقل `code` أو توليده تلقائياً لتجنب رفض الحفظ.
3. **إصلاح احتساب GOSI في `/employees/$employeeId`:** استبدال `||` بـ `??` لمنع تحويل قيمة `0` للمقيم إلى استقطاع `9.75%`.
4. **ربط هوية الموظف والشركة الفعلية في `/talent` و `/engagement`:** استخدام `currentUser.employeeId` و `useApp().company` بدلاً من العنصر الأول.
5. **إصلاح بوابة المدير MSS في `/ess`:** معالجة تزامن حالة اعتماد طلبات تعديل البيانات وتفادي النصوص الثابتة.
6. **تحديث لوحة التهيئة القانونية للرواتب:** مواءمة أسماء الحقول وعرض الدول السبع المعتمدة (`SA, EG, AE, QA, KW, BH, OM`).
