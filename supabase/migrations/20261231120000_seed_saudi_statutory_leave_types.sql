-- ============================================================================
-- Migration: 20261231120000_seed_saudi_statutory_leave_types.sql
-- Purpose:
--   Seed the official Saudi Labor Law statutory leave types (including 2025
--   amendments & Article 109 dual annual-leave tiers: 21 days < 5 yrs and
--   30 days >= 5 continuous yrs) into public.leave_types for Al-Andalus Schools
--   so contracts and auto-renewals select directly from the live system Leave
--   Regulation rather than manual day inputs.
-- ============================================================================

INSERT INTO public.leave_types (
  company_id,
  code,
  name_ar,
  name_en,
  color,
  is_paid,
  deduct_working_days_only,
  max_days_per_year,
  allow_half_day,
  allow_negative_balance,
  requires_attachment,
  accrual_method,
  carryover_limit_days,
  carryover_expiry_months,
  jurisdiction,
  is_system_template,
  is_active,
  status
)
SELECT
  c.id,
  v.code,
  v.name_ar,
  v.name_en,
  v.color,
  v.is_paid,
  false,
  v.max_days,
  false,
  false,
  v.req_attach,
  v.accrual_method,
  v.carryover_limit,
  v.carryover_months,
  'SA',
  false,
  true,
  'active'
FROM public.companies c
CROSS JOIN (
  VALUES
    ('SA_ANNUAL',             'إجازة سنوية — أقل من 5 سنوات خدمة (المادة 109)',      'Annual Leave (< 5 Years — Art. 109)',             '#0EA5E9', true,  21,  false, 'monthly_accrual',    30, 12),
    ('SA_ANNUAL_30',          'إجازة سنوية — 5 سنوات خدمة متصلة فأكثر (المادة 109)', 'Annual Leave (5+ Years — Art. 109)',              '#0284C7', true,  30,  false, 'monthly_accrual',    30, 12),
    ('SA_ANNUAL_EDU',         'إجازة سنوية — الكادر التعليمي والقيادي (30 يوماً)',    'Annual Leave — Academic & Leadership (30 Days)',  '#0369A1', true,  30,  false, 'monthly_accrual',    30, 12),
    ('SA_SICK',               'إجازة مرضية',                                          'Sick Leave (Art. 117 — 30/60/30)',                '#EF4444', true,  120, true,  'yearly_frontloaded', 0,  0),
    ('SA_MATERNITY',          'إجازة وضع',                                            'Maternity Leave (12 Weeks / 84 Days — Art. 151)', '#EC4899', true,  84,  true,  'yearly_frontloaded', 0,  0),
    ('SA_PATERNITY',          'إجازة أبوة (مولود جديد)',                              'Paternity Leave (3 Days — Art. 113)',             '#3B82F6', true,  3,   true,  'yearly_frontloaded', 0,  0),
    ('SA_MARRIAGE',           'إجازة زواج',                                           'Marriage Leave (5 Days — Art. 113)',              '#8B5CF6', true,  5,   true,  'yearly_frontloaded', 0,  0),
    ('SA_BEREAVEMENT',        'إجازة وفاة (أصول/فروع/زوج)',                          'Bereavement Leave (5 Days — Art. 113)',           '#475569', true,  5,   true,  'yearly_frontloaded', 0,  0),
    ('SA_SIBLING_BEREAVEMENT','إجازة وفاة أخ أو أخت',                                'Sibling Bereavement Leave (3 Days — 2025)',       '#64748B', true,  3,   true,  'yearly_frontloaded', 0,  0),
    ('SA_HAJJ',               'إجازة حج',                                             'Hajj Leave (15 Days — Art. 114)',                 '#10B981', true,  15,  true,  'yearly_frontloaded', 0,  0),
    ('SA_UNPAID',             'إجازة بدون أجر',                                       'Unpaid Leave (Art. 116)',                         '#F59E0B', false, 30,  false, 'yearly_frontloaded', 0,  0)
) AS v(code, name_ar, name_en, color, is_paid, max_days, req_attach, accrual_method, carryover_limit, carryover_months)
WHERE c.id = '11111111-1111-4111-8111-111111111101'::uuid
  AND NOT EXISTS (
    SELECT 1
    FROM public.leave_types lt
    WHERE lt.company_id = c.id
      AND lt.code = v.code
  );
