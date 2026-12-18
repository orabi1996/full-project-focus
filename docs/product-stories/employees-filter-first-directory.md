# مواصفات المنتج وقصص المستخدم — دليل الموظفين المعتمد على الفلترة المسبقة وحالات المسير (`/employees`)

> **المالك (Product Manager):** سارة المنصور  
> **المسار المستهدف:** `/employees` وتكامله مع `/payroll`  
> **المسار المرجعي لقاعدة البيانات:** `drizzle/migrations/0017_employee_directory_status_and_payroll_hold.sql`  
> **الحالة:** معتمد للتنفيذ (Sprint — Filter-First Employee Directory & Payroll Hold)

---

## 1. الرؤية والهدف من الميزة (Product Objective)

في المنشآت المتوسطة والكبيرة، يؤدي تحميل كامل سجل الموظفين فور فتح صفحة `/employees` إلى تشتيت فريق الموارد البشرية والرواتب، وبطء الاستجابة الأولية، وزيادة احتمالية الإجراءات الخاطئة على فئات حساسة (مثل الموقوفين عن العمل أو الموقوفين من مسير الرواتب أو من تمت تصفيتهم).

تعتمد هذه الميزة نهج **البوابة التصفوية أولاً (Filter-First Gateway)** بحيث يبدأ المستخدم باختيار الشريحة المطلوبة أو الحالة التشغيلية أولاً، مع دعم 4 حالات جوهرية في الموارد البشرية والرواتب، وتوفير تحكم صريح وآمن في حالة **إيقاف الصرف من مسير الرواتب (`payroll_hold`)** مع ربط مباشر بمسير الرواتب في `/payroll`.

---

## 2. مصفوفة الحالات الأربع الجوهرية (Core HR Statuses Matrix)

| الحالة المعروضة | المعرّف البرمجي (`p_status` / `p_quick_preset`) | المعيار المعتمد في قاعدة البيانات | الأثر التشغيلي والرواتبي |
| :--- | :---: | :--- | :--- |
| **المفعّل / النشط** | `active` | `employees.status = 'active'` | موظف على رأس العمل ومشمول افتراضياً في الدليل والمسير (ما لم يُفعّل عليه إيقاف المسير). |
| **الموقوف عن العمل** | `suspended` | `employees.status = 'suspended'` | موظف موقوف إدارياً/تأديبياً عن العمل ويُستثنى من القوى العاملة الفعلية (`total_employed`). |
| **موقوف من المسير** | `payroll_hold` | `COALESCE(employees.payroll_hold, false) = true` | موظف مجمّد صرفه في مسير الرواتب مؤقتاً مع توثيق السبب (`payroll_hold_reason`) ومنفّذ الإجراء والتوقيت. |
| **من تمت تصفيتهم** | `settled` | `employees.status = 'terminated'` **أو** وجود سجل تصفية نهائية في `public.settlements` بحالة ليست `cancelled` ولا `rejected` | موظف منتهية خدمته أو صدرت له تصفية مستحقات نهائية ولا يُدرج ضمن الرواتب الدورية. |

---

## 3. قصص المستخدم ومعايير القبول (User Stories & Acceptance Criteria)

### US-1: بوابة الفلترة المسبقة عند فتح دليل الموظفين (`/employees`)
**القصة:**  
بصفتي مدير موارد بشرية أو أخصائي رواتب، أريد أن يعرض مسار `/employees` **بوابة الفلترة والملخص الإحصائي (Filter Gateway)** أولاً دون تفريغ جدول جميع الموظفين تلقائياً عند الدخول، لكي أختار الشريحة المطلوبة (الحالة، القسم، الفرع، البحث، أو خيار عرض الكل الصريح) بسرعة ووضوح دون ضوضاء بصرية أو استعلامات غير ضرورية.

**معايير القبول (Acceptance Criteria):**
- [ ] عند فتح `/employees` بدون معايير فلترة أو بحث مفعّلة، تظهر بوابة الفلترة أولاً وتعرض مؤشرات الأرقام الحقيقية من `get_employee_directory_kpis()` لكل شريحة (النشطين، الموقوفين عن العمل، الموقوفين من المسير، من تمت تصفيتهم).
- [ ] لا يتم استدعاء أو عرض كامل قائمة الموظفين تلقائياً قبل اختيار فلتر حالة/شريحة أو إدخال نص بحث أو النقر الصريح على «عرض جميع الموظفين».
- [ ] عند تطبيق أي فلتر أو شريحة سريعة، يتم استدعاء `get_employee_directory(...)` بترقيم صفحات (`pagination`) من جهة الخادم وبحد أقصى `100` سجل في الصفحة.
- [ ] إمكانية العودة إلى بوابة الفلترة أو مسح الفلاتر بنقرة واحدة لإعادة ضبط العرض.

---

### US-2: التصفية حسب الحالات الأربع الجوهرية للموارد البشرية
**القصة:**  
بصفتي أخصائي موارد بشرية أو مدقق رواتب، أريد تصفية الموظفين بسهولة عبر الحالات الأربع الأساسية: **المفعّل/النشط (`active`)**، **الموقوف عن العمل (`suspended`)**، **موقوف من المسير (`payroll_hold`)**، و**من تمت تصفيتهم (`settled`)** سواء عبر بطاقات البوابة أو قائمة الفلاتر أو الاختصارات السريعة، لكي أصل بدقة إلى الفئة المستهدفة مع تطابق كامل بين عدادات المؤشرات وعدد السجلات المعروضة.

**معايير القبول (Acceptance Criteria):**
- [ ] تدعم دالة `public.get_employee_directory(...)` القيم `active` و`suspended` و`payroll_hold` و`settled` في كلٍ من `p_status` و`p_quick_preset` مع الحفاظ التام على جميع المعاملات الـ 14 والاختصارات السابقة (`saudi`, `expat`, `probation`, `on_leave`, `remote_hybrid`, `complete_profile`, `expiring_docs`).
- [ ] تعيد دالة `public.get_employee_directory_kpis()` العدادات الأربع الجديدة (`suspended_count`, `payroll_hold_count`, `settled_count`, `terminated_count`) مع الحفاظ على جميع المفاتيح السابقة دون أي كسر للعقود الحالية.
- [ ] يتطابق عداد كل حالة في `get_employee_directory_kpis()` مع `total_count` الناتج من `get_employee_directory(p_status => ...)` لنفس المنشأة.
- [ ] يتضمن كل سجل موظف مُعاد من الدليل الحقول الجديدة: `payroll_hold` (منطقي)، `payroll_hold_reason` (نصي للأدوار المخولة)، و`is_settled` (منطقي) لعرض الشارات (Badges) التوضيحية بدقة في الواجهة.

---

### US-3: إدارة إيقاف الموظف من مسير الرواتب وربطه بمسير `/payroll`
**القصة:**  
بصفتي مدير موارد بشرية أو مسؤول رواتب (`payroll_officer`)، أريد تفعيل أو رفع **إيقاف المسير (`payroll_hold`)** عن موظف مع توثيق السبب (`payroll_hold_reason`) من داخل دليل الموظفين أو ملفه، مع ربط واضح بمسير الرواتب في `/payroll`، لكي أضمن عدم صرف راتب لموظف موقوف عن الصرف حتى معالجة وضعه، مع إمكانية مراجعة الموقوفين ورفع الإيقاف لاحقاً بأثر تدريبي وتدقيقي واضح.

**معايير القبول (Acceptance Criteria):**
- [ ] توفير إجراء آمن عبر الدالة `public.set_employee_payroll_hold(p_employee_id, p_hold, p_reason)` لتفعيل الإيقاف (`p_hold = true`) أو رفعه (`p_hold = false`).
- [ ] عند تفعيل الإيقاف، يُحفظ `payroll_hold = true`، `payroll_hold_reason` (بعد إزالة الفراغات)، `payroll_hold_at = now()`، و`payroll_hold_by = auth.uid()`.
- [ ] عند رفع الإيقاف (`p_hold = false`)، تُعاد تهيئة `payroll_hold = false` وتُمسح قيم `payroll_hold_reason` و`payroll_hold_at` و`payroll_hold_by` لمنع بقاء أسباب قديمة مضللة.
- [ ] في مسار `/payroll`، يتم تمييز الموظفين الذين لديهم `payroll_hold = true` واستبعادهم/تعليق صرفهم في دورات المسير مع إظهار سبب الإيقاف ورابط مباشر لمراجعتهم في `/employees` مفلترين على حالة `payroll_hold`.
- [ ] تُحدّث العدادات (`payroll_hold_count`) وقائمة الدليل فوراً بعد نجاح تنفيذ الإجراء دون الحاجة لإعادة تحميل الصفحة بالكامل.

---

## 4. القيود الأمنية والحوكمة (Security & Compliance Constraints)

1. **العزل المستأجري وسياسات أمان الصفوف (`RLS` & Company Scoping):**
   - تحافظ دالتا `get_employee_directory` و`get_employee_directory_kpis` على وضع `SECURITY INVOKER` مع `SET search_path = public, pg_temp` لاحترام صلاحيات الجداول وسياسات `RLS` القائمة دون توسيعها.
   - لا يُسمح لأي مستخدم غير `super_admin` بالوصول إلى بيانات أي موظف خارج `company_id` المعتمد لحسابه؛ وعند غياب سياق منشأة معتمد تُعاد مصفوفة فارغة (`available: false` في المؤشرات).
   - تتحقق دالة `set_employee_payroll_hold` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`) من أن المستخدم مسجّل الدخول (`auth.uid() IS NOT NULL` ما لم يكن `service_role`) وأنه يحمل دور `super_admin` أو أحد الأدوار المخولة (`private_sec.current_user_is_hr()` أو `payroll_officer`) **ومقترناً** بشرط `public.can_access_core_company(v_emp.company_id)`.
2. **تقييد فلترة الرواتب والبيانات الحساسة:**
   - استخدام معاملي `p_min_salary` أو `p_max_salary` محصور حصرياً على أدوار `super_admin` و`payroll_officer` و`finance_officer` (مع وجود منشأة معتمدة)، ويُرفض لغيرهم برمز خطأ الصلاحية `42501` (`Salary filtering is not permitted`).
   - لا تعرض دالة `get_employee_directory` حقول الراتب الأساسي (`basic_salary`) أو الآيبان (`iban`) في مخرجاتها تحت أي ظرف.
   - يقتصر البحث برقم الهوية/الإقامة (`national_id_or_iqama`) وإظهار حقول `phone` و`nationality` و`qiwa_contract_no` على أدوار الموارد البشرية المخولة (`v_is_hr`)، كما يقتصر إظهار `payroll_hold_reason` على أدوار الموارد البشرية والرواتب (`v_is_hr OR v_can_view_payroll`).
   - في `get_employee_directory_kpis()`، تبقى مؤشرات الامتثال الحساسة محجوبة (`0`) عن الموظفين العاديين (`hr_restricted: true`) بينما تُتاح عدادات الحالات المرتبطة بالمسير لأدوار الموارد البشرية والرواتب المخولة.
3. **أقل الصلاحيات التنفيذية للدوال (Explicit Function Grants):**
   - تنفيذ `REVOKE ALL FROM PUBLIC, anon` و`GRANT EXECUTE TO authenticated, service_role` صراحةً على الدوال الثلاث (`get_employee_directory`, `get_employee_directory_kpis`, `set_employee_payroll_hold`).
   - تحديث ذاكرة المخطط المؤقتة لـ PostgREST عبر `NOTIFY pgrst, 'reload schema';`.
