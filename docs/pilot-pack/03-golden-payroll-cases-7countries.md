# حزمة حالات الاختبار الذهبية لمحرك الرواتب ونهاية الخدمة — 7 دول (`GTC-01` إلى `GTC-10`)

| البند | التفاصيل |
| :--- | :--- |
| **معرّف الوثيقة** | `PILOT-QA-03` — Sprint 4 Authoritative Golden Payroll Test Suite |
| **مالكة المنتج (PM-03)** | نورة القحطاني — Product Manager: Payroll, Finance & Compliance |
| **الدول المغطاة (7 دول)** | `SA` (SAR • 2) • `EG` (EGP • 2) • `AE` (AED • 2) • `KW` (KWD • 3) • `QA` (QAR • 2) • `BH` (BHD • 3) • `OM` (OMR • 3) |
| **الملفات المرجعية في الكود** | `src/lib/utils/payroll-calculator.ts` • `src/lib/utils/eosb-calculator.ts` • `src/lib/business/payroll-period.ts` • `src/lib/domains/country-packs/{index,saudi-arabia,egypt,united-arab-emirates,kuwait,qatar,bahrain,oman,numeric-guards}.ts` |
| **سياسة التقريب** | تقريب `HALF_UP` (بعيداً عن الصفر عند `.5`) عبر `roundHalfUp(amount, precision)`؛ 2 خانة عشرية لـ `SAR, EGP, AED, QAR` و **3 خانات عشرية** لـ `KWD, BHD, OMR` |
| **الهدف الهندسي** | مرجع رقمي حتمي قابل للتحويل المباشر إلى اختبارات **Vitest** آلية (`golden-payroll-7countries.test.ts`) كشرط بوابة دمج وإطلاق (Zero-Tolerance CI Gate) |

---

## ملخص فهرس الحالات الذهبية العشر (Executive Index)

| المعرّف | الدولة | العملة / الدقة | السيناريو المُختبر | الدالة المستهدفة في الكود | صافي المخرج الذهبي الرئيسي |
| :--- | :---: | :---: | :--- | :--- | :--- |
| **`GTC-01`** | 🇸🇦 SA | SAR (2) | سعودي مسار `legacy` (`9.75%`/`11.75%`) شهر كامل + إضافي م107 | `calculateEmployeePayroll` | صافي **`15,637.54`** (إضافي `1,100.04`، GOSI `1,462.50`) |
| **`GTC-02`** | 🇸🇦 SA | SAR (2) | سعودي مسار `new_1445` (يوليو 2026 — `10.75%`/`12.75%`) فوق سقف `45,000` | `calculateEmployeePayroll` | صافي **`47,162.50`** (GOSI موظف `4,837.50` / منشأة `5,737.50`) |
| **`GTC-03`** | 🇸🇦 SA | SAR (2) | مقيم (`0%`/`2%` أخطار) — تعيين منتصف الشهر (Proration) | `employeePeriodSalary` + `calculateEmployeePayroll` | صافي **`6,000.00`** (15/30 يوماً؛ أخطار منشأة `225.00` اسمي) |
| **`GTC-04`** | 🇸🇦 SA | SAR (2) | حاجز المادة 93 (`>50%` استقطاعات: غياب + سلفة + جزاء + GOSI) | `calculateEmployeePayroll` + بوابة م93 | استقطاعات **`6,141.64`** (`61.42%`) ← **`BLOCK`** إلزامي |
| **`GTC-05`** | 🇸🇦 SA | SAR (2) | نهاية خدمة م84/85: استقالة 6 سنوات (`2/3`) مقابل إنهاء (`100%`) | `calculateEOSB` + `calculateEOSByCountry` | استقالة **`28,000.00`** مقابل إنهاء **`42,000.00`** |
| **`GTC-06`** | 🇪🇬 EG | EGP (2) | مصري: تأمينات NOSI + صندوق شهداء + ضريبة كسب العمل التصاعدية | `calculateEgyptSocialInsurance` + `calculateEgyptPayrollTax` | كود حالي (`EG-2024-V1`): **`16,065.38`** / مستهدف 2026: **`15,709.55`** |
| **`GTC-07`** | 🇦🇪 AE | AED (2) | إماراتي GPSSA (`11%`/`15%` بسقف `70,000`) + وافد EOSB (سقف 24 شهراً) | `calculateUaeSocialInsurance` + `calculateEOSByCountry` | إماراتي فوق السقف: **`77,300.00`** / EOSB مسقوف: **`360,000.00`** |
| **`GTC-08`** | 🇰🇼 KW | KWD (3) | كويتي PIFSS (`10.5%`/`11.5%` بدقة 3 خانات) + شرائح استقالة EOSB | `calculateKuwaitSocialInsurance` + `calculateEOSByCountry` | صافي **`1,656.197`** (فوق السقف `3,211.250`) + 4 شرائح + سقف `21,600.000` |
| **`GTC-09`** | 🇶🇦 QA / 🇧🇭 BH | QAR (2) / BHD (3) | قطر GRSIA (`7%`/`14%`) + البحرين SIO (مواطن/وافد بدقة 3 خانات) | `calculateQatarSocialInsurance` + `calculateBahrainSocialInsurance` | قطر صافي **`23,250.00`** / البحرين مواطن **`1,610.230`** ووافد **`1,238.044`** |
| **`GTC-10`** | 🇴🇲 OM + Guard | OMR (3) | عُمان SPF (`8%`/`14%` ووافد `1%` بدقة 3 خانات) + حزمة أمان `0/NaN/Infinity` | `calculateOmanSocialInsurance` + `numeric-guards` + `generateCountryWpsPackage` | عُمان مواطن **`1,725.460`** ووافد **`1,455.550`** + صفر تسريب `NaN` |

---

## `GTC-01` — السعودية: موظف سعودي (مسار GOSI القديم `legacy`) شهر كامل + عمل إضافي (المادة 107)

- **الهدف:** التحقق من معادلة العمل الإضافي وفق المادة 107 (`أجر الساعة الفعلي + 50% من أجر الساعة الأساسي`) وحساب GOSI المسار القديم (`9%` معاشات + `0.75%` ساند موظف = `9.75%`؛ و`11.75%` منشأة).
- **الدالة المستهدفة:** `calculateEmployeePayroll` (`src/lib/utils/payroll-calculator.ts`)

### المدخلات الحتمية (Inputs)
```ts
{
  basicSalary: 12000,
  housingAllowance: 3000,
  transportAllowance: 1000,
  otherAllowances: 0,
  calculationBasis: "fixed_30_days",
  daysInMonth: 30,
  overtimeHours: 12,
  isSaudiNational: true,
  gosiScheme: "legacy",
  payrollDate: "2026-06-30",
}
```

### الحساب التفصيلي والمخرجات الذهبية (Expected Outputs — `SAR`, 2 Decimals)
| الحقل | المعادلة المرجعية | القيمة الذهبية (`SAR`) |
| :--- | :--- | :---: |
| `grossSalary` | `12000 + 3000 + 1000` | **`16000.00`** |
| `dailyRate` | `16000 / 30` (مقرب لخانتين) | **`533.33`** |
| `hourlyRate` | `16000 / 240` (مقرب لخانتين) | **`66.67`** |
| `overtimeAmount` | `(66.67 + (12000 / 240) * 0.5) * 12 = (66.67 + 25.00) * 12` | **`1100.04`** |
| `gosiEmployee` | `15000 * (0.09 + 0.0075)` | **`1462.50`** |
| `gosiEmployer` | `15000 * (0.09 + 0.0075 + 0.02)` | **`1762.50`** |
| `totalEarnings` | `16000.00 + 1100.04` | **`17100.04`** |
| `totalDeductions` | `1462.50` (`8.55%` من الاستحقاقات ≤ `50%`) | **`1462.50`** |
| `netSalary` | `17100.04 - 1462.50` | **`15637.54`** |

---

## `GTC-02` — السعودية: موظف سعودي (مسار `new_1445` يوليو 2026) فوق سقف `45,000 ر.س`

- **الهدف:** التحقق من تدرّج نسبة المعاشات في 1 يوليو 2026 (`9.5% → 10.0%` لتصبح حصة الموظف `10.75%` والمنشأة `12.75%`) مع فرض سقف وعاء التأمينات عند **`45,000.00 ر.س`** على مجموع (الأساسي + السكن).
- **الدالة المستهدفة:** `calculateEmployeePayroll` (`src/lib/utils/payroll-calculator.ts`)

### المدخلات الحتمية (Inputs)
```ts
// الحالة الرئيسية: يوليو 2026 (بعد التدرج السنوي في 2026-07-01)
{
  basicSalary: 40000,
  housingAllowance: 10000,
  transportAllowance: 2000,
  otherAllowances: 0,
  calculationBasis: "fixed_30_days",
  daysInMonth: 31,
  isSaudiNational: true,
  gosiScheme: "new_1445",
  payrollDate: "2026-07-31",
}
```

### المخرجات الذهبية + فحص حافة التدرّج (Expected Outputs — `SAR`, 2 Decimals)
| الحقل | الحالة الرئيسية (`2026-07-31` • معاشات `10.0%`) | حالة المقارنة الحدية (`2026-06-30` • معاشات `9.5%`) | حالة السقف النهائي (`2028-07-31` • معاشات `11.0%`) |
| :--- | :---: | :---: | :---: |
| `basicPlusHousing` (خام) | `50000.00` | `50000.00` | `50000.00` |
| وعاء GOSI المسقوف | **`45000.00`** | **`45000.00`** | **`45000.00`** |
| `grossSalary` / `totalEarnings` | **`52000.00`** | **`52000.00`** | **`52000.00`** |
| `gosiEmployee` | **`4837.50`** (`10.75%`) | **`4612.50`** (`10.25%`) | **`5287.50`** (`11.75%`) |
| `gosiEmployer` | **`5737.50`** (`12.75%`) | **`5512.50`** (`12.25%`) | **`6187.50`** (`13.75%`) |
| `totalDeductions` | **`4837.50`** | **`4612.50`** | **`5287.50`** |
| `netSalary` | **`47162.50`** | **`47387.50`** | **`46712.50`** |

---

## `GTC-03` — السعودية: موظف مقيم (`0%`/`2%`) — تعيين منتصف الشهر (Mid-Month Hire Proration)

- **الهدف:** التحقق من الاحتساب التناسبي عند التعيين في منتصف الشهر (`2026-06-16` في شهر 30 يوماً = 15 يوم استحقاق) عبر `employeePeriodSalary`، وإعفاء المقيم من حصة الموظف في GOSI (`0%`) مع احتساب `2%` أخطار مهنية على صاحب العمل.
- **الدوال المستهدفة:** `payrollPeriod` + `employeePeriodSalary` (`src/lib/business/payroll-period.ts`) + `calculateEmployeePayroll` (`src/lib/utils/payroll-calculator.ts`)

### المدخلات الحتمية (Inputs)
```ts
const period = payrollPeriod({ year: 2026, month: 6, periodCalculationMode: "full_month" });
const employee = { hire_date: "2026-06-16", exit_date: null, basic_salary: 9000 };
const versions = [{
  effective_from: "2026-06-16",
  basic_salary: 9000,
  housing_allowance: 2250,
  transport_allowance: 750,
  other_allowances: 0,
}];
// basis = "fixed_30_days", precision = 2, isSaudiNational = false
```

### المخرجات الذهبية (Expected Outputs — `SAR`, 2 Decimals)
| الحقل | المعادلة المرجعية | القيمة الذهبية (`SAR`) |
| :--- | :--- | :---: |
| `eligibleDays` / `weight` | أيام `16..30` شاملة = `15` يوماً (`15 / 30`) | **`15`** / **`0.5`** |
| `earned.basic_salary` | `9000 * 0.5` | **`4500.00`** |
| `earned.housing_allowance` | `2250 * 0.5` | **`1125.00`** |
| `earned.transport_allowance` | `750 * 0.5` | **`375.00`** |
| `gross_salary` (المستحق التناسبي) | `4500 + 1125 + 375` | **`6000.00`** |
| `gosiEmployee` | مقيم (`0%`) | **`0.00`** |
| `gosiEmployer` (على الأجر الاسمي في `computePayrollRun`) | `(9000 + 2250) * 0.02 = 11250 * 0.02` (قاعدة GOSI شهر المباشرة) | **`225.00`** |
| `gosiEmployer` (استدعاء وحدة `calculateEmployeePayroll` بالمُجزّأ فقط) | `(4500 + 1125) * 0.02 = 5625 * 0.02` | **`112.50`** |
| `totalDeductions` | `0.00` | **`0.00`** |
| `netSalary` | `6000.00 - 0.00` | **`6000.00`** |

> **ملاحظة اختبار لـ QA:** في `payroll.functions.ts:173,183` تُمرّر مكونات `salary.nominal` لاحتساب اشتراك GOSI الشهري الكامل بينما تُحفظ مكونات `salary.earned` للأجر المستحق، وهو متوافق مع لائحة GOSI التي تفرض اشتراك شهر المباشرة الكامل للمشترك.

---

## `GTC-04` — السعودية: حاجز المادة 93 (`>50%` استقطاعات: غياب + سلفة + جزاء + GOSI)

- **الهدف:** التحقق من احتساب الاستقطاعات المركّبة، ورصد تجاوز سقف المادة 93 (`50%` من الأجر)، والتحقق من سلوك الحماية عند تجاوز الاستقطاعات `100%` من الأجر.
- **الدوال المستهدفة:** `calculateEmployeePayroll` (`src/lib/utils/payroll-calculator.ts`) + بوابة التحقق `SA_ART93_DEDUCTION_CAP_EXCEEDED`

### المدخلات الحتمية (Inputs)
```ts
// الحالة الرئيسية GTC-04a (تجاوز 50% — المادة 93)
{
  basicSalary: 8000,
  housingAllowance: 2000,
  transportAllowance: 0,
  otherAllowances: 0,
  calculationBasis: "fixed_30_days",
  daysInMonth: 30,
  absenceDays: 8,
  loanInstallment: 2000,
  penaltiesAmount: 500,
  isSaudiNational: true,
  gosiScheme: "legacy",
  payrollDate: "2026-06-30",
}
```

### المخرجات الذهبية (Expected Outputs — `SAR`, 2 Decimals)
| الحقل | المعادلة المرجعية | القيمة الذهبية (`SAR`) |
| :--- | :--- | :---: |
| `grossSalary` / `totalEarnings` | `8000 + 2000` | **`10000.00`** |
| `dailyRate` | `10000 / 30` | **`333.33`** |
| `absenceDeduction` | `333.33 * 8` | **`2666.64`** |
| `gosiEmployee` | `10000 * 0.0975` | **`975.00`** |
| `gosiEmployer` | `10000 * 0.1175` | **`1175.00`** |
| `loanDeduction` | `2000.00` (تنبيه م91: `20% > 10%`) | **`2000.00`** |
| `penaltiesDeduction` | `500.00` | **`500.00`** |
| `totalDeductions` | `2666.64 + 975.00 + 2000.00 + 500.00` | **`6141.64`** |
| نسبة الاستقطاع (`totalDeductions / totalEarnings`) | `6141.64 / 10000.00` | **`61.42%`** (`> 50.00%`) |
| فائض الاستقطاع فوق سقف المادة 93 (`5000.00`) | `6141.64 - 5000.00` | **`1141.64`** |
| `netSalary` الخام (من `calculateEmployeePayroll`) | `10000.00 - 6141.64` | **`3858.36`** |
| **حكم بوابة الامتثال (Launch Gate Assertion)** | `SA_ART93_DEDUCTION_CAP_EXCEEDED` + `SA_ART91_LOAN_GT_10PCT` | **`BLOCK`** (منع اعتماد المسير وتصدير WPS حتى تأجيل `1141.64` من السلفة أو إرفاق موافقة خطية/حكم قضائي) |

- **حالة حدية مرافقة (`GTC-04b` — تجاوز `100%`):** عند `absenceDays: 25` (`8333.25 + 975.00 + 2000.00 = 11308.25 > 10000.00`):
  - `calculateEmployeePayroll` يُرجع `totalDeductions: 11308.25` و **`netSalary: 0.00`** (منع القيم السالبة عبر `Math.max(0, ...)`).
  - `computePayrollRun` يرفض المسير برسالة خطأ صريحة: `"الاستقطاعات تتجاوز المستحقات أو توجد قيم غير صالحة؛ راجع الموظف قبل الاحتساب"`.

---

## `GTC-05` — السعودية: مكافأة نهاية الخدمة (EOSB) — استقالة 6 سنوات (`2/3` م85) مقابل إنهاء من المنشأة (`100%` م84)

- **الهدف:** التحقق من معادلة المادة 84 (نصف شهر لأول 5 سنوات + شهر لكل سنة تالية) وسلم الاستقالة وفق المادة 85، ورصد فرق الدقة بين محرك `eosb-calculator.ts` ومحرك `country-packs/index.ts`.
- **الدوال المستهدفة:** `calculateEOSB` (`src/lib/utils/eosb-calculator.ts`) و `calculateEOSByCountry("SA", ...)` (`src/lib/domains/country-packs/index.ts`)

### المدخلات الحتمية (Inputs)
```ts
// الأساس المشترك: أجر أخير 12,000 ر.س، تاريخ تعيين 2020-08-01، تاريخ خروج 2026-08-01، إجازات غير مدفوعة = 0
{ totalMonthlyWage: 12000, startDate: "2020-08-01", endDate: "2026-08-01", unpaidLeaveDays: 0 }
```

### المخرجات الذهبية ومصفوفة الحدود (Expected Outputs — `SAR`, 2 Decimals)
| الحالة الفرعية | نوع الإنهاء | مدة الخدمة | `baseEOSB` (م84) | معامل م85 | `finalEOSBAmount` (`eosb-calculator.ts`) | `finalEOSAmount` (`country-packs/index.ts`) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **`GTC-05a`** | `resignation` | `6.00` سنوات | **`42000.00`** | `2/3` (`66.7%`) | **`28000.00`** | `28001.40` *(انظر الملاحظة)* |
| **`GTC-05b`** | `termination_by_employer` | `6.00` سنوات | **`42000.00`** | `100%` (`1.0`) | **`42000.00`** | **`42000.00`** |
| **`GTC-05c`** | `resignation` (`<2` سنة) | `1.50` سنة (`2025-02-01`→`2026-08-01`) | **`9000.00`** | `0%` (`0`) | **`0.00`** | **`0.00`** |
| **`GTC-05d`** | `resignation` (`2–5` سنوات) | `3.00` سنوات (`2023-08-01`→`2026-08-01`) | **`18000.00`** | `1/3` (`33.3%`) | **`6000.00`** | `5999.40` *(انظر الملاحظة)* |
| **`GTC-05e`** | `resignation` (`>=10` سنوات) | `10.00` سنوات (`2016-08-01`→`2026-08-01`) | **`90000.00`** | `100%` (`1.0`) | **`90000.00`** | **`90000.00`** |

> **تنبيه دقة هندسي لـ QA (Precision Alignment Bug):**
> يستخدم `eosb-calculator.ts` الكسور الدقيقة `1/3` و `2/3` (فيعطي `6000.00` و `28000.00` بدقة تامة)، بينما يستخدم `country-packs/index.ts:721-722` القيم المقربة `0.3333` و `0.6667` مما ينتج فرقاً قدره `-0.60 ر.س` و `+1.40 ر.س`، كما يختلف شرط الحد عند 5 سنوات بالضبط (`<= 5` في `eosb-calculator.ts` مقابل `< 5` في `country-packs/index.ts`). يجب توحيد `country-packs/index.ts` على الكسور الدقيقة `1/3` و `2/3` والشرط القانوني `<= 5` قبل الإطلاق.

---

## `GTC-06` — مصر: موظف مصري (تأمينات NOSI + صندوق الشهداء + ضريبة كسب العمل التصاعدية ق7/2024)

- **الهدف:** التحقق من احتساب تأمينات الهيئة القومية للتأمين الاجتماعي (`11%` موظف + `0.05%` صندوق شهداء؛ `18.75%` منشأة + `1%` صندوق طوارئ) وخصم حصة الموظف التأمينية والإعفاء الشخصي السنوي (`20,000 ج.م`) قبل تطبيق الشرائح التصاعدية السبع.
- **الدوال المستهدفة:** `calculateEgyptSocialInsurance` + `calculateEgyptPayrollTax` (`src/lib/domains/country-packs/egypt.ts`) + `createImmutablePayrollStatutorySnapshot`

### المدخلات الحتمية (Inputs)
```ts
{ countryCode: "EG", grossWage: 20000, isNational: true }
```

### المخرجات الذهبية (Expected Outputs — `EGP`, 2 Decimals)
| الحقل | الكود الإنتاجي الحالي (`EG-2024-V1` • سقف `12,600`) | المستهدف التشريعي 2026 (`EG-2026-V1` • سقف `16,700`) |
| :--- | :---: | :---: |
| `insurableWage` | **`12600.00`** | **`16700.00`** |
| `employeeContribution` (`11%`) | **`1386.00`** | **`1837.00`** |
| `martyrsFund` (`0.05%`) | **`6.30`** | **`8.35`** |
| `totalEmployeeDeduction` (تأمينات + شهداء) | **`1392.30`** | **`1845.35`** |
| `employerContribution` (`18.75%`) | **`2362.50`** | **`3131.25`** |
| `emergencyFund` (`1%`) | **`126.00`** | **`167.00`** |
| `totalEmployerCost` | **`2488.50`** | **`3298.25`** |
| الدخل السنوي بعد التأمينات `(gross - empSI) * 12` | `223368.00` | `217956.00` |
| `personalExemption` | **`20000.00`** | **`20000.00`** |
| `taxableNetAnnual` | **`203368.00`** | **`197956.00`** |
| تفصيل شرائح الضريبة السنوية | `0 + 1500 + 2250 + 26000 + 757.80` (ش5: `3368×22.5%`) | `0 + 1500 + 2250 + 25591.20` (ش4: `127956×20%`) |
| `annualTax` | **`30507.80`** | **`29341.20`** |
| `monthlyTax` (`annualTax / 12` • HALF_UP) | **`2542.32`** | **`2445.10`** |
| `effectiveRate` | **`13.66%`** | **`13.46%`** |
| **`netPay`** (`20000 - totalSI_Emp - monthlyTax`) | **`16065.38`** | **`15709.55`** |

---

## `GTC-07` — الإمارات: مواطن إماراتي (`GPSSA 11%/15%`) ووافد `EOSB` مع سقف 24 شهراً (م51)

- **الهدف:** التحقق من اشتراكات GPSSA وفق المرسوم بقانون اتحادي 57/2023 (`11%` موظف / `15%` منشأة، حد أدنى `1,000` وسقف `70,000 د.إ`)، وإعفاء الوافد (`0%`)، ومعادلة مكافأة نهاية الخدمة للوافد (`21` يوماً لأول 5 سنوات و`30` يوماً لما بعدها) مع اختبار سقف أجر **سنتين (`24 × lastWageBasis`)**.
- **الدوال المستهدفة:** `calculateUaeSocialInsurance` (`united-arab-emirates.ts`) + `calculateEOSByCountry("AE", ...)` (`country-packs/index.ts`)

### الجزء أ — التأمينات الشهرية (`AED`, 2 Decimals)
| الحالة الفرعية | الجنسية | `wage` | `insurableWage` | `employeeContribution (11%)` | `employerContribution (15%)` | `netPay` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`GTC-07a`** (ضمن السقف) | `isEmirati: true` | `25000.00` | **`25000.00`** | **`2750.00`** | **`3750.00`** | **`22250.00`** |
| **`GTC-07b`** (فوق سقف `70,000`) | `isEmirati: true` | `85000.00` | **`70000.00`** | **`7700.00`** | **`10500.00`** | **`77300.00`** |
| **`GTC-07c`** (وافد) | `isEmirati: false` | `25000.00` | **`0.00`** | **`0.00`** | **`0.00`** | **`25000.00`** |

### الجزء ب — مكافأة نهاية الخدمة للوافد (`calculateEOSByCountry("AE", ...)`, `AED`, 2 Decimals)
| الحالة الفرعية | التواريخ (`start` → `end`) | مدة الخدمة | `lastWageBasis` | الخام قبل السقف | سقف 24 شهراً | `finalEOSAmount` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **`GTC-07d`** (بدون سقف) | `2020-01-01` → `2026-01-01` | `6.00` سنوات | `15000.00` | `5×10500 + 1×15000 = 67500.00` | `360000.00` | **`67500.00`** |
| **`GTC-07e`** (تفعيل سقف 24 شهراً) | `1996-01-01` → `2026-01-01` | `30.00` سنة | `15000.00` | `5×10500 + 25×15000 = 427500.00` | `360000.00` | **`360000.00`** |

---

## `GTC-08` — الكويت: مواطن كويتي (`PIFSS 10.5%/11.5%` بدقة 3 خانات `KWD`) وشرائح استقالة `EOSB`

- **الهدف:** التحقق من تقريب `HALF_UP` بدقة **3 خانات عشرية (`0.001 KWD`)** لحدود `.xxx5`، وسقف `2,750.000 د.ك` (حد أدنى `230.000 د.ك`)، وجميع شرائح الاستقالة الأربع (`0 / 0.5 / 2/3 / 1.0`) وسقف 18 شهراً وفق قانون العمل الكويتي 6/2010 (المادتان 51 و53).
- **الدوال المستهدفة:** `calculateKuwaitSocialInsurance` (`kuwait.ts`) + `calculateEOSByCountry("KW", ...)` (`country-packs/index.ts`)

### الجزء أ — التأمينات الشهرية (`KWD`, 3 Decimals)
| الحالة الفرعية | المدخل (`wage`, `isKuwaiti`) | `insurableWage` | `employeeContribution (10.5%)` | `employerContribution (11.5%)` | `netPay` |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **`GTC-08a`** (اختبار HALF_UP `.xxx5`) | `1850.500`, `true` | **`1850.500`** | **`194.303`** (`194.3025→.303`) | **`212.808`** (`212.8075→.808`) | **`1656.197`** |
| **`GTC-08b`** (فوق سقف `2,750.000`) | `3500.000`, `true` | **`2750.000`** | **`288.750`** | **`316.250`** | **`3211.250`** |
| **`GTC-08c`** (وافد) | `1850.500`, `false` | **`0.000`** | **`0.000`** | **`0.000`** | **`1850.500`** |

### الجزء ب — شرائح استقالة EOSB وسقف 18 شهراً (`lastWageBasis = 1200.000 KWD`, 3 Decimals)
| الحالة الفرعية | المدة (`start` → `end`) | السبب | `baseEOS` | المعامل | `finalEOSAmount` (`KWD`) |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **`GTC-08d`** (`<3` سنوات) | `2024-01-01` → `2026-01-01` (`2` سنة) | `resignation` | **`1200.000`** | `0` | **`0.000`** |
| **`GTC-08e`** (`3–5` سنوات) | `2022-01-01` → `2026-01-01` (`4` سنوات) | `resignation` | **`2400.000`** | `0.5` | **`1200.000`** |
| **`GTC-08f`** (`5–10` سنوات) | `2019-01-01` → `2026-01-01` (`7` سنوات) | `resignation` | **`5400.000`** | `0.6667` (`2/3`) | **`3600.180`** *(الكود الحالي `0.6667`؛ الكسر الدقيق `2/3` = `3600.000`)* |
| **`GTC-08g`** (`>=10` سنوات) | `2014-01-01` → `2026-01-01` (`12` سنة) | `resignation` | **`11400.000`** | `1.0` | **`11400.000`** |
| **`GTC-08h`** (سقف `18` شهراً) | `2001-01-01` → `2026-01-01` (`25` سنة) | `termination_by_employer` | **`21600.000`** *(خام `27000` مسقوف)* | `1.0` | **`21600.000`** |

---

## `GTC-09` — قطر (`QAR`, 2 خانات) والبحرين (`BHD`, 3 خانات) — الحسابات النظامية ونهاية الخدمة

- **الهدف:** التحقق من معادلات قطر (GRSIA `7%`/`14%`، وEOSB 3 أسابيع/سنة) والبحرين (SIO للمواطن `8%`/`16%` والوافد `1%`/`3%` بدقة **3 خانات عشرية** مع اختبار تقريب `HALF_UP` وسقف `4,000.000 د.ب` وEOSB المادة 116).
- **الدوال المستهدفة:** `calculateQatarSocialInsurance` (`qatar.ts`) + `calculateBahrainSocialInsurance` (`bahrain.ts`) + `calculateEOSByCountry` (`QA`, `BH`)

### الجزء أ — قطر (`QAR`, 2 Decimals)
| الحالة الفرعية | السيناريو والمدخلات | المخرجات الذهبية (`QAR`) |
| :--- | :--- | :--- |
| **`GTC-09a`** | قطري (`wage = 25000.00`, `isQatari = true`) | `insurableWage: 25000.00` • `employeeContribution (7%): 1750.00` • `employerContribution (14%): 3500.00` • **`netPay: 23250.00`** |
| **`GTC-09b`** | وافد قطر (`wage = 18000.00`, `isQatari = false`) | `insurableWage: 0.00` • `employee: 0.00` • `employer: 0.00` • **`netPay: 18000.00`** |
| **`GTC-09c`** | قطر EOSB (`2021-01-01`→`2026-01-01`, `5` سنوات, `lastWageBasis = 15000.00`, إنهاء) | `baseEOS = 5 * (15000 * 21/30)` = **`52500.00`** • `finalEOSAmount` = **`52500.00`** (واستقالة `<2` سنة = **`0.00`**) |

### الجزء ب — البحرين (`BHD`, 3 Decimals)
| الحالة الفرعية | السيناريو والمدخلات | `insurableWage` | `employeeContribution` | `employerContribution` | `netPay` / `finalEOS` |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **`GTC-09d`** | بحريني ضمن السقف (`1750.250`, `true`) | **`1750.250`** | **`140.020`** (`8%`) | **`280.040`** (`16%` حالي؛ مستهدف 2026 `19%` = `332.548`) | **`1610.230`** |
| **`GTC-09e`** | بحريني فوق سقف `4,000.000` (`5000.000`, `true`) | **`4000.000`** | **`320.000`** (`8%`) | **`640.000`** (`16%` حالي؛ مستهدف 2026 `19%` = `760.000`) | **`4680.000`** |
| **`GTC-09f`** | وافد بحرين (`1250.550`, `false` • تقريب `.xxx5`) | **`1250.550`** | **`12.506`** (`1%`: `12.5055→.506`) | **`37.517`** (`3%`: `37.5165→.517`) | **`1238.044`** |
| **`GTC-09g`** | البحرين EOSB م116 (`2021-01-01`→`2026-01-01`, `5` سنوات, `1200.000`) | — | — | `3×600 + 2×1200` | **`4200.000`** |

---

## `GTC-10` — عُمان (`OMR`, 3 خانات) + حزمة الأمان الدفاعية (`0 / NaN / Infinity / Negative / Invalid Date`)

- **الهدف:** التحقق من صندوق الحماية الاجتماعية العُماني (مرسوم 52/2023: عُماني `8%`/`14%` بسقف `3,000.000 ر.ع`، ووافد `0%`/`1%` بدقة 3 خانات، وEOSB شهر كامل/سنة وفق المادة 61)، والتحقق الشامل من أن جميع المحركات والدوال المساعدة لا تنتج `NaN` أو `-0` أو `Infinity` أو تسرب قيماً فاسدة إلى ملف WPS.
- **الدوال المستهدفة:** `calculateOmanSocialInsurance` (`oman.ts`) + `calculateEOSByCountry("OM", ...)` + `numeric-guards.ts` + `calculateEmployeePayroll` + `generateCountryWpsPackage`

### الجزء أ — الحسابات النظامية لسلطنة عُمان (`OMR`, 3 Decimals)
| الحالة الفرعية | السيناريو والمدخلات | `insurableWage` | `employeeContribution` | `employerContribution` | `netPay` / `finalEOS` |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **`GTC-10a`** | عُماني ضمن السقف (`1875.500`, `true`) | **`1875.500`** | **`150.040`** (`8%`) | **`262.570`** (`14%`) | **`1725.460`** |
| **`GTC-10b`** | عُماني فوق سقف `3,000.000` (`4200.000`, `true`) | **`3000.000`** | **`240.000`** (`8%`) | **`420.000`** (`14%`) | **`3960.000`** |
| **`GTC-10c`** | وافد عُمان (`1455.550`, `false` • تقريب `.xxx5`) | **`1455.550`** | **`0.000`** (`0%`) | **`14.556`** (`1%`: `14.5555→.556`) | **`1455.550`** |
| **`GTC-10d`** | عُمان EOSB م61 (`2022-01-01`→`2026-01-01`, `4` سنوات, `1200.000`) | — | — | `4 × 1200.000` | **`4800.000`** |

### الجزء ب — مصفوفة الأمان الدفاعية (`Zero / NaN / Infinity / Negative / Rollover`)
| الاختبار | الاستدعاء الدقيق (Vitest Call) | السلوك الحتمي المتوقع (Assertion) |
| :--- | :--- | :--- |
| **`GTC-10e`** (صفر لا يُرفع للحد الأدنى) | `calculateOmanSocialInsurance(0, true)` | `{ insurableWage: 0, employeeContribution: 0, employerContribution: 0, totalEmployeeDeduction: 0 }` (لا يُرفع إلى `minBasis = 100`) |
| **`GTC-10f`** (`NaN` / `Infinity` / سالب) | `calculateOmanSocialInsurance(NaN, true)` و `(-500, true)` و `(Infinity, true)` | جميعها ترجع صفراً نظيفاً `{ insurableWage: 0, employeeContribution: 0, employerContribution: 0, totalEmployeeDeduction: 0 }` دون رمي استثناء أو `NaN` |
| **`GTC-10g`** (منع `-0` وتطبيع `NaN`) | `roundHalfUp(-0, 3)` و `roundHalfUp(NaN, 3)` و `roundHalfUp(Infinity, 3)` | `Object.is(roundHalfUp(-0, 3), 0) === true` والباقي `=== 0` |
| **`GTC-10h`** (رفض تاريخ وهمي Rollover) | `parseValidDate("2026-02-31")` و `calculateEOSByCountry("OM", "2026-02-31", "2026-06-30", 1200)` | `parseValidDate` يرجع `null`؛ و `calculateEOSByCountry` يرجع `serviceYearsDecimal: 0`, `finalEOSAmount: 0` |
| **`GTC-10i`** (رفض مدخلات سالبة في الرواتب) | `calculateEmployeePayroll({ ...valid, basicSalary: -1 })` و `{ ...valid, daysInMonth: 32 }` | يرمي خطأ `"Payroll values cannot be negative"` و `"daysInMonth must be between 28 and 31"` على التوالي |
| **`GTC-10j`** (حظر `NaN` في ملف WPS) | `generateCountryWpsPackage("OM", employer, [{ ...validRec, basicSalary: NaN, netSalary: NaN }])` | `validationPassed === false`, `blockedRecordCount === 1`, وحالة السجل `"blocked"` مع رسالة `"Invalid or negative salary component value in WPS record"` |

---

## إرشادات التحويل السريع لمهندسي QA (Vitest Implementation Checklist)

1. **ملف الاختبار المقترح:** `src/lib/domains/country-packs/golden-payroll-7countries.test.ts`.
2. **مطابقة الدقة الحرفية:** استخدام `expect(result).toBe(expected)` بدلاً من `toBeCloseTo` على كافة المخرجات المقرّبة للتأكد من مطابقة `HALF_UP` بدقة الهللة والفلس (2 و3 خانات).
3. **التحقق من فروقات الإطلاق الثلاثة الموثقة:**
   - توحيد معاملات الاستقالة في `country-packs/index.ts` (`1/3`, `2/3` بدلاً من `0.3333`, `0.6667` في `GTC-05` و`GTC-08f`).
   - تفعيل بوابة المادة 93 (`50%` `BLOCK` في `GTC-04`).
   - تفعيل حزمة `EG-2026-V1` (سقف `16,700 ج.م` في `GTC-06`) وتدرّج البحرين 2026 (`19%` منشأة في `GTC-09d/e`).
