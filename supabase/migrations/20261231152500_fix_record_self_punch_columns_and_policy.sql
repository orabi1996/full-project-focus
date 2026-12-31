-- ============================================================================
-- Migration: 20261231152500_fix_record_self_punch_columns_and_policy.sql
-- Purpose:
--   Fix two broken column references in `public.record_self_punch` (5-arg):
--   1. `employees.location_id` does not exist -> use `employees.work_location_id`
--   2. `punches.work_location_id` does not exist -> use `punches.location_id`
--   Also wire company_id, shift_id, policy_id, accuracy_meters, distance,
--   client_event_id idempotency, and attendance_records company/branch sync.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.record_self_punch(
  p_punch_type text,
  p_latitude double precision DEFAULT NULL::double precision,
  p_longitude double precision DEFAULT NULL::double precision,
  p_accuracy double precision DEFAULT NULL::double precision,
  p_client_event_id text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_emp uuid;
  v_comp uuid;
  v_loc uuid;
  v_shift_id uuid;
  v_policy_id uuid;
  v_policy_geofence boolean := true;
  v_policy_radius int := 200;
  v_lat double precision;
  v_lng double precision;
  v_radius int;
  v_distance double precision := NULL;
  v_valid boolean := NULL;
  v_id uuid;
  v_type text;
  v_date date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
  v_time time := (now() AT TIME ZONE 'Asia/Riyadh')::time;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'غير مصرح' USING ERRCODE = '42501';
  END IF;

  v_type := CASE WHEN lower(COALESCE(p_punch_type, 'in')) = 'out' THEN 'out' ELSE 'in' END;

  SELECT e.id, e.company_id, e.work_location_id
    INTO v_emp, v_comp, v_loc
    FROM public.employees e
   WHERE e.user_id = auth.uid()
   ORDER BY e.id
   LIMIT 1;

  IF v_emp IS NULL THEN
    RAISE EXCEPTION 'لا يوجد ملف موظف مرتبط بحسابك' USING ERRCODE = 'P0002';
  END IF;

  -- Idempotent replay on client_event_id
  IF p_client_event_id IS NOT NULL AND btrim(p_client_event_id) <> '' THEN
    SELECT p.id, p.geofence_valid, p.distance_from_location_meters
      INTO v_id, v_valid, v_distance
      FROM public.punches p
     WHERE p.employee_id = v_emp
       AND p.client_event_id = p_client_event_id
     LIMIT 1;
    IF v_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'ok', true,
        'idempotent', true,
        'punch_id', v_id,
        'geofence_valid', COALESCE(v_valid, true),
        'distance_meters', v_distance
      );
    END IF;
  END IF;

  -- Active company attendance policy
  SELECT ap.id, ap.geofence_enforced, ap.geofence_radius_meters
    INTO v_policy_id, v_policy_geofence, v_policy_radius
    FROM public.attendance_policies ap
   WHERE ap.company_id = v_comp
     AND ap.status = 'active'
   ORDER BY ap.version DESC
   LIMIT 1;

  -- Branch GPS coordinates & default shift
  IF v_loc IS NOT NULL THEN
    SELECT wl.latitude, wl.longitude, wl.radius_meters, wl.default_shift_id
      INTO v_lat, v_lng, v_radius, v_shift_id
      FROM public.work_locations wl
     WHERE wl.id = v_loc;

    IF v_lat IS NOT NULL AND v_lng IS NOT NULL AND p_latitude IS NOT NULL AND p_longitude IS NOT NULL THEN
      v_distance := round((
        6371000 * 2 * asin(sqrt(
          power(sin(radians(p_latitude - v_lat) / 2), 2)
          + cos(radians(v_lat)) * cos(radians(p_latitude)) * power(sin(radians(p_longitude - v_lng) / 2), 2)
        ))
      )::numeric, 2);
      v_valid := (NOT COALESCE(v_policy_geofence, true))
        OR (v_distance <= COALESCE(v_radius, v_policy_radius, 200));
    ELSIF COALESCE(v_policy_geofence, false) THEN
      v_valid := false;
    END IF;
  END IF;

  INSERT INTO public.punches (
    company_id, employee_id, punch_time, punch_type, source,
    latitude, longitude, accuracy_meters, distance_from_location_meters,
    geofence_valid, location_id, shift_id, policy_id, client_event_id, approval_status
  ) VALUES (
    v_comp, v_emp, now(), v_type, 'self',
    p_latitude, p_longitude, p_accuracy, v_distance,
    COALESCE(v_valid, true), v_loc, v_shift_id, v_policy_id,
    NULLIF(btrim(COALESCE(p_client_event_id, '')), ''),
    CASE WHEN v_valid IS FALSE THEN 'pending' ELSE 'approved' END
  )
  RETURNING id INTO v_id;

  IF v_type = 'in' THEN
    INSERT INTO public.attendance_records (
      company_id, employee_id, work_date, check_in, status,
      work_location_id, shift_id, policy_id, punch_source,
      geofence_valid, check_in_punch_id, worked_hours, overtime_hours, overtime_minutes
    )
    SELECT
      v_comp, v_emp, v_date, v_time, 'present',
      v_loc, v_shift_id, v_policy_id, 'self',
      COALESCE(v_valid, true), v_id, 0, 0, 0
    WHERE NOT EXISTS (
      SELECT 1 FROM public.attendance_records
      WHERE employee_id = v_emp AND work_date = v_date
    );
  ELSE
    UPDATE public.attendance_records
       SET check_out = v_time,
           check_out_punch_id = v_id,
           worked_hours = GREATEST(0, round((EXTRACT(EPOCH FROM (v_time - check_in)) / 3600)::numeric, 2)),
           worked_minutes = GREATEST(0, round((EXTRACT(EPOCH FROM (v_time - check_in)) / 60)::numeric)::integer),
           geofence_valid = COALESCE(geofence_valid, true) AND COALESCE(v_valid, true),
           updated_at = now()
     WHERE employee_id = v_emp
       AND work_date = v_date
       AND check_in IS NOT NULL;

    IF NOT FOUND THEN
      INSERT INTO public.attendance_records (
        company_id, employee_id, work_date, check_out, status,
        work_location_id, shift_id, policy_id, punch_source,
        geofence_valid, check_out_punch_id, worked_hours, overtime_hours, overtime_minutes
      )
      SELECT
        v_comp, v_emp, v_date, v_time, 'present',
        v_loc, v_shift_id, v_policy_id, 'self',
        COALESCE(v_valid, true), v_id, 0, 0, 0
      WHERE NOT EXISTS (
        SELECT 1 FROM public.attendance_records
        WHERE employee_id = v_emp AND work_date = v_date
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'punch_id', v_id,
    'geofence_valid', COALESCE(v_valid, true),
    'distance_meters', v_distance,
    'approval_status', CASE WHEN v_valid IS FALSE THEN 'pending' ELSE 'approved' END
  );
END;
$$;
