# التقرير الهندسي لتدقيق البنية والأمان وجودة الشيفرة — MadarX HRMS (2026)

- **المُدقِّق:** ليلى العنزي (DEV-10 — Architecture, Security & Code Quality Engineer)
- **نطاق الفحص:** البنية المعمارية العامة، مسارات التطبيق (`src/routes/`)، طبقة المصادقة والصلاحيات (`src/lib/auth/`)، الفحص الساكن (`ESLint` / `TypeScript`)، والأداء التشغيلي.
- **الحالة العامة:** **جيد ومستقر للإنتاج مع ملاحظات أمنية وتقنية قابلة للتحسين السريع.**

---

## 1. صحة البنية المعمارية (Architecture Health)

### نقاط القوة المؤكدة
- **بنية توجيه حديثة وموحدة:** يعتمد النظام على **TanStack Start / TanStack Router** مع 33 مساراً محمياً تحت `src/routes/_authenticated/`، وملف جذر موحد (`src/routes/__root.tsx`) يضبط اللغة والاتجاه (`lang="ar" dir="rtl"`) ويحمل الخطوط والأيقونات عبر `head.links` التزاماً بقواعد المشروع.
- **ملكية أحادية وموثقة لـ `QueryClient`:** يتم إنشاء المثيل المعتمد في `src/router.tsx` وتمريره عبر `Route.useRouteContext()` داخل `__root.tsx` بحيث يغلف `QueryClientProvider` مكوّن `AuthProvider`، مع اختبارات عقدية (`query-client-ownership.test.ts`) تضمن تطهير ذاكرة البيانات الحساسة فور تسجيل الخروج أو تبديل الهوية.
- **حركة واجهة تدريجية آمنة:** مكوّن `AppMotion` محمّل بعد الإماهة (hydration) مرة واحدة في الجذر، ويحترم `prefers-reduced-motion` ولا يعطل الشاشات التشغيلية عند فشل التحميل.
- **عزل بيئة العرض التجريبي (Demo Isolation):** محكوم برمجياً بمتغير `import.meta.env.PROD` و `VITE_ENABLE_DEMO_MODE` ومغطى باختبارات أمنية (`production-auth.test.ts`, `security-contract.test.ts`).

### الفجوات المعمارية المرصودة
1. **ازدواجية وتعارض تعريفات RBAC (Drift):**
   - توجد مصفوفتان منفصلتان للصلاحيات: `moduleAccess` في `src/lib/auth/permissions.ts` و`INITIAL_ENTERPRISE_GROUPS` في `src/lib/auth/rbac-definitions.ts`.
   - مثال فعلي للتعارض: تمنح `permissions.ts` وصول `country_packs` لجميع الأدوار (`allRoles`) بينما تمنعها `rbac-definitions.ts` عن مجموعة الموظفين (`view: false`). كما أن شاشة `data_update` موجودة في `permissions.ts` وليست مدرجة ضمن كتالوج الشاشات `ALL_SYSTEM_SCREENS` (29 شاشة).
2. **تباين العلامة التجارية في عناوين المسارات:** 24 مساراً في `src/routes/_authenticated/` ما زالت تحمل اللاحقة القديمة `Focus HRMS` في `meta.title` بينما تستخدم المسارات الأحدث (9 مسارات) علامة `MadarX`.
3. **مواءمة نهايات الأسطر (Line Endings):** وجود خليط بين `CRLF` و`LF` في بعض الملفات الجذرية مثل `src/routes/__root.tsx`.

---

## 2. حالة أمن المسارات والمصادقة والصلاحيات (Route & Auth Security)

### الضوابط الأمنية القائمة
- **فرض المصادقة الثنائية AAL2:** يمنع `AuthGate` الوصول لأي مسار محمي قبل اجتياز تحدي MFA (`needsMfa`) حتى بعد إعادة تحميل الصفحة.
- **تحقق خادمي من JWT:** يعتمد `requireSupabaseAuth` (`src/integrations/supabase/auth-middleware.ts`) على التحقق الفعلي عبر `supabase.auth.getClaims(token)` للوظائف الخادمية (`createServerFn`).
- **تغطية مسارات محمية كاملة:** جميع المسارات الـ 33 تحت `_authenticated/` مغطاة إما بـ `<RouteGuard>` (31 مساراً) أو بفحص `canAccessModule` مخصص للنطاق (مساران ديناميكيان: `employees/$employeeId.tsx` و`payroll/$runId.tsx`).

### الإصلاحات الأمنية والوظيفية المُنفّذة في هذا التدقيق
| الملف | التحسين المُنفّذ | الأثر |
|---|---|---|
| `src/routes/api/public/biometric/punch.ts` | استبدال مقارنة الرمز المباشرة (`!==`) بمقارنة ثابتة الزمن (`constantTimeTokenMatch`)، التحقق الصارم من بنية JSON و`punch_type` و`punch_time` وإحداثيات GPS ونسق UUID القياسي، منع تسريب رسائل أخطاء PostgreSQL في استجابات `500`، عزل أخطاء `recomputeDay` بعد الحفظ، وإضافة ترويسة `X-Content-Type-Options: nosniff`. | **أمني عالٍ + استقرار API** |
| `src/lib/auth/AuthContext.tsx` | تطبيق مبدأ الفشل الآمن (Fail-Closed) في `loadRole` بإعادة الدور إلى `employee` عند حدوث خطأ قاعدة بيانات، تصفير الدور فوراً عند تبدل هوية المستخدم لمنع تسرب الصلاحيات المؤقت، تشديد التحقق من رمز TOTP ليكون 6 أرقام فقط (`/^\d{6}$/`)، وتصفير الحالة المحلية فوراً داخل `signOut`. | **أمني عالٍ (RBAC/MFA)** |
| `src/lib/auth/mfa.ts` | تشديد التحقق من رمز التحقق ليكون 6 أرقام رقمية فقط قبل إرسال الطلب إلى Supabase. | **أمني متوسط** |
| `src/lib/auth/security.ts` | التحقق المبكر من اختلاف كلمة المرور الجديدة عن الحالية قبل طلب إعادة المصادقة، واستخدام `crypto.randomUUID()` لتوليد معرّفات أحداث التدقيق الأمني. | **أمني وجودة** |
| `src/routes/__root.tsx` | تعريب شاشة الأخطاء الجذرية (`ErrorComponent`) بالكامل لتطابق RTL، إضافة `role="alert"` و`type="button"` لإمكانية الوصول، وحصر عرض `err.message` التقني في بيئة التطوير فقط (`import.meta.env.DEV`). | **أمني + إمكانية وصول + RTL** |
| `src/routes/_authenticated/employees/$employeeId.tsx` | إصلاح خلل تنقل RBAC: توجيه الموظف العادي عند الرجوع من ملفه الشخصي إلى `/ess` بدلاً من `/employees` (التي كانت تظهر له شاشة رفض صلاحية)، وإضافة `role="alert"`. | **تجربة مستخدم + RBAC** |
| `src/routes/_authenticated/payroll/$runId.tsx` | إضافة `role="alert"` على حاوية رفض الصلاحية لتحسين قارئات الشاشة. | **إمكانية وصول** |

### مخاطر أمنية متبقية (خارج نطاق التعديل الحالي — تحتاج عملاً خادمياً/قاعدياً)
1. **نقطة البصمة العامة (`/api/public/biometric/punch`):**
   - `device_token` مخزّن كنص صريح في جدول `biometric_devices`؛ يجب الانتقال إلى تخزين بصمة مشفرة (SHA-256 Hash) مع دعم تدوير المفاتيح.
   - الجدول `biometric_devices` لا يفرض عزلاً صريحاً على مستوى `company_id` بين الجهاز والموظف؛ يجب ربط الجهاز بالمنشأة والتحقق من تطابق `employee.company_id` لمنع تسجيل بصمات عابرة للمنشآت (Cross-Tenant Punching).
   - غياب تقييد المعدل (Rate Limiting) على هذه النقطة العامة.
2. **نقطة المهام المجدولة (`src/server.ts` — `/api/cron/run`):** مقارنة `providedSecret !== expectedSecret` غير ثابتة الزمن؛ يُنصح باستخدام مقارنة ثابتة الزمن مشابهة لما طُبِّق في `punch.ts`.

---

## 3. حالة الفحص الساكن (Lint & TypeScript Status)

### TypeScript (`npm run typecheck`)
- **النتيجة:** ناجح بالكامل (**0 أخطاء**) بعد جميع التعديلات.
- **ملاحظة إعدادات (`tsconfig.json`):** `strict: true` مفعّل، بينما `noUnusedLocals` و`noUnusedParameters` و`noUncheckedIndexedAccess` معطّلة؛ يُفضّل تفعيل `noUnusedLocals` تدريجياً لتقليل الكود الميت.

### ESLint (`npm run lint` و `npx eslint src/routes src/lib/auth`)
- **نطاق التدقيق (`src/routes` و `src/lib/auth`):** انخفضت التحذيرات من **3 تحذيرات** إلى **0 أخطاء و 0 تحذيرات** بعد إزالة `any` من `punch.ts` ومعالجة تحذير Fast Refresh في `AuthContext.tsx`.
- **إجمالي المشروع (`npm run lint`):** **1,563 ملاحظة (5 أخطاء + 1,558 تحذيراً)** موزعة كالتالي:
  - **الأخطاء الـ 5 (تقع في ملفات فرق أخرى ولم يتم لمسها التزاماً بملكية الملفات):**
    1. `src/components/ai/AICopilotView.tsx` (السطر 174): خطآن `no-useless-escape` (`\``).
    2. `src/lib/ai/ocr-employee-extractor.ts` (السطران 78 و79): خطآن `prefer-const` (`firstNameEn`, `lastNameEn`).
    3. `src/lib/data/ai-repository.ts` (السطر 2165): خطأ واحد `no-useless-escape` (`\.`).
  - **توزيع التحذيرات على مستوى المشروع:**
    - `@typescript-eslint/no-explicit-any`: **1,534 تحذيراً** (يمثل 98.5% من إجمالي التحذيرات).
    - `react-hooks/exhaustive-deps`: **14 تحذيراً** (تستوجب المراجعة لتفادي حالات إغلاق قديمة Stale Closures).
    - `react-refresh/only-export-components`: **10 تحذيرات** (انخفضت الآن إلى 9 بعد إصلاح `AuthContext.tsx`).

### نتائج الاختبارات المستهدفة
- تنفيذ `npx vitest run src/lib/auth src/tests/query-client-ownership.test.ts src/tests/security-contract.test.ts`: **نجاح 7 ملفات اختبار / 59 اختباراً بنسبة 100%**.

---

## 4. ملاحظات الأداء (Performance Observations)

1. **تجزئة الحزم على مستوى المسارات (Route Code-Splitting):**
   - تم تحويل `src/routes/_authenticated/data-update.tsx` من استيراد مباشر (Eager) إلى `React.lazy()` + `<Suspense>` لتصبح **33/33 من المسارات المحمية** محمّلة كسولاً بشكل متسق. كما أن مكتبة `xlsx` محمّلة ديناميكياً داخل معالجات الاستيراد والتصدير فقط.
2. **ازدواجية مكتبات الواجهة والخطوط (Bundle Weight):**
   - يضم `package.json` كلاً من **MUI (`@mui/material` + `@emotion/*`)** و**Radix UI + Tailwind CSS 4** معاً، ما يضاعف حجم الحزمة الأساسية إذا استُخدمت مكونات من النظامين في الشاشات الأولى.
   - تحميل خطوط `Cairo` و`Roboto` عبر `@fontsource/*` بالتوازي مع استدعاء Google Fonts (`Alexandria`, `Cairo`, `Plus Jakarta Sans`, `Material Symbols Rounded`) في `__root.tsx` يسبب تكراراً غير ضروري في موارد الخطوط.
3. **مراقب DOM العام في `AppMotion.tsx`:**
   - يراقب `MutationObserver` كامل `document.body` مع `subtree: true`، ما يؤدي إلى جدولة `requestAnimationFrame` و`querySelectorAll` مع كل تحديث جدولي أو تصفية فورية في الجداول الكبيرة؛ يُنصح بتضييق نطاق المراقبة إلى عنصر `<main>` فقط أو تطبيق `debounce` خفيف.
4. **إعدادات `QueryClient` جيدة للأداء:**
   - `staleTime: 2 min` و`refetchOnWindowFocus: false` يمنعان عواصف الاستعلامات على بيانات الرواتب والموظفين، مع إيقاف إعادة المحاولة التلقائية على أخطاء `401/403/404`.

---

## 5. أهم 5 خطوات هندسية ذات أولوية (Top 5 Prioritized Next Steps)

1. **[P0 — أمني/خادمي] تحصين بوابة البصمة والمهام المجدولة:**
   - إضافة `company_id` لجدول `biometric_devices` والتحقق من تطابق منشأة الجهاز والموظف في `/api/public/biometric/punch`، وتخزين `device_token` كـ SHA-256 Hash، وتفعيل Rate Limiting (مثلاً عبر Cloudflare/Nitro middleware)، وتطبيق مقارنة ثابتة الزمن على `CRON_SECRET` في `src/server.ts`.
2. **[P0 — جودة CI] تصفير أخطاء ESLint الخمسة فوراً وتفعيل بوابة CI:**
   - إصلاح الأخطاء الخمسة في `AICopilotView.tsx` و`ocr-employee-extractor.ts` و`ai-repository.ts` حتى يعود `npm run lint` برمز خروج `0`، وإلزام مروره في خط أنابيب الدمج (PR CI Gate).
3. **[P1 — معماري/RBAC] توحيد مصدر الحقيقة لصلاحيات RBAC:**
   - اشتقاق `moduleAccess` و`INITIAL_ENTERPRISE_GROUPS` من تعريف واحد موحد، مع إضافة `data_update` إلى كتالوج الشاشات وحل التعارض في صلاحية `country_packs` بين الملفين.
4. **[P1 — جودة وصيانة] خطة تقليص تحذيرات `no-explicit-any` و`exhaustive-deps`:**
   - معالجة تحذيرات `react-hooks/exhaustive-deps` الـ 14 أولاً (لأثرها المباشر على صحة البيانات)، ثم تقليص `no-explicit-any` (1,534 تحذيراً) عبر اعتماد أنواع Supabase المولّدة (`Database["public"]["Tables"]`) في طبقة المستودعات والوظائف الخادمية.
5. **[P2 — أداء وتجربة مستخدم] ترشيد الأصول وتوحيد الهوية:**
   - إزالة تكرار الخطوط بين `@fontsource/*` وGoogle Fonts، وتضييق `MutationObserver` في `AppMotion.tsx` إلى `<main>`، وتوحيد لاحقة `meta.title` في المسارات الـ 24 القديمة من `Focus HRMS` إلى `MadarX`.
