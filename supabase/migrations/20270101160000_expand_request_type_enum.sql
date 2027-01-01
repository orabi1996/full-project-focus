-- Expand public.request_type enum to support all canonical employee & HR service requests
ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'attendance_correction';
ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'overtime';
ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'loan_advance';
ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'expense_claim';
ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'salary_certificate';
ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'resignation';
ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'asset_request';
ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'shift_swap';
ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'general';
ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'dependents_request';
ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'aid_allowance';
ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'permission_request';
ALTER TYPE public.request_type ADD VALUE IF NOT EXISTS 'document_request';
