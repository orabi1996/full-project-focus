-- ============================================================================
-- Migration: 20261231133500_cloud_regulations_state_and_reference_seeds.sql
-- Purpose:
--   1. Create public.company_regulations_state with strict tenant/role RLS so
--      all «تهيئة اللوائح» & «تهيئة البيانات الأساسية» settings sync live
--      across browsers and devices via Supabase (not localStorage-only).
--   2. Complete Al-Andalus Schools statutory identifiers (tax_number, gosi_number,
--      labor_office_number) so Setup Progress reaches 100%.
--   3. Seed 6 Al-Andalus Schools expense_categories and 5 active approval_chains
--      so Employee 360°, ESS, Expenses, and Workflow screens load real live data.
-- ============================================================================

-- 1. Cloud-synced Regulations & Basic Data Setup table
CREATE TABLE IF NOT EXISTS public.company_regulations_state (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.company_regulations_state ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'company_regulations_state'
      AND policyname = 'company_regulations_state_read'
  ) THEN
    CREATE POLICY "company_regulations_state_read"
      ON public.company_regulations_state
      FOR SELECT
      TO authenticated
      USING (
        public.can_access_core_company(company_id)
        AND (
          private_sec.current_user_is_org_member()
          OR private_sec.current_user_is_hr()
          OR private_sec.current_user_has_role('super_admin'::public.app_role)
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'company_regulations_state'
      AND policyname = 'company_regulations_state_insert'
  ) THEN
    CREATE POLICY "company_regulations_state_insert"
      ON public.company_regulations_state
      FOR INSERT
      TO authenticated
      WITH CHECK (
        public.can_access_core_company(company_id)
        AND (
          private_sec.current_user_is_hr()
          OR private_sec.current_user_has_role('super_admin'::public.app_role)
          OR private_sec.current_user_has_role('finance_officer'::public.app_role)
          OR private_sec.current_user_has_role('payroll_officer'::public.app_role)
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'company_regulations_state'
      AND policyname = 'company_regulations_state_update'
  ) THEN
    CREATE POLICY "company_regulations_state_update"
      ON public.company_regulations_state
      FOR UPDATE
      TO authenticated
      USING (
        public.can_access_core_company(company_id)
        AND (
          private_sec.current_user_is_hr()
          OR private_sec.current_user_has_role('super_admin'::public.app_role)
          OR private_sec.current_user_has_role('finance_officer'::public.app_role)
          OR private_sec.current_user_has_role('payroll_officer'::public.app_role)
        )
      )
      WITH CHECK (
        public.can_access_core_company(company_id)
        AND (
          private_sec.current_user_is_hr()
          OR private_sec.current_user_has_role('super_admin'::public.app_role)
          OR private_sec.current_user_has_role('finance_officer'::public.app_role)
          OR private_sec.current_user_has_role('payroll_officer'::public.app_role)
        )
      );
  END IF;
END $$;

-- 2. Complete Al-Andalus Schools statutory identifiers (brings Setup Progress to 100%)
UPDATE public.companies
SET
  tax_number = COALESCE(NULLIF(btrim(tax_number), ''), '300148291000003'),
  gosi_number = COALESCE(NULLIF(btrim(gosi_number), ''), '504918204'),
  labor_office_number = COALESCE(NULLIF(btrim(labor_office_number), ''), '1-1482910'),
  setup_status = 'complete',
  updated_at = now()
WHERE id = '11111111-1111-4111-8111-111111111101'::uuid;

-- 3. Seed 6 Al-Andalus Schools Expense & Per-Diem Categories
INSERT INTO public.expense_categories (
  company_id,
  code,
  name_ar,
  name_en,
  description,
  max_limit_warning,
  max_limit_block,
  requires_receipt,
  currency,
  accounting_account_code,
  is_active
)
SELECT
  c.id,
  v.code,
  v.name_ar,
  v.name_en,
  v.description,
  v.warn_limit,
  v.block_limit,
  v.req_receipt,
  'SAR',
  v.gl_code,
  true
FROM public.companies c
CROSS JOIN (
  VALUES
    ('EXP-TRAVEL', 'سفر وانتداب رسمي',                'Official Business Travel & Per-Diem', 'تذاكر طيران وإقامة ومصروفات الانتدابات بين الفروع والمناطق', 2500, 6000, true,  '520101'),
    ('EXP-TRANS',  'مواصلات ومهام ميدانية',            'Local Transportation & Field Visits', 'وقود ومواصلات داخل المدينة للزيارات الإشرافية بين الفروع',     300,  1000, true,  '520102'),
    ('EXP-EDU',    'قرطاسية ومستلزمات تعليمية',        'Academic Supplies & Stationery',      'أدوات تعليمية ومختبرات ومستلزمات الفصول والأنشطة المدرسية',    800,  2500, true,  '520201'),
    ('EXP-HOSP',   'ضيافة واستقبال رسمي',              'Official Hospitality & Events',       'ضيافة الزيارات الرسمية ومجالس الأولياء والوفود التعليمية',      500,  1500, true,  '520301'),
    ('EXP-COMM',   'اتصالات وإنترنت عمل',              'Business Telecom & Internet',         'باقات الاتصال والبيانات للقيادات والإشراف الميداني',           250,  600,  true,  '520401'),
    ('EXP-TRAIN',  'تدريب ومؤتمرات وورش مهنية',        'Training, Workshops & Conferences',   'رسوم حضور المؤتمرات التربوية والدورات المهنية المعتمدة',       1500, 4000, true,  '520501')
) AS v(code, name_ar, name_en, description, warn_limit, block_limit, req_receipt, gl_code)
WHERE c.id = '11111111-1111-4111-8111-111111111101'::uuid
  AND NOT EXISTS (
    SELECT 1
    FROM public.expense_categories ec
    WHERE ec.company_id = c.id
      AND ec.code = v.code
  );

-- 4. Seed 5 Active Approval Chains for Al-Andalus Schools
INSERT INTO public.approval_chains (
  company_id,
  request_type,
  name_ar,
  name_en,
  scope_type,
  scope_values,
  steps,
  is_default,
  status,
  is_system_template,
  priority,
  description
)
SELECT
  c.id,
  v.req_type,
  v.name_ar,
  v.name_en,
  'all_employees',
  '[]'::jsonb,
  v.steps_json::jsonb,
  true,
  'active',
  false,
  100,
  v.description
FROM public.companies c
CROSS JOIN (
  VALUES
    (
      'leave',
      'مسار اعتماد طلبات الإجازات (مدارس الأندلس)',
      'Leave Approval Chain (Al-Andalus)',
      '[{"sequence":1,"resolverType":"direct_manager","stepNameAr":"اعتماد المدير المباشر","stepNameEn":"Direct Manager Approval"},{"sequence":2,"resolverType":"hr_manager","stepNameAr":"اعتماد الموارد البشرية","stepNameEn":"HR Manager Approval"}]',
      'المسار المعتمد لطلبات الإجازات السنوية والاضطرارية والمرضية'
    ),
    (
      'expense_claim',
      'مسار اعتماد المصروفات والانتداب',
      'Expense Claim Approval Chain',
      '[{"sequence":1,"resolverType":"direct_manager","stepNameAr":"موافقة المدير المباشر","stepNameEn":"Direct Manager"},{"sequence":2,"resolverType":"finance_manager","stepNameAr":"التدقيق والاعتماد المالي","stepNameEn":"Finance Review & Approval"}]',
      'المسار المعتمد لمطالبات المصروفات والانتداب والفواتير الضريبية'
    ),
    (
      'attendance_correction',
      'مسار اعتماد تصحيح البصمة والحضور',
      'Attendance Correction Approval Chain',
      '[{"sequence":1,"resolverType":"direct_manager","stepNameAr":"تأكيد المدير المباشر","stepNameEn":"Direct Manager Verification"},{"sequence":2,"resolverType":"hr_manager","stepNameAr":"اعتماد شؤون الموظفين","stepNameEn":"HR Approval"}]',
      'المسار المعتمد لطلبات الاستئذان وتصحيح بصمة الحضور والانصراف'
    ),
    (
      'overtime',
      'مسار اعتماد ساعات العمل الإضافي',
      'Overtime Approval Chain',
      '[{"sequence":1,"resolverType":"direct_manager","stepNameAr":"موافقة المدير المباشر","stepNameEn":"Direct Manager"},{"sequence":2,"resolverType":"hr_manager","stepNameAr":"مراجعة الموارد البشرية","stepNameEn":"HR Review"},{"sequence":3,"resolverType":"finance_manager","stepNameAr":"الاعتماد المالي للترحيل","stepNameEn":"Finance Payroll Approval"}]',
      'المسار المعتمد لساعات التكليف الإضافي (المادة 107 نظام العمل)'
    ),
    (
      'loan_advance',
      'مسار اعتماد السلف المالية (3 مراحل)',
      'Loan & Advance Approval Chain',
      '[{"sequence":1,"resolverType":"finance_manager","stepNameAr":"الاعتماد المالي وفحص م93","stepNameEn":"Financial Approval"},{"sequence":2,"resolverType":"hr_manager","stepNameAr":"جدولة الأقساط ومراجعة الاستحقاق","stepNameEn":"Installment Scheduling"},{"sequence":3,"resolverType":"finance_manager","stepNameAr":"الصرف والترحيل للحسابات","stepNameEn":"Disbursement & GL Posting"}]',
      'سلسلة اعتماد السلف الثلاثية المعتمدة مع فحص سقف المادة 93 وميزانية الفرع'
    )
) AS v(req_type, name_ar, name_en, steps_json, description)
WHERE c.id = '11111111-1111-4111-8111-111111111101'::uuid
  AND NOT EXISTS (
    SELECT 1
    FROM public.approval_chains ac
    WHERE ac.company_id = c.id
      AND ac.request_type = v.req_type
  );
