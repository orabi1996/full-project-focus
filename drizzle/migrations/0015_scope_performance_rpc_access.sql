CREATE OR REPLACE FUNCTION public.submit_performance_goal_atomic(p_cycle_id uuid, p_employee_id uuid, p_parent_goal_id uuid, p_category text, p_level text, p_title_ar text, p_title_en text, p_description text, p_metric_type text, p_start_value numeric, p_target_value numeric, p_weight numeric)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_goal_id uuid;
  v_company_id uuid;
  v_actor uuid := auth.uid();
  v_is_hr boolean := private_sec.current_user_is_hr() IS TRUE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'غير مصرح بإضافة هدف' USING ERRCODE = '42501';
  END IF;
  SELECT e.company_id INTO v_company_id
  FROM public.employees e
  JOIN public.performance_cycles c ON c.id = p_cycle_id AND c.company_id = e.company_id
  WHERE e.id = p_employee_id AND public.can_access_core_company(e.company_id)
    AND (v_is_hr OR e.user_id = v_actor)
  FOR SHARE OF e, c;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'غير مصرح بإضافة هدف لهذا الموظف أو الدورة' USING ERRCODE = '42501';
  END IF;

  IF p_parent_goal_id IS NOT NULL THEN
    PERFORM 1 FROM public.performance_goals parent
    JOIN public.employees owner ON owner.id = parent.employee_id
    WHERE parent.id = p_parent_goal_id AND parent.cycle_id = p_cycle_id
      AND owner.company_id = v_company_id
      AND (parent.company_id IS NULL OR parent.company_id = v_company_id)
      AND (v_is_hr OR owner.user_id = v_actor)
    FOR SHARE OF parent, owner;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'غير مصرح بربط الهدف المحدد' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF p_title_ar IS NULL OR btrim(p_title_ar) = '' THEN
    RAISE EXCEPTION 'عنوان الهدف مطلوب' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.performance_goals (company_id, cycle_id, employee_id, parent_goal_id, category, level, title_ar, title_en, description, metric_type, start_value, target_value, current_value, weight, status)
  VALUES (v_company_id, p_cycle_id, p_employee_id, p_parent_goal_id, COALESCE(p_category, 'individual'), COALESCE(p_level, 'individual'), p_title_ar, p_title_en, p_description, COALESCE(p_metric_type, 'percentage'), COALESCE(p_start_value, 0), COALESCE(p_target_value, 100), COALESCE(p_start_value, 0), COALESCE(p_weight, 0), 'active')
  RETURNING id INTO v_goal_id;
  RETURN jsonb_build_object('success', true, 'goal_id', v_goal_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_performance_kpis_atomic(p_cycle_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  result jsonb;
BEGIN
  IF auth.uid() IS NULL OR private_sec.current_user_is_hr() IS NOT TRUE THEN
    RAISE EXCEPTION 'غير مصرح بقراءة مؤشرات الأداء' USING ERRCODE = '42501';
  END IF;
  IF p_cycle_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.performance_cycles c
    WHERE c.id = p_cycle_id AND public.can_access_core_company(c.company_id)
  ) THEN
    RAISE EXCEPTION 'غير مصرح بقراءة مؤشرات الدورة' USING ERRCODE = '42501';
  END IF;

  WITH eligible_cycles AS (
    SELECT id, company_id, status FROM public.performance_cycles
    WHERE public.can_access_core_company(company_id)
  ), eligible_employees AS (
    SELECT id, company_id FROM public.employees
    WHERE public.can_access_core_company(company_id)
  ), participants AS (
    SELECT p.nine_box_cell, p.final_rating_label,
           coalesce(p.calibrated_score, p.final_overall_score) AS score
    FROM public.performance_cycle_participants p
    JOIN eligible_cycles c ON c.id = p.cycle_id
    JOIN eligible_employees e ON e.id = p.employee_id AND e.company_id = c.company_id
    WHERE (p.company_id IS NULL OR p.company_id = c.company_id)
      AND (p_cycle_id IS NULL OR c.id = p_cycle_id)
  ), reviews AS (
    SELECT a.review_type, a.status FROM public.performance_review_assignments a
    JOIN eligible_cycles c ON c.id = a.cycle_id
    JOIN eligible_employees e ON e.id = a.employee_id AND e.company_id = c.company_id
    WHERE (a.company_id IS NULL OR a.company_id = c.company_id)
      AND (p_cycle_id IS NULL OR c.id = p_cycle_id)
  ), review_rates AS (
    SELECT
      round(100 * avg((status = 'submitted')::int) FILTER (WHERE review_type = 'self'), 1) AS self_rate,
      round(100 * avg((status = 'submitted')::int) FILTER (WHERE review_type = 'manager'), 1) AS manager_rate,
      round(100 * avg((status = 'submitted')::int) FILTER (WHERE review_type = 'peer'), 1) AS peer_rate,
      round(100 * avg((status = 'submitted')::int) FILTER (WHERE review_type IN ('self','manager','peer')), 1) AS overall_rate
    FROM reviews
  ), boxes AS (
    SELECT nine_box_cell, count(*) AS n FROM participants
    WHERE nine_box_cell IS NOT NULL GROUP BY nine_box_cell
  ), ratings AS (
    SELECT final_rating_label, count(*) AS n FROM participants
    WHERE final_rating_label IS NOT NULL GROUP BY final_rating_label
  ), active_plans AS (
    SELECT 'pip' AS kind, company_id, employee_id, cycle_id
    FROM public.performance_improvement_plans WHERE status = 'active'
    UNION ALL
    SELECT 'idp', company_id, employee_id, cycle_id FROM public.development_plans WHERE status = 'active'
  ), plan_totals AS (
    SELECT count(*) FILTER (WHERE kind = 'pip') AS pip, count(*) FILTER (WHERE kind = 'idp') AS idp
    FROM active_plans p
    JOIN eligible_employees e ON e.id = p.employee_id
    LEFT JOIN eligible_cycles c ON c.id = p.cycle_id AND c.company_id = e.company_id
    WHERE (p.company_id IS NULL OR p.company_id = e.company_id)
      AND (p.cycle_id IS NULL OR c.id IS NOT NULL)
  )
  SELECT jsonb_build_object(
    'total_participants', (SELECT count(*) FROM participants),
    'active_cycles_count', (SELECT count(*) FROM eligible_cycles WHERE status = 'active'),
    'self_review_completion_rate', coalesce(self_rate, 0),
    'manager_review_completion_rate', coalesce(manager_rate, 0),
    'peer_review_completion_rate', coalesce(peer_rate, 0),
    'overall_completion_rate', coalesce(overall_rate, 0),
    'nine_box_distribution', coalesce((SELECT jsonb_object_agg(nine_box_cell, n) FROM boxes), '{}'::jsonb),
    'rating_distribution', coalesce((SELECT jsonb_object_agg(final_rating_label, n) FROM ratings), '{}'::jsonb),
    'top_performers_count', (SELECT count(*) FROM participants WHERE score >= 4.5),
    'pip_count', pip, 'idp_count', idp
  ) INTO result FROM review_rates CROSS JOIN plan_totals;
  RETURN result;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_performance_kpis_atomic(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.submit_performance_goal_atomic(uuid,uuid,uuid,text,text,text,text,text,text,numeric,numeric,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_performance_kpis_atomic(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_performance_goal_atomic(uuid,uuid,uuid,text,text,text,text,text,text,numeric,numeric,numeric) TO authenticated;
