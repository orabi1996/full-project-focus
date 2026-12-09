import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';

const db = new PGlite();
const id = (n: number) => '00000000-0000-0000-0000-' + String(n).padStart(12, '0');
const goalCall = (cycle: number, employee: number, parent: string | null = null) =>
  db.query<{ goal: { goal_id: string } }>(
    "SELECT public.submit_performance_goal_atomic($1,$2,$3,'individual','individual','Goal',null,null,'percentage',0,100,5) AS goal",
    [id(cycle), id(employee), parent],
  );
const setActor = async (actor: number, hr: boolean) => {
  await db.query("SELECT set_config('app.uid',$1,false),set_config('app.hr',$2,false)", [id(actor), String(hr)]);
};
const kpis = (cycle: string | null = null) =>
  db.query<{ k: Record<string, unknown> }>('SELECT public.get_performance_kpis_atomic($1) AS k', [cycle]);

beforeAll(async () => {
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon; CREATE SCHEMA auth; CREATE SCHEMA private_sec;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT current_setting('app.uid',true)::uuid $$;
    CREATE FUNCTION private_sec.current_user_is_hr() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('app.hr',true)::boolean $$;
    CREATE TABLE employees(id uuid PRIMARY KEY, user_id uuid, company_id uuid);
    CREATE TABLE performance_cycles(id uuid PRIMARY KEY, company_id uuid, status text);
    CREATE FUNCTION public.can_access_core_company(company uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT EXISTS (SELECT FROM employees WHERE user_id = auth.uid() AND company_id = company)
    $$;
    CREATE TABLE performance_goals(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid, cycle_id uuid, employee_id uuid, parent_goal_id uuid,
      category text,level text,title_ar text,title_en text,description text,metric_type text,start_value numeric,
      target_value numeric,current_value numeric,weight numeric,status text
    );
    CREATE TABLE performance_cycle_participants(company_id uuid, employee_id uuid, cycle_id uuid, nine_box_cell text,
      final_rating_label text, calibrated_score numeric, final_overall_score numeric);
    CREATE TABLE performance_review_assignments(company_id uuid, employee_id uuid, cycle_id uuid, review_type text, status text);
    CREATE TABLE performance_improvement_plans(company_id uuid, employee_id uuid, cycle_id uuid, status text);
    CREATE TABLE development_plans(LIKE performance_improvement_plans);
    GRANT USAGE ON SCHEMA auth,private_sec TO authenticated;
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
  `);
  await db.exec(readFileSync('drizzle/migrations/0015_scope_performance_rpc_access.sql', 'utf8'));
  for (const [emp, actor, company] of [[11,1,101],[12,2,101],[13,3,102]]) {
    await db.query('INSERT INTO employees VALUES ($1,$2,$3)', [id(emp),id(actor),id(company)]);
  }
  for (const [cycle, company, emp] of [[21,101,11],[22,102,13]]) {
    await db.query("INSERT INTO performance_cycles VALUES ($1,$2,'active')",[id(cycle),id(company)]);
    await db.query("INSERT INTO performance_cycle_participants VALUES (null,$1,$2,'1A','high',5,null)",[id(emp),id(cycle)]);
    await db.query("INSERT INTO performance_review_assignments VALUES (null,$1,$2,'self','submitted')",[id(emp),id(cycle)]);
    await db.query("INSERT INTO performance_improvement_plans VALUES ($1,$2,null,'active')",[id(company),id(emp)]);
    await db.query("INSERT INTO development_plans VALUES ($1,$2,null,'active')",[id(company),id(emp)]);
  }
  await db.exec('SET ROLE authenticated');
}, 30000);
afterAll(() => db.close());

it('permits personal goals, validates the parent, and restricts HR to the selected company', async () => {
  await setActor(1, false);
  const parent = (await goalCall(21,11)).rows[0].goal.goal_id;
  expect((await goalCall(21,11,parent)).rows[0].goal.goal_id).toBeTruthy();
  await expect(goalCall(21,12)).rejects.toMatchObject({code:'42501'});
  await setActor(2,false);
  await expect(goalCall(21,12,parent)).rejects.toMatchObject({code:'42501'});
  await setActor(1,true);
  expect((await goalCall(21,12,parent)).rows[0].goal.goal_id).toBeTruthy();
  await expect(goalCall(22,13)).rejects.toMatchObject({code:'42501'});
  await expect(goalCall(22,11)).rejects.toMatchObject({code:'42501'});
  expect((await db.query('SELECT DISTINCT company_id FROM performance_goals')).rows).toEqual([{company_id:id(101)}]);
});

it('scopes all KPI fields for HR, including all-cycle and historical participant data', async () => {
  await setActor(1,true);
  const expected = {
    total_participants:1,active_cycles_count:1,self_review_completion_rate:100,manager_review_completion_rate:0,
    peer_review_completion_rate:0,overall_completion_rate:100,nine_box_distribution:{'1A':1},
    rating_distribution:{high:1},top_performers_count:1,pip_count:1,idp_count:1,
  };
  expect((await kpis()).rows[0].k).toEqual(expected);
  expect((await kpis(id(21))).rows[0].k).toEqual(expected);
  await expect(kpis(id(22))).rejects.toMatchObject({code:'42501'});
  await setActor(1,false);
  await expect(kpis()).rejects.toMatchObject({code:'42501'});
  const acl = await db.query("SELECT has_function_privilege('anon','public.get_performance_kpis_atomic(uuid)','execute') AS kpi, has_function_privilege('anon','public.submit_performance_goal_atomic(uuid,uuid,uuid,text,text,text,text,text,text,numeric,numeric,numeric)','execute') AS goal");
  expect(acl.rows[0]).toEqual({kpi:false,goal:false});
});
