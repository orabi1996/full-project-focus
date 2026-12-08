# تحديث المكتبات — ديسمبر 2026

تاريخ المراجعة 8 ديسمبر 2026. خط الأساس `da5de2dd6615746d736733f27e374515ae3e9aa9` من المستودع الأصلي.
هذه مراجعة لترقية المكتبات، وليست اعتمادًا للجاهزية التشغيلية أو النظامية.

## نطاق التغيير

- تحديث المكتبات المباشرة والتبعيات غير المباشرة إلى أحدث الإصدارات المتوافقة التي تحقق منها سجل npm في تاريخ المراجعة.
- تحديث React وVite وTanStack وSupabase وTailwind وRadix والنماذج والأيقونات والتقارير وOCR وأدوات الفحص والاختبارات.
- ترحيل تحقق Server Functions من `inputValidator` إلى `validator` مع الحفاظ على الدوال وقواعد التحقق نفسها.
- ترحيل اختبارات Vitest إلى صيغة `{ concurrent: false }` و`maxWorkers` دون حذف حالات اختبار أو خفض حدود التغطية.
- تكييف بيانات Tooltip وLegend في Recharts 3، ومفتاح شبكة التقويم في DayPicker 10.
- تحديث SheetJS من tarball الرسمي ذي الإصدار الثابت وchecksum في lockfile. سجل npm القديم لهذه المكتبة لا يعرض الإصدار الحالي.
- اعتماد npm و`package-lock.json` وحذف `bun.lock` القديم المتعارض مع شجرة التبعيات المحدثة.
- إضافة فحص npm audit للثغرات العالية والحرجة ضمن CI.

## استثناءات التوافق المقصودة

| الحزمة                               | القرار          | السبب                                                                                                                           |
| ------------------------------------ | --------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript                           | 6.0.3           | أحدث إصدار ضمن نطاق دعم typescript-eslint `>=4.8.4 <6.1.0`. الإصدار 7 يحتاج ترحيل سلسلة الأدوات أولًا.                           |
| @types/node                          | 22.20.7         | مطابقة Node 22 المستخدم في CI وDocker. الحد الأدنى المعلن 22.12.0.                                                              |
| Nitro                                | 3.0.260603-beta | الإصدار RC الحالي لا يقبله peer range لحزمة إعدادات الاستضافة. تم الإبقاء على الإصدار المتوافق بدل تجاوز فحص peer dependencies. |
| esbuild داخل @esbuild-kit/core-utils | ^0.25.12        | معالجة التبعية القديمة المتأثرة ضمن drizzle-kit. يلزم استمرار فحص أوامر إنشاء الترحيلات قبل استخدامها.                          |

## التحقق

- تثبيت نظيف عبر `npm ci --include=dev` نجح.
- فحص npm audit للشجرة الكاملة انخفض من 27 تنبيهًا إلى صفر، بما فيها تبعيات التطوير. هذه نتيجة بتاريخ الفحص وليست ضمانًا دائمًا.
- TypeScript والبناء الإنتاجي نجحا بعد تكييف واجهات المكتبات.
- مجموعة الاختبارات الأساسية نجحت بـ1296 اختبارًا، و24 حالة متروكة أصلًا. أضيفت ثلاثة اختبارات توافق لتصدير Excel العربي والتقويم وبيانات الرسم.
- التغطية للملفات المحددة فقط بلغت 95.06% statements و93.38% branches و96% functions و96.12% lines. ليست تغطية شاملة لكل المشروع.
- ESLint لا يحتوي أخطاء مانعة، ويعرض تحذيرات قديمة وتحذيرات جديدة. قواعد Hooks الأصلية باقية، وتشخيصات React Compiler وقاعدتا ESLint 10 الجديدتان ظاهرة كتحذيرات ضمن خطة تنظيف منفصلة.
- اختبارات المتصفح المحلية تعذرت بسبب غياب الملف التنفيذي للمتصفح ومنع تنزيله في بيئة العمل. يجب نجاح CI للكمبيوتر والموبايل قبل الدمج.
- لا تغييرات لقاعدة البيانات أو نسب مالية أو بيانات موظفين ضمن هذه الدفعة.

## الإصدارات المباشرة المتغيرة

| الحزمة                              | الإصدار المقفل السابق | الإصدار المقفل الجديد |
| ----------------------------------- | --------------------- | --------------------- |
| `@fontsource/cairo`                 | 5.3.0                 | 5.3.1                 |
| `@fontsource/roboto`                | 5.3.0                 | 5.3.1                 |
| `@hookform/resolvers`               | 5.9.1                 | 7.0.12                |
| `@mui/material`                     | 7.3.11                | 9.6.0                 |
| `@radix-ui/react-accordion`         | 1.2.20                | 1.3.4                 |
| `@radix-ui/react-alert-dialog`      | 1.1.23                | 1.2.4                 |
| `@radix-ui/react-aspect-ratio`      | 1.1.15                | 1.2.3                 |
| `@radix-ui/react-avatar`            | 1.2.6                 | 1.3.4                 |
| `@radix-ui/react-checkbox`          | 1.3.11                | 1.4.4                 |
| `@radix-ui/react-collapsible`       | 1.1.20                | 1.2.4                 |
| `@radix-ui/react-context-menu`      | 2.3.7                 | 2.4.4                 |
| `@radix-ui/react-dialog`            | 1.1.23                | 1.3.4                 |
| `@radix-ui/react-dropdown-menu`     | 2.1.24                | 2.2.4                 |
| `@radix-ui/react-hover-card`        | 1.1.23                | 1.2.4                 |
| `@radix-ui/react-label`             | 2.1.15                | 2.1.20                |
| `@radix-ui/react-menubar`           | 1.1.24                | 1.2.4                 |
| `@radix-ui/react-navigation-menu`   | 1.2.22                | 1.4.4                 |
| `@radix-ui/react-popover`           | 1.1.23                | 1.3.4                 |
| `@radix-ui/react-progress`          | 1.1.16                | 1.2.4                 |
| `@radix-ui/react-radio-group`       | 1.4.7                 | 1.5.4                 |
| `@radix-ui/react-scroll-area`       | 1.2.18                | 1.4.3                 |
| `@radix-ui/react-select`            | 2.3.7                 | 2.4.4                 |
| `@radix-ui/react-separator`         | 1.1.15                | 1.2.3                 |
| `@radix-ui/react-slider`            | 1.4.7                 | 1.6.4                 |
| `@radix-ui/react-slot`              | 1.3.3                 | 1.5.3                 |
| `@radix-ui/react-switch`            | 1.3.7                 | 1.4.4                 |
| `@radix-ui/react-tabs`              | 1.1.21                | 1.2.4                 |
| `@radix-ui/react-toggle`            | 1.1.18                | 1.2.4                 |
| `@radix-ui/react-toggle-group`      | 1.1.19                | 1.2.4                 |
| `@radix-ui/react-tooltip`           | 1.2.16                | 1.4.4                 |
| `@supabase/supabase-js`             | 2.112.4               | 2.120.0               |
| `@tailwindcss/vite`                 | 4.3.3                 | 4.3.5                 |
| `@tanstack/react-query`             | 5.102.8               | 5.108.7               |
| `@tanstack/react-router`            | 1.170.41              | 1.171.0               |
| `@tanstack/react-start`             | 1.168.60              | 1.170.1               |
| `@tanstack/router-plugin`           | 1.168.42              | 1.170.1               |
| `gsap`                              | 3.15.0                | 3.15.1                |
| `lucide-react`                      | 0.575.0               | 1.89.0                |
| `react`                             | 19.2.8                | 19.3.1                |
| `react-day-picker`                  | 9.14.0                | 10.0.2                |
| `react-dom`                         | 19.2.8                | 19.3.1                |
| `react-hook-form`                   | 7.87.0                | 7.93.0                |
| `react-resizable-panels`            | 4.12.3                | 4.27.2                |
| `recharts`                          | 2.15.4                | 3.11.3                |
| `tailwind-merge`                    | 3.6.0                 | 3.7.3                 |
| `tailwindcss`                       | 4.3.3                 | 4.3.5                 |
| `tesseract.js`                      | 6.0.1                 | 7.0.0                 |
| `xlsx`                              | 0.18.5                | 0.20.3                |
| `zod`                               | 3.25.76               | 4.6.7                 |
| `@electric-sql/pglite`              | 0.5.8                 | 0.6.2                 |
| `@eslint/js`                        | 9.39.5                | 10.0.1                |
| `@lovable.dev/vite-tanstack-config` | 2.27.1                | 2.29.0                |
| `@playwright/test`                  | 1.62.1                | 1.65.2                |
| `@types/node`                       | 22.20.1               | 22.20.7               |
| `@types/react`                      | 19.2.18               | 19.3.3                |
| `@types/react-dom`                  | 19.2.5                | 19.3.0                |
| `@vitejs/plugin-react`              | 5.2.0                 | 6.3.1                 |
| `@vitest/coverage-v8`               | 3.2.7                 | 5.1.2                 |
| `eslint`                            | 9.39.5                | 10.16.0               |
| `eslint-config-prettier`            | 10.1.8                | 10.2.0                |
| `eslint-plugin-prettier`            | 5.5.6                 | 5.5.7                 |
| `eslint-plugin-react-hooks`         | 5.2.0                 | 7.1.1                 |
| `eslint-plugin-react-refresh`       | 0.4.26                | 0.5.8                 |
| `globals`                           | 15.15.0               | 17.15.0               |
| `postgres`                          | 3.4.9                 | 4.2.0                 |
| `prettier`                          | 3.9.6                 | 3.10.2                |
| `typescript`                        | 5.9.3                 | 6.0.3                 |
| `typescript-eslint`                 | 8.68.0                | 8.75.0                |
| `vite`                              | 8.1.5                 | 8.4.2                 |
| `vitest`                            | 3.2.7                 | 5.1.2                 |

## مراجع الترحيل

- [TanStack Server Functions](https://tanstack.com/start/latest/docs/framework/react/guide/server-functions)
- [Vitest 5](https://vitest.dev/guide/migration/)
- [Vitest 4](https://v4.vitest.dev/guide/migration)
- [Recharts 3](https://github.com/recharts/recharts/wiki/3.0-migration-guide)
- [DayPicker 10](https://daypicker.dev/upgrading)
- [SheetJS الرسمي](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/)
- [دعم TypeScript في typescript-eslint](https://typescript-eslint.io/users/dependency-versions/)

## التشغيل بعد الدمج

1. نجاح اختبارات GitHub كاملة، بما فيها المتصفح للكمبيوتر والموبايل.
2. دمج دون إعادة كتابة التاريخ.
3. مزامنة commit مع الاستضافة ونشر النسخة المطابقة.
4. مراجعة الدخول والموظفين والتقويم ولوحة المتابعة والتقارير وتصدير Excel والرواتب.
5. عند ظهور تراجع، إعادة إصدار سابق باعتماد revert واضح ثم إعادة النشر، دون تغيير بيانات قاعدة الإنتاج.

ترتيب استكمال النظام موثق في [مراجعة التطوير](SYSTEM_REVIEW_2026-12.md).
