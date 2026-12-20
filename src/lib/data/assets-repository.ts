import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { queryKeys } from "../query/query-keys";
import { useAuth } from "../auth/AuthContext";

export interface AssetRow {
  id: string;
  companyId?: string;
  assetTag: string;
  nameAr: string;
  nameEn: string;
  category: "laptop" | "phone" | "vehicle" | "security_card" | "access_key" | "other";
  serialNumber: string;
  lifecycleState: "available" | "assigned" | "under_maintenance" | "retired" | "lost";
  status: string;
  assignedToEmployeeId?: string | null;
  assignedToEmployeeName?: string | null;
  assignedDate?: string | null;
  acquisitionDate?: string | null;
  purchaseValue?: number | null;
  condition: string;
  location?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface AssetCustodyHistoryRow {
  id: string;
  assetId: string;
  companyId?: string;
  employeeId?: string | null;
  action: string;
  actionDate: string;
  notes?: string | null;
  createdAt: string;
}

function isMissingRpcOrTableError(
  error: { message?: string; code?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const errCode = String(error.code ?? "");
  const errMsg = String(error.message ?? "");
  // Never bypass authorization (42501) or validation (22023) errors
  if (errCode === "42501" || errCode === "22023") return false;
  return (
    errCode === "PGRST202" ||
    errCode === "42883" ||
    errCode === "PGRST205" ||
    errCode === "42P01" ||
    /could not find the (function|table)|schema cache|(function|relation) .* does not exist/i.test(
      errMsg,
    )
  );
}

function isMissingColumnError(
  error: { message?: string; code?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const errCode = String(error.code ?? "");
  const errMsg = String(error.message ?? "");
  if (errCode === "42501" || errCode === "22023") return false;
  return (
    errCode === "PGRST204" ||
    errCode === "42703" ||
    /could not find.*column|column .* does not exist/i.test(errMsg)
  );
}

function mapAssetRow(row: Record<string, unknown>): AssetRow {
  return {
    id: row.id as string,
    companyId: row.company_id as string | undefined,
    assetTag: row.asset_tag as string,
    nameAr: row.name_ar as string,
    nameEn: row.name_en as string,
    category: (row.category as AssetRow["category"]) || "other",
    serialNumber: row.serial_number as string,
    lifecycleState: (row.lifecycle_state as AssetRow["lifecycleState"]) || "available",
    status: (row.status as string) || "available",
    assignedToEmployeeId: row.assigned_to_employee_id as string | null,
    assignedToEmployeeName: row.assigned_to_employee_name as string | null,
    assignedDate: row.assigned_date as string | null,
    acquisitionDate: row.acquisition_date as string | null,
    purchaseValue: row.purchase_value != null ? Number(row.purchase_value) : null,
    condition: (row.condition as string) || "good",
    location: row.location as string | null,
    notes: row.notes as string | null,
    createdAt: row.created_at as string,
  };
}

export function useAssets(companyId?: string) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.assets.all,
    queryFn: async (): Promise<AssetRow[]> => {
      if (!isLive) return [];
      const q = (supabase as any)
        .from("hardware_assets")
        .select("*")
        .order("created_at", { ascending: false });
      const { data, error } = companyId ? await q.eq("company_id", companyId) : await q;
      if (error) {
        if (companyId && isMissingColumnError(error)) {
          const fallbackRes = await supabase
            .from("hardware_assets")
            .select("*")
            .order("created_at", { ascending: false });
          if (fallbackRes.error) throw new Error(fallbackRes.error.message);
          return (fallbackRes.data || []).map((r) =>
            mapAssetRow(r as unknown as Record<string, unknown>),
          );
        }
        throw new Error(error.message);
      }
      return (data || []).map(mapAssetRow);
    },
    enabled: isLive,
  });
}

export function useAssetCustodyHistory(assetId?: string) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: [...queryKeys.assets.all, "custody", assetId || "all"],
    queryFn: async (): Promise<AssetCustodyHistoryRow[]> => {
      if (!isLive || !assetId) return [];
      const { data, error } = await (supabase as any)
        .from("asset_custody_history")
        .select("*")
        .eq("asset_id", assetId)
        .order("created_at", { ascending: false });
      if (error) {
        if (isMissingRpcOrTableError(error)) {
          const { data: assignments, error: assignErr } = await supabase
            .from("asset_assignments")
            .select("*")
            .eq("asset_id", assetId)
            .order("assigned_at", { ascending: false });
          if (assignErr) throw new Error(assignErr.message);

          const history: AssetCustodyHistoryRow[] = [];
          for (const row of assignments ?? []) {
            if (row.returned_at) {
              history.push({
                id: `${row.id}-return`,
                assetId: row.asset_id || assetId,
                employeeId: row.employee_id,
                action: "returned",
                actionDate: row.returned_at.slice(0, 10),
                notes: row.condition_on_return
                  ? `استرجاع عهدة (${row.condition_on_return})`
                  : "استرجاع عهدة",
                createdAt: row.returned_at,
              });
            }
            history.push({
              id: row.id,
              assetId: row.asset_id || assetId,
              employeeId: row.employee_id,
              action: "assigned",
              actionDate: row.assigned_at.slice(0, 10),
              notes: row.condition_on_assign
                ? `تسليم عهدة (${row.condition_on_assign})`
                : "تسليم عهدة",
              createdAt: row.assigned_at,
            });
          }
          return history;
        }
        throw new Error(error.message);
      }
      return (data || []).map((r: Record<string, unknown>) => ({
        id: r.id as string,
        assetId: r.asset_id as string,
        companyId: r.company_id as string | undefined,
        employeeId: r.employee_id as string | null,
        action: r.action as string,
        actionDate: r.action_date as string,
        notes: r.notes as string | null,
        createdAt: r.created_at as string,
      }));
    },
    enabled: isLive && Boolean(assetId),
  });
}

export function useAssetMutationBundle() {
  const queryClient = useQueryClient();

  const createAssetAtomic = useMutation({
    mutationFn: async (params: {
      companyId: string;
      nameAr: string;
      nameEn?: string;
      category: string;
      serialNumber: string;
      assetTag: string;
      acquisitionDate?: string;
      purchaseValue?: number;
      condition?: string;
      location?: string;
      notes?: string;
    }) => {
      const { data, error } = await (supabase as any).rpc("create_asset_atomic", {
        p_company_id: params.companyId,
        p_name_ar: params.nameAr,
        p_name_en: params.nameEn || params.nameAr,
        p_category: params.category,
        p_serial_number: params.serialNumber,
        p_asset_tag: params.assetTag,
        p_acquisition_date: params.acquisitionDate ?? null,
        p_purchase_value: params.purchaseValue ?? null,
        p_condition: params.condition ?? "good",
        p_location: params.location ?? null,
        p_notes: params.notes ?? null,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) {
          throw new Error(error.message);
        }

        const { data: authData, error: authErr } = await supabase.auth.getUser();
        const userId = authData.user?.id;
        if (authErr || !userId) {
          throw new Error("Authentication required");
        }

        const trimmedSerial = params.serialNumber?.trim();
        const trimmedTag = params.assetTag?.trim();
        if (!trimmedSerial) throw new Error("Serial number is required");
        if (!trimmedTag) throw new Error("Asset tag is required");

        let insertRes = await (supabase as any)
          .from("hardware_assets")
          .insert({
            company_id: params.companyId,
            name_ar: params.nameAr,
            name_en: params.nameEn || params.nameAr,
            category: params.category,
            serial_number: trimmedSerial,
            asset_tag: trimmedTag,
            acquisition_date: params.acquisitionDate ?? null,
            purchase_value: params.purchaseValue ?? null,
            condition: params.condition ?? "good",
            location: params.location ?? null,
            notes: params.notes ?? null,
            lifecycle_state: "available",
            status: "available",
          })
          .select("id, asset_tag")
          .single();

        if (insertRes.error && isMissingColumnError(insertRes.error)) {
          insertRes = await supabase
            .from("hardware_assets")
            .insert({
              name: params.nameAr,
              name_ar: params.nameAr,
              name_en: params.nameEn || params.nameAr,
              category: params.category,
              serial_number: trimmedSerial,
              asset_tag: trimmedTag,
              status: "available",
            })
            .select("id, asset_tag")
            .single();
        }

        if (insertRes.error) throw new Error(insertRes.error.message);

        const histRes = await (supabase as any).from("asset_custody_history").insert({
          asset_id: insertRes.data.id,
          company_id: params.companyId,
          action: "registered",
          performed_by: userId,
          notes: "تسجيل أصل جديد في النظام",
        });
        if (histRes.error && !isMissingRpcOrTableError(histRes.error)) {
          throw new Error(histRes.error.message);
        }

        return { ok: true, id: insertRes.data.id, asset_tag: insertRes.data.asset_tag || trimmedTag };
      }
      const firstVal = data && typeof data === "object" ? Object.values(data as object)[0] : data;
      return typeof firstVal === "object" ? firstVal : data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all });
    },
  });

  const assignAssetAtomic = useMutation({
    mutationFn: async (params: { assetId: string; employeeId: string; condition?: string }) => {
      const { data, error } = await (supabase as any).rpc("assign_asset_atomic", {
        p_asset_id: params.assetId,
        p_employee_id: params.employeeId,
        p_condition: params.condition ?? "good",
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) {
          throw new Error(error.message);
        }

        const { data: authData, error: authErr } = await supabase.auth.getUser();
        const userId = authData.user?.id;
        if (authErr || !userId) {
          throw new Error("Authentication required");
        }

        const { data: assetRow, error: assetErr } = await (supabase as any)
          .from("hardware_assets")
          .select("*")
          .eq("id", params.assetId)
          .maybeSingle();

        if (assetErr) throw new Error(assetErr.message);
        if (!assetRow) throw new Error("Asset not found");
        if (
          (assetRow.lifecycle_state && assetRow.lifecycle_state !== "available") ||
          assetRow.status !== "available" ||
          assetRow.assigned_to_employee_id
        ) {
          throw new Error("Asset already assigned");
        }

        const { data: empRow } = await supabase
          .from("employees")
          .select("full_name, first_name_ar, last_name_ar")
          .eq("id", params.employeeId)
          .maybeSingle();
        const empName =
          empRow?.full_name ||
          `${empRow?.first_name_ar ?? ""} ${empRow?.last_name_ar ?? ""}`.trim() ||
          "موظف";
        const today = new Date().toISOString().slice(0, 10);

        let updRes = await (supabase as any)
          .from("hardware_assets")
          .update({
            lifecycle_state: "assigned",
            status: "assigned",
            assigned_to_employee_id: params.employeeId,
            assigned_to_employee_name: empName,
            assigned_date: today,
            condition: params.condition ?? assetRow.condition ?? "good",
          })
          .eq("id", params.assetId);

        if (updRes.error && isMissingColumnError(updRes.error)) {
          updRes = await supabase
            .from("hardware_assets")
            .update({
              status: "assigned",
              assigned_to_employee_id: params.employeeId,
              assigned_to: params.employeeId,
              assigned_date: today,
            })
            .eq("id", params.assetId);
        }
        if (updRes.error) throw new Error(updRes.error.message);

        const { error: assignErr } = await supabase.from("asset_assignments").insert({
          asset_id: params.assetId,
          employee_id: params.employeeId,
          assigned_by: userId,
          condition_on_assign: params.condition ?? "good",
        });
        if (assignErr) throw new Error(assignErr.message);

        const histRes = await (supabase as any).from("asset_custody_history").insert({
          asset_id: params.assetId,
          company_id: assetRow.company_id ?? null,
          employee_id: params.employeeId,
          action: "assigned",
          performed_by: userId,
          notes: "تسليم عهدة",
        });
        if (histRes.error && !isMissingRpcOrTableError(histRes.error)) {
          throw new Error(histRes.error.message);
        }

        return { ok: true, asset_id: params.assetId, employee_id: params.employeeId };
      }
      const firstVal = data && typeof data === "object" ? Object.values(data as object)[0] : data;
      return typeof firstVal === "object" ? firstVal : data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all });
    },
  });

  const returnAssetAtomic = useMutation({
    mutationFn: async (params: { assetId: string; condition?: string }) => {
      const { data, error } = await (supabase as any).rpc("return_asset_atomic", {
        p_asset_id: params.assetId,
        p_condition: params.condition ?? "good",
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) {
          throw new Error(error.message);
        }

        const { data: authData, error: authErr } = await supabase.auth.getUser();
        const userId = authData.user?.id;
        if (authErr || !userId) {
          throw new Error("Authentication required");
        }

        const { data: assetRow, error: assetErr } = await (supabase as any)
          .from("hardware_assets")
          .select("*")
          .eq("id", params.assetId)
          .maybeSingle();

        if (assetErr) throw new Error(assetErr.message);
        if (!assetRow) throw new Error("Asset not found");

        const prevEmpId = assetRow.assigned_to_employee_id ?? null;

        let updRes = await (supabase as any)
          .from("hardware_assets")
          .update({
            lifecycle_state: "available",
            status: "available",
            assigned_to_employee_id: null,
            assigned_to_employee_name: null,
            assigned_date: null,
            condition: params.condition ?? assetRow.condition ?? "good",
          })
          .eq("id", params.assetId);

        if (updRes.error && isMissingColumnError(updRes.error)) {
          updRes = await supabase
            .from("hardware_assets")
            .update({
              status: "available",
              assigned_to_employee_id: null,
              assigned_to: null,
              assigned_date: null,
            })
            .eq("id", params.assetId);
        }
        if (updRes.error) throw new Error(updRes.error.message);

        const { error: assignUpdErr } = await supabase
          .from("asset_assignments")
          .update({
            returned_at: new Date().toISOString(),
            condition_on_return: params.condition ?? "good",
          })
          .eq("asset_id", params.assetId)
          .is("returned_at", null);
        if (assignUpdErr) throw new Error(assignUpdErr.message);

        const histRes = await (supabase as any).from("asset_custody_history").insert({
          asset_id: params.assetId,
          company_id: assetRow.company_id ?? null,
          employee_id: prevEmpId,
          action: "returned",
          performed_by: userId,
          notes: "استرجاع عهدة",
        });
        if (histRes.error && !isMissingRpcOrTableError(histRes.error)) {
          throw new Error(histRes.error.message);
        }

        return { ok: true, asset_id: params.assetId };
      }
      const firstVal = data && typeof data === "object" ? Object.values(data as object)[0] : data;
      return typeof firstVal === "object" ? firstVal : data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.assets.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all });
    },
  });

  const checkAssetClearanceBlock = useMutation({
    mutationFn: async (params: { employeeId: string }) => {
      const { data, error } = await (supabase as any).rpc("check_asset_clearance_block", {
        p_employee_id: params.employeeId,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) {
          throw new Error(error.message);
        }

        const { data: authData, error: authErr } = await supabase.auth.getUser();
        if (authErr || !authData.user?.id) {
          throw new Error("Authentication required");
        }

        let countRes = await (supabase as any)
          .from("hardware_assets")
          .select("id", { count: "exact", head: true })
          .eq("assigned_to_employee_id", params.employeeId)
          .eq("lifecycle_state", "assigned");

        if (countRes.error && isMissingColumnError(countRes.error)) {
          countRes = await supabase
            .from("hardware_assets")
            .select("id", { count: "exact", head: true })
            .eq("assigned_to_employee_id", params.employeeId)
            .eq("status", "assigned");
        }

        if (countRes.error) throw new Error(countRes.error.message);
        const assignedCount = Number(countRes.count ?? 0);

        return {
          ok: true,
          employee_id: params.employeeId,
          assigned_asset_count: assignedCount,
          blocks_clearance: assignedCount > 0,
        };
      }
      const firstVal = data && typeof data === "object" ? Object.values(data as object)[0] : data;
      return typeof firstVal === "object" ? firstVal : data;
    },
  });

  return { createAssetAtomic, assignAssetAtomic, returnAssetAtomic, checkAssetClearanceBlock };
}
