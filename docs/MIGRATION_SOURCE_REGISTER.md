# سجل مصدر الترحيلات الموحد — P0-4 Migration Source Register (MadarX HRMS)

> **التصنيف:** P0-4 Security & Release Blocker Governance  
> **الحالة:** موثّق ومعتمد كمرجع هندسي قبل الإطلاق (Sprint 2 — QA-14)  
> **النطاق:** حصر كامل لمساري الترحيلات (`supabase/migrations/` و `drizzle/migrations/`)، كشف التقاطعات ومخاطر الانحراف، وتحديد **مصدر الحقيقة الوحيد (Single Source of Truth)** وخطوات التحقق على قاعدة بيانات نظيفة وبيئة `Staging`.

---

## 1. الملخص التنفيذي (Executive Summary)

يحتوي المستودع حالياً على **مسارين مستقلين للترحيلات (Dual Migration Tracks)** بإجمالي **115 ملف SQL**:

| المسار (Directory) | عدد ملفات SQL | أداة التشغيل / التهيئة | جدول تتبع الحالة | النطاق الزمني | الدور الفعلي في المشروع |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **`supabase/migrations/`** | **90** | Supabase CLI (`supabase/config.toml` — `project_id = "rdvelndwxluuxryehlds"`) | `supabase_migrations.schema_migrations` | `20260830132500` → `20261216000000` | المخطط المؤسسي الكامل (Core Schema + 25+ وحدة أعمال + RLS + RPCs + ترحيل توحيد أمان Drizzle) |
| **`drizzle/migrations/`** | **25** (+ `meta/_journal.json` و14 snapshot) | Drizzle Kit (`drizzle.config.ts` → `LOVABLE_DB_MIGRATION_URL`) | `drizzle.__drizzle_migrations` | `0000` → `0024` | ترحيلات تصحيحية وأمنية إضافية (`ALTER`, `RPC`, `RLS`, `Storage`, `Country Payroll Policies`, `Setup Shift/Leave RPCs`, `Employee Directory Status & Payroll Hold`, `Bulk Excel Import Modules`, `Attendance & Leave Setup RPCs`, `Leave Accrual & Carryover RPCs`, `Tenant Security & PDPL Hardening`, `Core Operational Tables & RPCs`, `Leave Type CRUD & Dedup Guard`, `Has-Role Grants & Employees RLS Fix`) |
| **الإجمالي** | **115** | مساران غير متزامنين تلقائياً | جدولان منفصلان | — | يستلزم توحيد المصدر ومنع التطبيق العشوائي |

> [!WARNING]
> **خطر الانحراف (Schema & Policy Drift):** لأن `supabase/migrations/` و`drizzle/migrations/` يُسجلان في جدولين مختلفين ولا يتحقق أحدهما من الآخر، فإن تطبيق أحدهما دون الآخر — أو تشغيلهما بترتيب خاطئ — قد يؤدي إلى:
> 1. فقدان سياسات أمان حرجة (مثل `private_sec.current_user_is_org_member()` وحظر الإدراج المباشر في `audit_events` وتحصين `log_file_download_access`).
> 2. استبدال تعريفات دوال `RPC` (`CREATE OR REPLACE FUNCTION`) بإصدار أقدم (خاصة `record_self_punch`، دوال الأداء، دوال لوحة القيادة، ودوال الرواتب).
> 3. فجوة في لقطات Drizzle (`drizzle/migrations/meta/`): الترحيلان `0011` و`0012` مسجلان في `_journal.json` لكن بدون ملفي `0011_snapshot.json` و`0012_snapshot.json`.

---

## 2. الجرد الزمني لمسار `drizzle/migrations/` (25 ملف SQL)

المصدر: `drizzle.config.ts` (`schema: "./drizzle/schema.ts"`, `out: "./drizzle/migrations"`) و `drizzle/migrations/meta/_journal.json`.

| # | الملف (Chronological Filename) | Snapshot في `meta/` | النطاق الوظيفي / الأمني | التداخل مع `supabase/migrations/` |
| :-: | :--- | :---: | :--- | :--- |
| 00 | `0000_add_delegation_overtime_and_document_columns.sql` | نعم | إضافة أعمدة `employee_documents` والتفويضات والعمل الإضافي | `20260914000000`..`20260914030000` |
| 01 | `0001_add_file_objects_and_journal_status.sql` | نعم | إنشاء جدول `file_objects` وحالات القيود | `20260914040000`..`20260914070000` |
| 02 | `0002_extend_file_objects_and_dashboard_rpcs.sql` | نعم | توسيع أعمدة `file_objects` ودوال لوحة القيادة `RPCs` | `20260914040000`..`20260914090000`, `20261109010000` |
| 03 | `0003_companies_profile_columns.sql` | نعم | أعمدة ملف المنشأة في `public.companies` (`entity_type`, `unified_number`...) | `20260901153000`, `20260914100000`, `20260914110000` |
| 04 | `0004_add_record_self_punch.sql` | نعم | دالة `public.record_self_punch` لبصمة الخدمة الذاتية | `20260924000000`..`20260924030000` |
| 05 | `0005_extend_performance_cycles_columns.sql` | نعم | توسيع أعمدة `performance_cycles` (`company_id`, `code`, `rating_...`) | `20261001000000`, `20261110030000` |
| 06 | `0006_performance_module_tables_and_rpcs.sql` | نعم | جداول وحدة الأداء 360 والدوال الذرية `RPCs` | `20261001000000`, `20261110030000` |
| 07 | `0007_app_storage_bucket_policies.sql` | نعم | سياسات `storage.objects` لحاويات التطبيق | `20260914040000`..`20260914070000` |
| 08 | `0008_tighten_permissive_rls.sql` | نعم | تشديد سياسات `RLS` المفتوحة على جداول المراجع والتهيئة | `20260926030000`..`20260926060000`, `20261110000000` |
| 09 | `0009_harden_security_definer_functions.sql` | نعم | تحصين دوال `SECURITY DEFINER` (`finalize_file_replacement` وغيرها) مع `SET search_path` | `20260926050000`, `20260926060000`, `20261110010000` |
| 10 | `0010_scope_selected_reference_reads.sql` | نعم | إنشاء `private_sec.current_user_is_org_member()` وتقييد قراءة الجداول المرجعية بالعضوية | `20261110000000`, `20261110020000` |
| 11 | `0011_restore_scoped_payroll_persistence.sql` | **مفقود** | استعادة واجهة لقطات الرواتب الذرية وإضافة `exit_date` وغيرها | `20260908120000`, `20260928000000`, `20260928010000` |
| 12 | `0012_country_payroll_policies.sql` | **مفقود** | سياسات الرواتب متعددة الدول المملوكة للشركة ومؤرخة السريان | `20261016000000`, `20261021000000` |
| 13 | `0013_harden_log_file_download_access.sql` | نعم | تحصين `public.log_file_download_access` بصلاحيات `SECURITY DEFINER` آمنة | `20260914040000`..`20260914070000` |
| 14 | `0014_block_direct_file_access_audit_inserts.sql` | نعم | حظر الإدراج المباشر لسجلات تحميل الملفات في `public.audit_events` | `20261007000000`, `20261110000000` |
| 15 | `0015_scope_performance_and_file_functions_by_company.sql` | نعم | تقييد دوال الأداء وتخزين الملفات حسب نطاق المنشأة (`company_id`) | `20261001000000`, `20261216000000` |
| 16 | `0016_restore_setup_shift_and_leave_rpcs.sql` | **مفقود** | استعادة دوال وأعمدة تهيئة الورديات وأسبوع العمل وأنواع الإجازات (`create_shift_definition`, `update_shift_definition`, `archive_shift_definition`, `generate_shift_code`, `save_workweek_config`, `create_leave_type`) في مسار Drizzle | `20260922000000`, `20260925000000`..`20260925020000` |
| 17 | `0017_employee_directory_status_and_payroll_hold.sql` | **مفقود** | إضافة أعمدة إيقاف المسير (`payroll_hold`, `payroll_hold_reason`, `payroll_hold_at`, `payroll_hold_by`) وتحديث `get_employee_directory` و`get_employee_directory_kpis` بحالات الموظفين الأربع وإنشاء `set_employee_payroll_hold` | `20261109000000`, `20260928010000` |
| 18 | `0018_bulk_excel_import_modules.sql` | **مفقود** | إنشاء جداول الرفع الجماعي عبر Excel (`employee_payroll_adjustments`, `employee_contracts`, `employee_dependents`) بصورة متكررة آمنة (`IF NOT EXISTS`) مع سياسات عزل `RLS` صارمة حسب المنشأة والدور | `20260914120000`, `20261015000000` |
| 19 | `0019_restore_attendance_and_leave_setup_rpcs.sql` | **مفقود** | إنشاء/مواءمة `attendance_policies` بسياسات عزل `RLS` صارمة واستعادة دوال `SECURITY DEFINER` المحصّنة لسياسات الحضور والإجازات (`save_attendance_policy`, `adjust_leave_balance`, `decide_leave_request`) مع إعادة تحميل مخطط PostgREST | `20260921000000`, `20260922000000`, `20260924000000`..`20260924030000` |
| 20 | `0020_restore_leave_accrual_carryover_rpcs.sql` | **مفقود** | إنشاء/مواءمة جداول تتبع الإجازات (`leave_accrual_runs`, `leave_carryover_runs`, `leave_carryover_expiry_runs`, `leave_attachment_staging`) بسياسات عزل `RLS` صارمة واستعادة دوال `SECURITY DEFINER` المحصّنة لدورة حياة الإجازات (`run_leave_accrual`, `run_leave_carryover`, `run_leave_carryover_expiry`, `get_my_leave_balances`, `get_company_leave_balances`, `get_team_leave_calendar`, `resubmit_leave_request`, `stage_leave_attachment`) مع `NOTIFY pgrst, 'reload schema'` | `20260921000000`..`20260922000000`, `20261110040000` |
| 21 | `0021_harden_tenant_security_and_pdpl.sql` | **مفقود** | تحصين كافة دوال `SECURITY DEFINER` الـ 13 غير المقيّدة بعزل المنشأة (`SET search_path = public, pg_temp` + `can_access_core_company` + `REVOKE/GRANT` صريح)، سد تسريب `company_documents_select` عبر المستأجرين (`0010`)، تقييد سياسات HR على `storage.objects` ببادئة مجلد المنشأة (`companies/<company_id>/...`)، وإنشاء جدولي `pdpl_consents` و`pdpl_dsar_requests` بسياسات عزل `RLS` صارمة مع `NOTIFY pgrst, 'reload schema'` | `20260914010000`..`20260914070000`, `20261109010000`, `20261110020000`, `20261110030000`, `20261216000000` |
| 22 | `0022_restore_core_operational_tables_and_rpcs.sql` | **مفقود** | استعادة الجداول التشغيلية اليومية الأساسية الـ 15 (`cost_centers`, `job_positions`, `employee_profile_change_requests`, `attendance_periods`, `attendance_exceptions`, `roster_periods`, `roster_assignments`, `shift_swap_requests`, `roster_templates`, `rotation_patterns`, `company_payroll_configs`, `payroll_run_employees`, `loan_installments`, `employee_separations`, `clearance_items`) وجداولها الداعمة بسياسات `RLS` محصّنة حسب المنشأة، واستعادة كافة دوال `SECURITY DEFINER` الـ 48 المحصّنة للعمليات اليومية (`Org`, `Loans/Settlements`, `ESS`, `Attendance`, `Shifts/Rosters`, `Workflow`, `Payroll`, `Documents`, `Assets`) مع `SET search_path = public, pg_temp` و`REVOKE/GRANT` صريح و`NOTIFY pgrst, 'reload schema'` | `20260901153000`, `20260914110000`, `20260924000000`..`20260929000000`, `20261003190000`, `20261008000000` |
| 23 | `0023_leave_type_crud_and_dedup_guard.sql` | **مفقود** | إضافة دالة تطبيع الأسماء العربية `private_sec.normalize_leave_type_name`، وتحديث `public.create_leave_type` بحارس منع تكرار الأسماء النشطة لكل منشأة (`ERRCODE 23505`)، وإنشاء دالتي `public.update_leave_type` و`public.archive_leave_type` (`SECURITY DEFINER` + `SET search_path = public, pg_temp` + عزل المنشأة + `REVOKE/GRANT` صريح) مع `NOTIFY pgrst, 'reload schema'` | `20260921000000`..`20260922000000` |
| 24 | `0024_fix_has_role_permissions_and_employees_rls.sql` | **مفقود** | استعادة صلاحية `EXECUTE` على دالتي `public.is_hr(uuid)` و`public.has_role(uuid, public.app_role)` لـ `authenticated` و`service_role` مع `SET search_path = public, pg_temp`، وتحديث سياسة `emp_write` على `public.employees` لتستخدم `private_sec` بعزل المنشأة (`can_access_core_company`) مع `NOTIFY pgrst, 'reload schema'` | `20260903110500`, `20260926030000` |

---

## 3. الجرد الزمني لمسار `supabase/migrations/` (90 ملف SQL)

المصدر: `supabase/migrations/` مرتباً تصاعدياً حسب الطابع الزمني (`YYYYMMDDHHMMSS`):

### المرحلة 1: التأسيس والمخطط الأساسي والهيكل التنظيمي (17 ملفاً: `20260830` – `20260908`)
1. `20260830132500_ab523d2f-a4f0-4687-a0ff-5e374ca2bf1c.sql`
2. `20260830132511_e08e2198-2c6c-4bfb-a0ff-8b6853c8aa21.sql`
3. `20260830170000_hrms_enterprise_schema.sql`
4. `20260831112000_reconcile_core_schema.sql`
5. `20260831113000_security_hardening.sql`
6. `20260831114000_extend_roles.sql`
7. `20260831115000_business_schema.sql`
8. `20260831120000_business_table_grants.sql`
9. `20260901080617_84a22da6-4b62-4810-b22d-7e4f75fa8020.sql`
10. `20260901080845_b63f57d2-7a23-45d0-ac6e-942011b22bc9.sql`
11. `20260901081607_eb500a1c-59f7-4e1b-b7af-8738b692b94d.sql`
12. `20260901153000_complete_organization_structure.sql`
13. `20260903102946_617add43-2b5b-4472-8e07-03054a25b0db.sql`
14. `20260903104747_c24cea0e-cdf2-44a6-84e7-4254b8230b1f.sql`
15. `20260903105131_d94d33ff-4f16-4698-aade-21cbe2458743.sql`
16. `20260903110500_fix_admin_roles_and_employee_update_policy.sql`
17. `20260908120000_atomic_payroll_confirmation.sql`

### المرحلة 2: التفويضات، التخزين والوثائق، لوحة القيادة، المنشأة، وملف الموظف (18 ملفاً: `20260914` – `20260915`)
18. `20260914000000_delegation_rules_and_decisions.sql`
19. `20260914010000_harden_overtime_delegation_rls_and_atomic_decisions.sql`
20. `20260914020000_fix_atomic_rpc_execution_and_delegation_revoke.sql`
21. `20260914030000_fix_overtime_null_and_attendance_correction_validation.sql`
22. `20260914040000_secure_storage_and_file_objects.sql`
23. `20260914050000_harden_storage_integrity_visibility_and_orphan_cleanup.sql`
24. `20260914060000_finalize_document_archive_and_live_data_integrity.sql`
25. `20260914070000_restore_strict_storage_metadata_read_authorization.sql`
26. `20260914080000_production_dashboard_analytics.sql`
27. `20260914090000_finalize_dashboard_metric_integrity.sql`
28. `20260914100000_production_organization_integrity.sql`
29. `20260914110000_finalize_organization_tenant_scope_and_truthfulness.sql`
30. `20260914120000_production_employee_master_and_lifecycle.sql`
31. `20260914120832_0af4cc49-6b74-4fdd-83aa-edef51240370.sql`
32. `20260915000000_finalize_employee_security_queries_and_avatar_integrity.sql`
33. `20260915010000_finalize_employee_directory_detail_and_avatar_security.sql`
34. `20260915020000_finalize_employee_field_security_and_directory_truthfulness.sql`
35. `20260915030000_remove_employee_master_implicit_defaults.sql`

### المرحلة 3: الإجازات، التوظيف، الحضور، الورديات، وتحصين الصلاحيات (19 ملفاً: `20260921` – `20260926`)
36. `20260921000000_production_leave_entitlements_and_reservations.sql`
37. `20260921010000_finalize_leave_workflow_jurisdiction_and_integrity.sql`
38. `20260921020000_close_leave_production_integrity_gaps.sql`
39. `20260922000000_leave_runtime_closure.sql`
40. `20260922010000_atomic_candidate_conversion.sql`
41. `20260922130000_al_andalus_setup_and_cleanup.sql`
42. `20260924000000_production_attendance_engine.sql`
43. `20260924010000_finalize_attendance_integrity_and_tenant_security.sql`
44. `20260924020000_finalize_attendance_authorization_and_snapshot_truth.sql`
45. `20260924030000_close_attendance_truthfulness_gaps.sql`
46. `20260925000000_production_shifts_rosters_engine.sql`
47. `20260925010000_finalize_shifts_rosters_integrity.sql`
48. `20260925020000_close_shifts_rosters_version_and_swap_security.sql`
49. `20260925030000_finalize_authoritative_roster_security.sql`
50. `20260925040000_revoke_global_privileges_and_close_roster_security.sql`
51. `20260926030000_fix_is_hr_and_has_role_permissions.sql`
52. `20260926040000_enforce_explicit_authenticated_privileges.sql`
53. `20260926050000_enforce_rpc_and_sequence_allowlists.sql`
54. `20260926060000_enforce_public_function_deny_by_default.sql`

### المرحلة 4: محركات الأعمال المتقدمة وحزم الدول والذكاء الاصطناعي والتكاملات (27 ملفاً: `20260927` – `20261021`)
55. `20260927000000_production_workflow_approval_engine.sql`
56. `20260928000000_production_payroll_and_statutory_engine.sql`
57. `20260928010000_authoritative_final_settlement_engine.sql`
58. `20260929000000_production_loans_and_offboarding_engine.sql`
59. `20260930000000_production_expenses_reimbursements_engine.sql`
60. `20260930010000_correct_expense_reimbursement_cursors.sql`
61. `20261001000000_production_performance_360_engine.sql`
62. `20261002000000_production_workforce_planning_engine.sql`
63. `20261003000000_production_recruitment_ats_engine.sql`
64. `20261003190000_production_assets_documents_engine.sql`
65. `20261004000000_production_reporting_analytics_engine.sql`
66. `20261005000000_production_enterprise_reporting_analytics_engine.sql`
67. `20261006000000_production_integration_hub_api_webhooks_engine.sql`
68. `20261007000000_production_notifications_tasks_sla_audit_observability.sql`
69. `20261008000000_production_employee_manager_self_service_mobile.sql`
70. `20261009000000_production_onboarding_probation_engine.sql`
71. `20261010000000_production_employee_movements_lifecycle_engine.sql`
72. `20261011000000_production_learning_skills_certifications_engine.sql`
73. `20261012000000_production_talent_career_succession_internal_mobility.sql`
74. `20261013000000_production_engagement_surveys_recognition_engine.sql`
75. `20261014000000_production_employee_relations_cases_disciplinary_engine.sql`
76. `20261015000000_production_compensation_benefits_total_rewards_engine.sql`
77. `20261016000000_production_multi_country_statutory_country_packs.sql`
78. `20261017000000_production_enterprise_ai_and_final_hardening.sql`
79. `20261019000000_production_government_regulatory_integration_connectors.sql`
80. `20261020000000_production_customer_connector_credential_activation_engine.sql`
81. `20261021000000_production_multi_country_localization_statutory_country_packs.sql`

### المرحلة 5: تحصين العزل المستأجري والعقود اللاحقة للتدقيق (9 ملفات: `20261109` – `20261216`)
82. `20261109000000_restore_invoker_employee_directory.sql`
83. `20261109010000_restore_dashboard_contract.sql`
84. `20261110000000_restrict_operational_table_access.sql`
85. `20261110010000_guard_role_administration.sql`
86. `20261110020000_guard_core_tenant_scope.sql`
87. `20261110030000_scope_performance_tenants.sql`
88. `20261110040000_serialize_leave_accrual.sql`
89. `20261111120000_fix_create_employee_rpc_schema_cache_and_text_types.sql`
90. `20261216000000_consolidate_drizzle_security_deltas.sql`

---

## 4. مصفوفة التقاطعات ومخاطر التداخل (Overlapping Concerns Matrix)

| المجال المتقاطع | ملفات `drizzle/migrations/` | ملفات `supabase/migrations/` | أثر التداخل والمطلوب حسمه |
| :--- | :--- | :--- | :--- |
| **التخزين و`file_objects` وسجل التنزيل** | `0001`, `0002`, `0007`, `0009`, `0013`, `0014` | `20260914040000`..`20260914070000`, `20261007000000` | `0013` و`0014` تحتوي تحصينات متأخرة لـ `log_file_download_access` و`audit_events_insert` يجب التأكد من سريانها بعد `supabase/migrations`. |
| **سياسات RLS وقراءة البيانات المرجعية** | `0008`, `0009`, `0010` | `20260926030000`..`20260926060000`, `20261110000000`..`20261110020000` | `0010` يُنشئ `private_sec.current_user_is_org_member()` (متطلب إلزامي في `AGENTS.md`: لا تمنح القراءة بمجرد تسجيل الدخول). |
| **الرواتب وحزم الدول** | `0011`, `0012` | `20260908120000`, `20260928000000`, `20261016000000`, `20261021000000` | `0011` و`0012` تضيف أعمدة وسياسات `country_payroll_policies` غير مرفقة بـ snapshot في `drizzle/migrations/meta/`. |
| **وحدة الأداء 360** | `0005`, `0006` | `20261001000000`, `20261110030000` | يجب ضمان عدم تجاوز عزل المستأجرين (`20261110030000_scope_performance_tenants.sql`) عند تشغيل `0006`. |
| **بصمة الخدمة الذاتية** | `0004` | `20260924000000`..`20260924030000` | التحقق من أن توقيع وصلاحيات `record_self_punch` النهائية مطابقة لاختبارات `attendance-real-supabase-rpc.test.ts`. |
| **لوحة القيادة وملف المنشأة** | `0002`, `0003` | `20260914080000`..`20260914110000`, `20261109010000` | التأكد من أن `20261109010000_restore_dashboard_contract.sql` هو التعريف الفعال الأخير لدوال لوحة القيادة. |
| **دليل الموظفين وإيقاف المسير** | `0017` | `20261109000000`, `20260928010000` | يوسّع `get_employee_directory` و`get_employee_directory_kpis` بحالات `payroll_hold` و`settled` ويضيف `set_employee_payroll_hold` مع الحفاظ على توقيع الـ 14 معاملاً وسياسات `SECURITY INVOKER`. |
| **وحدات الرفع الجماعي عبر Excel** | `0018` | `20260914120000`, `20261015000000` | يضيف `employee_payroll_adjustments` ويواءم `employee_contracts` و`employee_dependents` بصورة `IF NOT EXISTS` مع سياسات `RLS` محصّنة (`super_admin` / `HR` / `payroll_officer` + `can_access_core_company` وقراءة ذاتية للموظف). |
| **سياسات الحضور وقرارات وأرصدة الإجازات** | `0019`, `0020`, `0023` | `20260921000000`, `20260922000000`, `20260924000000`..`20260924030000`, `20261110040000` | ينشئ/يواءم `attendance_policies` وجداول تتبع الاستحقاق والترحيل والانقضاء والمرفقات بعزل `RLS` صارم ويعيد جميع دوال الإجازات (`save_attendance_policy`, `adjust_leave_balance`, `decide_leave_request`, `run_leave_accrual`, `run_leave_carryover`, `run_leave_carryover_expiry`, `get_my_leave_balances`, `get_company_leave_balances`, `get_team_leave_calendar`, `resubmit_leave_request`, `stage_leave_attachment`) ويحصّن دورة حياة أنواع الإجازات (`create_leave_type`, `update_leave_type`, `archive_leave_type` + `private_sec.normalize_leave_type_name` وحارس منع التكرار `23505`) بصيغة `SECURITY DEFINER` مع `SET search_path = public, pg_temp` وتفويض صريح دون `PUBLIC`/`anon`. |
| **التفويضات والعمل الإضافي والوثائق** | `0000`, `0021` | `20260914000000`..`20260914030000` | مطابقة أسماء الأعمدة المضافة بـ `ADD COLUMN IF NOT EXISTS` وتحصين دوال التفويض والعمل الإضافي وتصحيح البصمة بعزل `can_access_core_company`. |
| **تحصين العزل المستأجري وامتثال PDPL** | `0021` | `20260914040000`..`20260914070000`, `20261109010000`, `20261110020000`, `20261110030000`, `20261216000000` | يعيد تحصين الدوال الـ 13 (`SECURITY DEFINER` + `SET search_path = public, pg_temp` + عزل المنشأة + `REVOKE/GRANT`)، يغلق تسريب `company_documents_select` (`0010`)، يقيّد سياسات `storage.objects` لـ HR بنطاق المنشأة (`companies/<company_id>/...`)، وينشئ جدولي `pdpl_consents` و`pdpl_dsar_requests` بسياسات `RLS` صارمة، مع مواءمة `20261216000000` في مسار Supabase. |
| **الجداول والدوال التشغيلية الأساسية (Wave 2)** | `0022` | `20260901153000`, `20260914110000`, `20260924000000`..`20260929000000`, `20261003190000`, `20261008000000` | يستعيد الـ 15 جدولاً تشغيلياً مفقوداً و48 دالة `SECURITY DEFINER` محصّنة بتواقيع مطابقة تماماً للمستودعات الـ 8 لإغلاق أخطاء `PGRST202`/`PGRST205` على الشاشات الحية، مع عزل `RLS` صارم (`can_access_core_company` / `hr_can_access_company` / ملكية الصف) دون أي سياسات مفتوحة. |

---

## 5. توصية مصدر الحقيقة الوحيد (Recommended Single Source of Truth)

1. **اعتماد `supabase/migrations/` كمصدر الحقيقة الوحيد (Canonical Source of Truth)** لبيئات الإنتاج و`Staging` والتطوير المحلي:
   - يغطي المخطط الأساسي الكامل من الصفر (89 ترحيلاً تشمل الجداول، الفهارس، `RLS`، `Triggers`، و`RPCs`).
   - متكامل مع `supabase/config.toml`، اختبارات `PGlite` في `src/tests/`، وسلسلة الترقية الزمنية القياسية.
2. **خطة ترحيل وإغلاق مسار `drizzle/migrations/` (Consolidation Plan)**:
   - **المرحلة الفورية (Sprint 2 — Freeze):** منع إضافة أي ترحيل جديد في `drizzle/migrations/` دون مقابل متطابق في `supabase/migrations/`.
   - **مرحلة التوحيد (Pre-GA Consolidation):** استخراج الفروقات الفريدة من `drizzle/migrations/0000`..`0014` (وعلى رأسها `0007`, `0008`, `0009`, `0010`, `0011`, `0012`, `0013`, `0014`) ودمجها في ترحيل توحيدي `idempotent` جديد مؤرخ في `supabase/migrations/` (مثلاً `20261215000000_consolidate_drizzle_hardening_and_policies.sql`).
   - **استخدام Drizzle مستقبلاً:** يقتصر `drizzle/schema.ts` على التوليد البرمجي للمخطط/الأنواع فقط، وتُعتمد الترحيلات التشغيلية حصراً عبر `supabase/migrations/`.
3. **ترتيب التطبيق الانتقالي الآمن حتى إتمام الدمج (Interim Deterministic Order):**
   - أولاً: تطبيق كامل `supabase/migrations/` (`01`..`89`) بالترتيب الزمني التصاعدي.
   - ثانياً: التحقق من تطبيق التصحيحات الفريدة من `drizzle/migrations/0007`..`0014` (باستخدام صيغ `IF NOT EXISTS` / `CREATE OR REPLACE` غير المدمّرة) مع ضمان بقاء `20261109`..`20261111` (خاصة `scope_performance_tenants` و`restore_dashboard_contract` و`fix_create_employee_rpc`) فعّالة كآخر طبقة.

---

## 6. دليل التحقق على قاعدة بيانات نظيفة وبيئة Staging (Verification Runbook)

قبل ترقية أي إصدار إلى `Staging` أو `Production`، يجب اجتياز الفحوصات التالية بنسبة 100%:

### 6.1 اختبار التشغيل من الصفر (Fresh Database Replay)
```bash
# 1) تهيئة بيئة Supabase المحلية النظيفة وتطبيق كامل السلسلة
supabase db reset

# 2) فحص الفروقات بين المخطط المحلي والبيئة المستهدفة قبل الدفع
supabase db diff --linked
```

### 6.2 تدقيق سياسات العزل (`RLS`) و`SECURITY DEFINER`
تشغيل الاستعلامات التالية على بيئة `Staging` والتأكد من أن النتيجة **صفر مخالفات**:
```sql
-- 1) التأكد من تفعيل RLS على جميع جداول public التشغيلية
SELECT tablename
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename NOT IN ('schema_migrations')
  AND tablename NOT IN (
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relrowsecurity = true
  );

-- 2) التأكد من أن جميع دوال SECURITY DEFINER تضبط search_path صراحةً
SELECT n.nspname, p.proname, p.proconfig
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('public', 'private_sec')
  AND p.prosecdef = true
  AND (p.proconfig IS NULL OR NOT EXISTS (
    SELECT 1 FROM unnest(p.proconfig) cfg WHERE cfg LIKE 'search_path=%'
  ));

-- 3) التأكد من عدم منح execute على دوال public لـ PUBLIC بشكل مفتوح
SELECT routine_schema, routine_name
FROM information_schema.role_routine_grants
WHERE grantee = 'PUBLIC'
  AND routine_schema = 'public';
```

### 6.3 اختبار الحزم الآلية والعزل المستأجري
```bash
# اختبارات العقود والأمان والمخطط المحلي (PGlite)
npx vitest run src/tests/core-tenant-isolation.test.ts \
  src/tests/security-contract.test.ts \
  src/tests/attendance-migration-chain.test.ts \
  src/tests/sprint2-rbac-talent-engagement-p0.test.ts

# اختبارات RPC الحية على بيئة Staging (بعد ضبط متغيرات Staging)
npx vitest run src/tests/attendance-real-supabase-rpc.test.ts \
  src/tests/leave-real-supabase-rpc.test.ts
```

### 6.4 بوابة القبول النهائية لإغلاق P0-4
- [ ] سجل الجرد محدث ويطابق العدد الفعلي للملفات في `supabase/migrations/` (90) و`drizzle/migrations/` (24).
- [ ] نجاح `supabase db reset` على قاعدة بيانات نظيفة دون أخطاء.
- [ ] صفر جداول تشغيلية بدون `RLS`، وصفر دوال `SECURITY DEFINER` بدون `SET search_path`.
- [ ] التحقق من وجود سياسة `private_sec.current_user_is_org_member()` وحظر الإدراج المباشر في `audit_events` لعمليات تنزيل الملفات.
- [ ] توثيق النسخة المطبّقة وتجربة `Backup & Restore` على `Staging` قبل الإطلاق التجريبي.
