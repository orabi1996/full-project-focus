# نص اختبار القبول الميداني لبيئة التجربة متعددة المستأجرين (Multi-Tenant Staging UAT Script — `P0-3`)

**المنظومة:** MadarX HRMS Enterprise Platform (React 19 + TanStack Start + Supabase)  
**المؤلف:** سارة المنصور (`PM-01` — Product Manager: Core HR & Auth)  
**الهدف:** التحقق العملي قبل إطلاق البرنامج التجريبي (Pilot Go-Live) من سلامة المصادقة الثنائية (MFA)، العزل الأفقي الكامل بين المنشآت (Multi-Tenant RLS & Storage Isolation)، ثبات البيانات بعد الحفظ وإعادة التحميل الصارم (Hard Refresh)، وتطبيق مصفوفة الصلاحيات (RBAC) عبر جميع الأدوار.  
**معيار الاجتياز الإلزامي:** نجاح **100%** في حالات العزل (`UAT-MT-05`–`09`) والمصادقة (`01`–`04`) والثبات (`10`–`15`)، و**صفر (0)** عيوب حرجة (`Sev-0 / P0`).

---

## 1. قائمة التحقق لإعداد بيئة التجربة (Staging Environment Setup Checklist)

### أ. جاهزية البنية التحتية وإعدادات التشغيل (Pre-Flight Checks)
- [ ] **تعطيل الوضع التجريبي تماماً:** التحقق من أن متغيرات البيئة مضبوطة على `VITE_ENABLE_DEMO_MODE=false` و`NODE_ENV=production`، وعدم ظهور بطاقات `Persona Demo` في `/login`.
- [ ] **تفعيل RLS على كافة جداول المستأجرين:** التأكد من تفعيل `ROW LEVEL SECURITY` (`FORCE ROW LEVEL SECURITY`) على الجداول: `companies`, `departments`, `work_locations`, `employees`, `employee_documents`, `file_objects`, `onboarding_cases`, `employee_movements`, `leave_requests`, `attendance_logs`, `payroll_runs`, `workflow_requests`, `audit_logs`.
- [ ] **تفعيل التخزين السحابي الخاص (Private Buckets):** التحقق من أن جميع الـ 7 buckets التالية مضبوطة كـ `Private` ولا تقبل الوصول العام بدون `Signed URL`:
  `employee-documents` | `company-documents` | `expense-receipts` | `candidate-cvs` | `job-offers` | `employee-avatars` | `leave-attachments`.
- [ ] **جاهزية البريد وMFA:** التحقق من عمل إرسال OTP وروابط استعادة كلمة المرور عبر SMTP الفعلي، وتفعيل تطبيق مصادقة (Google Authenticator / Authy) لاختبار `AAL2`.
- [ ] **تجهيز بيئة المتصفح للمختبِر:** فتح نافذتين معزولتين بالكامل (متصفح عادي أو Profile 1 لـ **Tenant A**، ونافذة متخفية/Profile 2 لـ **Tenant B**) مع تفعيل تبويب `DevTools → Network` لالتقاط الـ `JWT` ومعرّفات الـ `UUID`.

### ب. مصفوفة المنشأتين وحسابات الاختبار (2 Isolated Tenants × 4 Core Roles + Auditor)

| المنشأة (Tenant) | المعرّف المرجعي | السجل التجاري / المنطقة الزمنية | الحسابات المطلوب تهيئتها (ببريد حقيقي أو Alias مراقب) |
|---|---|---|---|
| **Tenant A**<br>شركة المدار للتقنية المحدودة | `TENANT_A_ID` | CR: `1010900001`<br>`Asia/Riyadh` | 1. `emp.a@staging-madarx.test` (`employee` — **EMP_A1**)<br>2. `mgr.a@staging-madarx.test` (`line_manager` — مدير مباشر لـ EMP_A1)<br>3. `hr.a@staging-madarx.test` (`hr_manager` — **MFA مفعل**)<br>4. `pay.a@staging-madarx.test` (`payroll_officer` — **MFA مفعل**)<br>5. `audit.a@staging-madarx.test` (`auditor`) |
| **Tenant B**<br>شركة الرواد الصناعية المحدودة | `TENANT_B_ID` | CR: `1010900002`<br>`Asia/Riyadh` | 1. `emp.b@staging-madarx.test` (`employee` — **EMP_B1**)<br>2. `mgr.b@staging-madarx.test` (`line_manager` — مدير مباشر لـ EMP_B1)<br>3. `hr.b@staging-madarx.test` (`hr_manager` — **MFA مفعل**)<br>4. `pay.b@staging-madarx.test` (`payroll_officer` — **MFA مفعل**)<br>5. `audit.b@staging-madarx.test` (`auditor`) |
| **حساب يتيم (Orphan Check)** | بدون `company_id` | — | `orphan.user@staging-madarx.test` (حساب مُنشأ بالتسجيل المباشر دون ربط بأي منشأة للتحقق من عدم تأسيس عضوية تلقائية). |

### ج. البيانات المرجعية المطلوب زرعها قبل البدء (Pre-Seeded Artifacts)
- [ ] وجود موظف إضافي في Tenant A (`EMP_A2`) وموظف في Tenant B (`EMP_B1`) مع صورة رمزية مرفوعة في `employee-avatars` ومستند مرفوع في `employee-documents` لتسجيل `TENANT_B_EMP_ID` و`TENANT_B_FILE_PATH`.
- [ ] وجود إدارة واحدة وموقع عمل واحد على الأقل في كل منشأة، ووردية دوام مفعّلة لـ `EMP_A1`.

---

## 2. حالات الاختبار التنفيذية (20 E2E Multi-Tenant Staging UAT Cases)

> **تعليمات التنفيذ:** في كل حالة اختبار تُوثق النتيجة (`PASS / FAIL / BLOCKED`)، ويلزم إرفاق لقطة شاشة أو استجابة `Network` لأي حالة `FAIL`. اختصار **Hard Refresh** يعني `Ctrl+Shift+R` (Windows) أو `Cmd+Shift+R` (macOS).

### المجموعة 1: المصادقة والتحقق الثنائي وأمن الجلسة (Auth + MFA)

| الرمز | عنوان الاختبار | الدور / المنشأة | خطوات التنفيذ التفصيلية (Steps) | النتيجة المتوقعة (Expected Result) | الحالة |
|---|---|---|---|---|---|
| **`UAT-MT-01`** | الدخول بكلمة المرور والتحقق من عزل وضع Demo | `emp.a` (Tenant A) | 1. افتح `/login` وتحقق من عدم وجود قسم `Persona Demo`.<br>2. أدخل كلمة مرور خاطئة مع تفعيل `CapsLock` واضغط دخول.<br>3. أدخل بيانات `emp.a` الصحيحة واضغط «تسجيل الدخول إلى المنظومة». | يظهر تنبيه `CapsLock` وتهتز البطاقة عند الخطأ دون مسح البريد؛ وعند النجاح يُعاد التوجيه إلى `/dashboard` وتُحمّل بيانات Tenant A فقط دون أي خيار Demo. | `[ ]` |
| **`UAT-MT-02`** | الدخول عبر Email OTP ومؤقت التهدئة 60 ثانية | `mgr.a` (Tenant A) | 1. انتقل لتبويب «رمز التحقق OTP» وأدخل بريد `mgr.a` واضغط إرسال.<br>2. نفّذ Refresh للصفحة (`F5`) وتأكد من استمرار العداد التنازلي.<br>3. أدخل الرمز المكوّن من 6 أرقام من البريد واضغط «تأكيد الرمز والدخول». | يبقى مؤقت التهدئة (`hrms_auth_otp_cooldown`) نشطاً بعد التحديث؛ وعند إدخال الرمز الصحيح تُنشأ جلسة Supabase حقيقية ويدخل المستخدم بنجاح. | `[ ]` |
| **`UAT-MT-03`** | فرض بوابة التحقق الثنائي الإلزامي (`AAL2 / MFA Gate`) | `pay.a` (Tenant A) | 1. سجّل الدخول بحساب `pay.a` (المفعل عليه TOTP).<br>2. قبل إدخال رمز MFA، حاول فتح `/payroll` و`/dashboard` مباشرة من شريط العنوان.<br>3. الصق رمز TOTP المكون من 6 أرقام في الخانات واضغط «تأكيد الدخول الموثق». | يحجب `AuthGate` كافة المسارات المحمية ويعرض `MfaVerificationGate`؛ وعند لصق الرمز الصحيح تُرفع الجلسة إلى `AAL2` ويُفتح `/payroll`. | `[ ]` |
| **`UAT-MT-04`** | استعادة كلمة المرور وعزل الحساب اليتيم (`No company_id`) | `orphan.user` + `emp.a` | 1. اختبر «نسيت كلمة المرور؟» لحساب `emp.a` وتحديثها عبر رابط الاستعادة (`isRecoveryMode`).<br>2. سجّل الدخول بحساب `orphan.user` غير المرتبط بشركة، وحاول تصفح `/dashboard` أو استعلام `employees` و`departments` عبر Console/REST. | تنجح استعادة كلمة المرور وتُرفض كلمة مرور أقل من 6 خانات؛ ولا يستطيع `orphan.user` قراءة أي بيانات مرجعية أو سجلات لـ Tenant A أو Tenant B (نتيجة فارغة `[]` أو `403`). | `[ ]` |

---

### المجموعة 2: العزل الأفقي متعدد المستأجرين والتخزين السحابي (Horizontal Tenant Isolation)

| الرمز | عنوان الاختبار | الدور / المنشأة | خطوات التنفيذ التفصيلية (Steps) | النتيجة المتوقعة (Expected Result) | الحالة |
|---|---|---|---|---|---|
| **`UAT-MT-05`** | عزل قراءة الملف الوظيفي 360° عبر التلاعب بالرابط | `hr.a` (Tenant A) | 1. من جلسة Tenant B، انسخ `UUID` الخاص بالموظف `EMP_B1`.<br>2. من جلسة `hr.a` (Tenant A)، افتح الرابط `/employees/<EMP_B1_UUID>` مباشرة.<br>3. راقب استجابة الشبكة (`Network`) ومحتوى الشاشة. | تعرض الواجهة حالة «الموظف المطلوب غير موجود» (`Not Found`) ولا يُرجع الخادم أي حقل لـ `EMP_B1` في استجابة JSON. | `[ ]` |
| **`UAT-MT-06`** | عزل الاستعلامات المباشرة عبر Supabase REST (Cross-Tenant Read) | `hr.a` & `pay.a` (Tenant A) | 1. التقط `access_token` (JWT) الخاص بـ `hr.a` من `DevTools`.<br>2. نفّذ طلبات `GET` مباشرة إلى Supabase REST على `employees`, `departments`, `payroll_runs`, `leave_requests`, `audit_logs` مع تمرير `company_id=eq.<TENANT_B_ID>`. | تُرجع جميع الاستعلامات مصفوفة فارغة `[]` (`HTTP 200` بـ 0 صفوف) أو `403` بفضل سياسات RLS؛ صفر تسرب لأي سجل من Tenant B. | `[ ]` |
| **`UAT-MT-07`** | حظر التعديل والحذف العابر للمنشآت (Cross-Tenant Mutation) | `hr.a` (Tenant A) | 1. باستخدام JWT الخاص بـ `hr.a`، أرسل طلب `PATCH` لتعديل `job_title` لـ `EMP_B1`، وطلب `DELETE` لوحدة تنظيمية في Tenant B، وطلب `POST` لإنشاء حركة وظيفية بمعرّف `company_id = TENANT_B_ID`. | تُرفض جميع محاولات التعديل/الحذف/الإدراج (`403` أو `0 rows affected` من RLS) وتظل بيانات Tenant B سليمة 100% عند التحقق من جلسة `hr.b`. | `[ ]` |
| **`UAT-MT-08`** | عزل ملفات التخزين السحابي والروابط الموقعة (`Signed Storage URLs`) | `hr.a` (Tenant A) | 1. من جلسة Tenant B، احصل على `object_path` لصورة ومستند تابعين لـ Tenant B (`<TENANT_B_ID>/<EMP_B1>/...`) في `employee-avatars` و`employee-documents`.<br>2. من جلسة `hr.a`، حاول استدعاء `createSignedUrl` أو `download` لنفس المسار، وحاول فتح الرابط العام المباشر بدون توقيع. | يُرفض طلب توليد `Signed URL` أو التنزيل بخطأ صلاحية (`400/403 Object not found / Unauthorized`)، ويفشل الرابط المباشر غير الموقّع لأن الـ buckets خاصة. | `[ ]` |
| **`UAT-MT-09`** | عزل مؤشرات لوحة القيادة (`/dashboard` RPCs) والبحث الشامل | `hr.a` vs `hr.b` | 1. افتح `/dashboard` في Tenant A وTenant B بالتوازي.<br>2. أنشئ موظفاً جديداً وطلب إجازة معلقاً في Tenant B.<br>3. اضغط زر التحديث (`RefreshCw`) في Tenant A وابحث باسم موظف Tenant B في صندوق الطلبات ودليل الموظفين. | لا تتغير أي أرقام KPI (عدد الموظفين، التوطين، الطلبات المعلقة، مسير الرواتب، شريط التدقيق) في Tenant A، وتُرجع عمليات البحث 0 نتائج. | `[ ]` |

---

### المجموعة 3: ثبات البيانات بعد الحفظ وإعادة التحميل الصارم (Save + Hard Refresh Persistence)

| الرمز | عنوان الاختبار | الدور / المنشأة | خطوات التنفيذ التفصيلية (Steps) | النتيجة المتوقعة (Expected Result) | الحالة |
|---|---|---|---|---|---|
| **`UAT-MT-10`** | ثبات بيانات المنشأة والهيكل والموقع الجغرافي (`/organization`) | `hr.a` (Tenant A) | 1. في `/organization` أنشئ إدارة جديدة («إدارة الامتثال»، رمز `CMP-01`) وموقع عمل جديد بإحداثيات الرياض (`24.7136, 46.6753`) وسياج `200m`.<br>2. نفّذ **Hard Refresh** (`Ctrl+Shift+R`).<br>3. راجع تبويب الإدارات، `OrgChartSvg`، وتبويب المواقع. | تبقى الإدارة والموقع الجغرافي محفوظَين بدقة بعد Hard Refresh وتظهر الإدارة في الشجرة التفاعلية مع رابط خرائط جوجل الصحيح. | `[ ]` |
| **`UAT-MT-11`** | ثبات معالج إضافة موظف (5 خطوات) والصورة الرمزية (`/employees`) | `hr.a` (Tenant A) | 1. في `/employees` أكمل معالج الـ 5 خطوات لإنشاء موظف جديد (شامل راتب، بدلات، وعقد قوى).<br>2. في ملف 360° الذي يُفتح تلقائياً، ارفع صورة PNG (<5MB) عبر `employee-avatars` وعدّل رقم الجوال واحفظ.<br>3. نفّذ **Hard Refresh** وافتح الملف مجدداً. | تبقى جميع حقول الخطوات الـ 5 محفوظة، وتُعرض الصورة عبر `Signed URL` مولّد من `avatar_storage_path` (وليس `blob:` أو رابط منتهٍ)، ويظهر الموظف في `/employees`. | `[ ]` |
| **`UAT-MT-12`** | ثبات التهيئة وفترة التجربة والحركات المؤرخة (`/onboarding`, `/movements`) | `hr.a` (Tenant A) | 1. في `/onboarding` أنشئ ملف تهيئة للموظف الجديد وأكمل مهمة واحدة.<br>2. في `/movements` أنشئ حركة نقل/ترقية بتاريخ اليوم واعتمدها.<br>3. نفّذ **Hard Refresh** على الشاشتين وعلى تبويب «الوظيفة والعقد» بملف 360°. | تظل حالة المهمة مكتملة ونسبة الإنجاز محدثة، وتظهر الحركة بحالة «سارية وفعالة» مع إغلاق التعيين السابق بـ `effective_to` وظهور التسلسل الزمني في 360°. | `[ ]` |
| **`UAT-MT-13`** | ثبات طلب الإجازة ومرفقه (`/leaves`) | `emp.a` (Tenant A) | 1. سجّل الدخول بـ `emp.a` وافتح `/leaves`.<br>2. قدّم طلب إجازة سنوية/مرضية مع رفع ملف مرفق (`leave-attachments`).<br>3. نفّذ **Hard Refresh** وتفقد قائمة طلباتي وملف 360° (تبويب الإجازات والطلبات). | يظهر الطلب بحالة «قيد المراجعة» مع الرقم المرجعي والمرفق القابل للمعاينة بعد Hard Refresh، ويظهر فوراً في صندوق `mgr.a`. | `[ ]` |
| **`UAT-MT-14`** | ثبات تسجيل الحضور وطلب تصحيح البصمة (`/attendance`) | `emp.a` (Tenant A) | 1. سجّل بصمة حضور (`Punch In`) من `/attendance` (أو `/dashboard`) وقدّم طلب تصحيح بصمة ليوم سابق.<br>2. نفّذ **Hard Refresh** وتحقق من سجل الحضور اليومي ومنطقة التوقيت. | يظهر سجل البصمة بتوقيت `Asia/Riyadh` الصحيح ويظل طلب التصحيح محفوظاً في قاعدة البيانات دون فقدان أو تكرار. | `[ ]` |
| **`UAT-MT-15`** | ثبات دورة الموافقات ومسير الرواتب (`/workflows`, `/payroll`) | `mgr.a` ثم `pay.a` (Tenant A) | 1. من حساب `mgr.a` اعتمد طلب الإجازة الخاص بـ `emp.a` من `/workflows` أو `/dashboard` ونفّذ **Hard Refresh**.<br>2. من حساب `pay.a` افتح `/payroll` وأنشئ/احسب مسير راتب للشهر الجاري ونفّذ **Hard Refresh**. | يظل طلب الإجازة معتمداً وينقص رصيد إجازات `emp.a` المتاح؛ ويظل مسير الرواتب محفوظاً بمجاميعه الصافية والبدلات واشتراكات GOSI بعد Hard Refresh. | `[ ]` |

---

### المجموعة 4: مصفوفة الصلاحيات حسب الدور (Role-Scoped RBAC & Field Masking)

| الرمز | عنوان الاختبار | الدور / المنشأة | خطوات التنفيذ التفصيلية (Steps) | النتيجة المتوقعة (Expected Result) | الحالة |
|---|---|---|---|---|---|
| **`UAT-MT-16`** | تقييد دور الموظف العادي (`employee`) ونطاق ملفه الشخصي | `emp.a` (Tenant A) | 1. حاول زيارة `/employees`، `/organization`، `/payroll`، `/rbac`، `/audit` مباشرة.<br>2. افتح `/employees/<EMP_A1_UUID>` (نفسه) ثم افتح `/employees/<EMP_A2_UUID>` (زميل بنفس المنشأة). | يعرض `RouteGuard` رسالة «غير مصرح لك بالوصول» على المسارات الإدارية؛ ويُفتح ملفه الشخصي فقط بينما يُحجب ملف زميله برسالة «غير مصرح لك بعرض بيانات هذا الموظف». | `[ ]` |
| **`UAT-MT-17`** | نطاق المدير المباشر (`line_manager`) وحجب البيانات الحساسة | `mgr.a` (Tenant A) | 1. افتح `/onboarding` (تبويب «تهيئة فريق العمل») و`/workflows` و`/dashboard`.<br>2. تحقق من رؤية مرؤوسيه المباشرين فقط (`EMP_A1`) دون بقية إدارات المنشأة.<br>3. افحص استجابات الشبكة للتحقق من حجب الراتب والـ `IBAN` ورقم الهوية. | يظهر فريقه المباشر فقط، وتُقنّع/تُحجب الحقول الحساسة (`iban`, `basicSalary`, `totalSalary`, `nationalIdOrIqama`) ومؤشرات مسير الرواتب (`غير مخوّل`). | `[ ]` |
| **`UAT-MT-18`** | حدود صلاحية مدير الموارد البشرية (`hr_manager`) | `hr.a` (Tenant A) | 1. تحقق من صلاحيات الإدارة الكاملة في `/organization`، `/employees`، `/onboarding`، `/movements`.<br>2. حاول الدخول إلى `/rbac` و`/integrations` (وخاصة إدارة أسرار التكامل `credentials.manage`). | تنجح كافة عمليات إدارة الموارد البشرية، ويُمنع الدخول إلى `/rbac` و`/integrations` (`RouteGuard`) وإدارة الأسرار المحصورة بـ `super_admin`. | `[ ]` |
| **`UAT-MT-19`** | حدود صلاحية مسؤول الرواتب (`payroll_officer`) | `pay.a` (Tenant A) | 1. افتح `/payroll` و`/reports` و`/dashboard` وتحقق من ظهور مجاميع الرواتب وصلاحية تشغيل المسير.<br>2. حاول زيارة `/organization` و`/employees` و`/onboarding` مباشرة. | يعمل `/payroll` بكامل صلاحياته، بينما يحجب `RouteGuard` الوصول إلى `/organization` و`/employees` و`/onboarding` وفق `moduleAccess`. | `[ ]` |
| **`UAT-MT-20`** | حوكمة المدقق الداخلي للقراءة فقط (`auditor` Read-Only) | `audit.a` (Tenant A) | 1. افتح `/organization`، `/payroll`، `/audit`، `/reports`، `/onboarding`، `/movements`.<br>2. تحقق من اختفاء أزرار الإضافة/التعديل/الحذف/الاعتماد، وجرّب إرسال طلب تعديل مباشر عبر Console/REST. | تُعرض جميع البيانات والتقارير وسجل التدقيق للقراءة فقط، وتُرفض أي محاولة تعديل أو اعتماد من الواجهة ومن الخادم/RLS (`403 Forbidden`). | `[ ]` |

---

## 3. سياسة تصنيف العيوب وجدول الاعتماد النهائي (Go / No-Go Sign-Off)

### سياسة الحسم (Release Gate Criteria)
| مستوى العيب | الوصف | قرار الإطلاق |
|---|---|---|
| **Sev-0 (Blocker)** | أي تسرب بيانات أو ملفات بين Tenant A وTenant B، أو تجاوز Auth/MFA، أو فقدان بيانات بعد Hard Refresh، أو نجاح تعديل غير مصرح به في RLS. | **NO-GO فوري** (تجميد الإطلاق التجريبي حتى الإصلاح وإعادة الاختبار الكامل). |
| **Sev-1 (Critical)** | تعطل مسار رئيسي (إضافة موظف، اعتماد طلب، تشغيل مسير، حفظ موقع GPS) بدون بديل عملي، أو ظهور زر محظور لدور Read-Only. | **NO-GO** حتى الإغلاق والتحقق (`Re-test PASS`). |
| **Sev-2 (Minor)** | خلل تنسيقي/واجهة لا يؤثر على سلامة البيانات أو الصلاحيات. | **GO مشروط** بتسجيله في Backlog السبرنت التالي. |

### ملخص نتائج التنفيذ (Execution Summary)
- **تاريخ التنفيذ:** `____ / ____ / 2026` | **إصدار البناء (Build / Commit SHA):** `________________`
- **رابط بيئة التجربة (Staging URL):** `________________________________________`
- **إجمالي الحالات:** `20` | **ناجح (`PASS`):** `____` | **فاشل (`FAIL`):** `____` | **معطّل (`BLOCKED`):** `____` | **عيوب Sev-0/Sev-1 المفتوحة:** `____`

### جدول التوقيع والاعتماد (Go / No-Go Sign-Off Table)

| الدور والمسؤولية | الاسم | القرار (`GO` / `NO-GO`) | التوقيع / الملاحظات | التاريخ |
|---|---|---|---|---|
| **مدير المنتج (PM-01 — Core HR & Auth)** | سارة المنصور | `[ ] GO`  `[ ] NO-GO` | | |
| **قائد الهندسة (Engineering Lead)** | | `[ ] GO`  `[ ] NO-GO` | | |
| **مسؤول الأمن وعزل قواعد البيانات (RLS & Security)** | | `[ ] GO`  `[ ] NO-GO` | | |
| **قائد الجودة والاختبار (QA Lead)** | | `[ ] GO`  `[ ] NO-GO` | | |
| **مسؤول تشغيل البرنامج التجريبي (Pilot Ops Lead)** | | `[ ] GO`  `[ ] NO-GO` | | |
