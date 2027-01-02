import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { queryKeys } from "../query/query-keys";
import { useAuth } from "../auth/AuthContext";

export interface CompanyDocRow {
  id: string;
  companyId?: string;
  titleAr: string;
  titleEn: string;
  descriptionAr?: string | null;
  category: string;
  version: string;
  docState: "draft" | "published" | "superseded" | "archived";
  fileUrl: string;
  fileId?: string | null;
  fileSize?: string | null;
  visibilityScope: string;
  departmentId?: string | null;
  requiresAcknowledgment: boolean;
  acknowledgedCount: number;
  effectiveDate?: string | null;
  expiryDate?: string | null;
  approvedAt?: string | null;
  createdAt: string;
}

export interface EmployeeDocRow {
  id: string;
  employeeId: string;
  companyId?: string;
  type: string;
  titleAr: string;
  titleEn: string;
  documentNumber: string;
  issueDate?: string | null;
  expiryDate?: string | null;
  fileUrl: string;
  fileId?: string | null;
  fileSize?: string | null;
  status: string;
  confidentiality: string;
  visibility: string;
  issuingAuthority?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  rejectionReason?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface OfficialDocRefRow {
  id: string;
  companyId: string;
  docType: string;
  employeeId?: string | null;
  referenceNumber: string;
  issuedAt: string;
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

function mapCompanyDocRow(row: Record<string, unknown>): CompanyDocRow {
  return {
    id: row.id as string,
    companyId: row.company_id as string | undefined,
    titleAr: row.title_ar as string,
    titleEn: (row.title_en as string) || "",
    descriptionAr: (row.description_ar as string | null) ?? null,
    category: (row.category as string) || "policy",
    version: (row.version as string) || "v1.0",
    docState: (row.doc_state as CompanyDocRow["docState"]) || "draft",
    fileUrl: (row.file_url as string) || "",
    fileId: row.file_id as string | null,
    fileSize: row.file_size as string | null,
    visibilityScope: (row.visibility_scope as string) || "all",
    departmentId: (row.department_id as string | null) ?? null,
    requiresAcknowledgment: Boolean(row.requires_acknowledgment),
    acknowledgedCount: Number(row.acknowledged_count || 0),
    effectiveDate: row.effective_date as string | null,
    expiryDate: row.expiry_date as string | null,
    approvedAt: row.approved_at as string | null,
    createdAt: row.created_at as string,
  };
}

function mapEmployeeDocRow(row: Record<string, unknown>): EmployeeDocRow {
  return {
    id: row.id as string,
    employeeId: row.employee_id as string,
    companyId: row.company_id as string | undefined,
    type: (row.document_type || row.doc_type || "other") as string,
    titleAr: row.title_ar as string,
    titleEn: (row.title_en as string) || "",
    documentNumber: (row.document_number || row.doc_number || "") as string,
    issueDate: (row.issue_date || row.issued_at) as string | null,
    expiryDate: (row.expiry_date || row.expires_at) as string | null,
    fileUrl: (row.file_url as string) || "",
    fileId: row.file_id as string | null,
    fileSize: row.file_size as string | null,
    status: (row.status as string) || "valid",
    confidentiality: (row.confidentiality as string) || "confidential",
    visibility: (row.visibility as string) || "employee_visible",
    issuingAuthority: row.issuing_authority as string | null,
    verifiedBy: row.verified_by as string | null,
    verifiedAt: row.verified_at as string | null,
    rejectionReason: row.rejection_reason as string | null,
    notes: row.notes as string | null,
    createdAt: row.created_at as string,
  };
}

export function useCompanyDocs(companyId?: string) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.documents.company(),
    queryFn: async (): Promise<CompanyDocRow[]> => {
      if (!isLive) return [];
      const q = (supabase as any)
        .from("company_documents")
        .select("*")
        .not("doc_state", "eq", "archived")
        .order("created_at", { ascending: false });
      const { data, error } = companyId ? await q.eq("company_id", companyId) : await q;
      if (error) {
        if (isMissingColumnError(error)) {
          const fallbackRes = await supabase
            .from("company_documents")
            .select("*")
            .neq("status", "archived")
            .order("created_at", { ascending: false });
          if (fallbackRes.error) throw new Error(fallbackRes.error.message);
          return (fallbackRes.data || []).map((r) =>
            mapCompanyDocRow(r as unknown as Record<string, unknown>),
          );
        }
        throw new Error(error.message);
      }
      return (data || []).map(mapCompanyDocRow);
    },
    enabled: isLive,
  });
}

export function useEmployeeDocs(employeeId?: string) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: employeeId ? queryKeys.documents.employee(employeeId) : queryKeys.documents.employees(),
    queryFn: async (): Promise<EmployeeDocRow[]> => {
      if (!isLive) return [];
      const q = (supabase as any)
        .from("employee_documents")
        .select("*")
        .not("status", "eq", "archived")
        .order("created_at", { ascending: false });
      const { data, error } = employeeId ? await q.eq("employee_id", employeeId) : await q;
      if (error) throw new Error(error.message);
      return (data || []).map(mapEmployeeDocRow);
    },
    enabled: isLive,
  });
}

export function useMyDocumentAcknowledgements(employeeId?: string) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: [...queryKeys.documents.all, "my-acknowledgements", employeeId || "none"],
    queryFn: async (): Promise<string[]> => {
      if (!isLive || !employeeId) return [];
      const { data, error } = await supabase
        .from("document_acknowledgements")
        .select("document_id")
        .eq("employee_id", employeeId);
      if (error) throw new Error(error.message);
      return (data || []).map((row) => row.document_id);
    },
    enabled: isLive && Boolean(employeeId),
  });
}

export interface CreateCompanyCircularInput {
  companyId: string;
  titleAr: string;
  titleEn?: string;
  descriptionAr: string;
  version?: string;
  visibilityScope: "all" | "department" | "hr_only";
  departmentId?: string | null;
  requiresAcknowledgment: boolean;
  publishImmediately: boolean;
  effectiveDate?: string | null;
  expiryDate?: string | null;
  fileId?: string | null;
  fileUrl?: string | null;
  fileSize?: string | null;
}

export function useDocumentMutationBundle() {
  const queryClient = useQueryClient();

  const publishCompanyDoc = useMutation({
    mutationFn: async (params: { docId: string }) => {
      const { data, error } = await (supabase as any).rpc("publish_company_document_atomic", {
        p_doc_id: params.docId,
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

        const { data: existingDoc, error: fetchErr } = await (supabase as any)
          .from("company_documents")
          .select("*")
          .eq("id", params.docId)
          .maybeSingle();

        if (fetchErr) throw new Error(fetchErr.message);
        if (!existingDoc) throw new Error("Document not found");
        if (existingDoc.doc_state === "published") {
          throw new Error("Document is already published");
        }

        let updRes = await (supabase as any)
          .from("company_documents")
          .update({
            doc_state: "published",
            status: "active",
            approved_by: userId,
            approved_at: new Date().toISOString(),
          })
          .eq("id", params.docId);

        if (updRes.error && isMissingColumnError(updRes.error)) {
          updRes = await supabase
            .from("company_documents")
            .update({ status: "active" })
            .eq("id", params.docId);
        }

        if (updRes.error) throw new Error(updRes.error.message);
        return { ok: true, doc_id: params.docId, doc_state: "published" };
      }
      const firstVal = data && typeof data === "object" ? Object.values(data as object)[0] : data;
      return typeof firstVal === "object" ? firstVal : data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.documents.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all });
    },
  });

  const generateOfficialRef = useMutation({
    mutationFn: async (params: { companyId: string; docType: string; employeeId?: string }) => {
      const { data, error } = await (supabase as any).rpc("generate_official_document_reference", {
        p_company_id: params.companyId,
        p_doc_type: params.docType,
        p_employee_id: params.employeeId ?? null,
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

        const year = String(new Date().getFullYear());
        const prefix = `DOC-${year}-`;

        const existingRefsRes = await (supabase as any)
          .from("official_document_references")
          .select("reference_number")
          .eq("company_id", params.companyId)
          .like("reference_number", `${prefix}%`);

        if (!existingRefsRes.error) {
          const maxSeq = ((existingRefsRes.data ?? []) as Array<{ reference_number?: string }>).reduce(
            (max, row) => {
              const parts = String(row.reference_number ?? "").split("-");
              const parsed = Number.parseInt(parts[2] ?? "0", 10);
              return Number.isFinite(parsed) && parsed > max ? parsed : max;
            },
            0,
          );
          const nextSeq = maxSeq + 1;
          const refNumber = `${prefix}${String(nextSeq).padStart(6, "0")}`;

          const { error: insertRefErr } = await (supabase as any)
            .from("official_document_references")
            .insert({
              company_id: params.companyId,
              doc_type: params.docType,
              employee_id: params.employeeId ?? null,
              reference_number: refNumber,
              issued_by: userId,
            });
          if (insertRefErr) throw new Error(insertRefErr.message);

          return {
            ok: true,
            reference_number: refNumber,
            year,
            sequence: nextSeq,
          };
        }

        if (!isMissingRpcOrTableError(existingRefsRes.error)) {
          throw new Error(existingRefsRes.error.message);
        }

        const { data: auditRows, error: auditQueryErr } = await supabase
          .from("audit_events")
          .select("entity_id")
          .eq("entity_type", "official_document_reference")
          .like("entity_id", `${prefix}%`);

        if (auditQueryErr) throw new Error(auditQueryErr.message);
        const maxAuditSeq = (auditRows ?? []).reduce((max, row) => {
          const parts = String(row.entity_id ?? "").split("-");
          const parsed = Number.parseInt(parts[2] ?? "0", 10);
          return Number.isFinite(parsed) && parsed > max ? parsed : max;
        }, 0);
        const nextSeq = maxAuditSeq + 1;
        const refNumber = `${prefix}${String(nextSeq).padStart(6, "0")}`;

        const { error: auditInsertErr } = await supabase.from("audit_events").insert({
          action: "GENERATE_OFFICIAL_DOC_REF",
          actor_id: userId,
          actor_user_id: userId,
          entity_type: "official_document_reference",
          entity_id: refNumber,
          changes_summary: JSON.stringify({
            company_id: params.companyId,
            doc_type: params.docType,
            employee_id: params.employeeId ?? null,
          }),
        });
        if (auditInsertErr) throw new Error(auditInsertErr.message);

        return {
          ok: true,
          reference_number: refNumber,
          year,
          sequence: nextSeq,
        };
      }
      const firstVal = data && typeof data === "object" ? Object.values(data as object)[0] : data;
      return typeof firstVal === "object" ? firstVal : data;
    },
  });

  const acknowledgeCompanyDoc = useMutation({
    mutationFn: async (params: { documentId: string; employeeId: string; version?: string }) => {
      let res = await (supabase as any).from("document_acknowledgements").upsert(
        {
          document_id: params.documentId,
          employee_id: params.employeeId,
          document_version: params.version ?? null,
          acknowledged_at: new Date().toISOString(),
        },
        { onConflict: "document_id,employee_id", ignoreDuplicates: true },
      );
      if (res.error && isMissingColumnError(res.error)) {
        res = await supabase.from("document_acknowledgements").upsert(
          {
            document_id: params.documentId,
            employee_id: params.employeeId,
            acknowledged_at: new Date().toISOString(),
          },
          { onConflict: "document_id,employee_id", ignoreDuplicates: true },
        );
      }
      if (res.error) throw new Error(res.error.message);
      return { ok: true };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.documents.all });
    },
  });

  const createCompanyCircular = useMutation({
    mutationFn: async (input: CreateCompanyCircularInput): Promise<CompanyDocRow> => {
      const { data: authData, error: authErr } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (authErr || !userId) {
        throw new Error("Authentication required");
      }

      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const isPublished = input.publishImmediately;

      const payload: Record<string, unknown> = {
        company_id: input.companyId,
        title_ar: input.titleAr.trim(),
        title_en: (input.titleEn || input.titleAr).trim(),
        description_ar: input.descriptionAr.trim() || null,
        category: "announcement",
        version: input.version?.trim() || "v1.0",
        visibility_scope: input.visibilityScope,
        department_id: input.visibilityScope === "department" ? input.departmentId || null : null,
        requires_acknowledgment: input.requiresAcknowledgment,
        doc_state: isPublished ? "published" : "draft",
        status: isPublished ? "active" : "draft",
        effective_date: input.effectiveDate || todayIso,
        expiry_date: input.expiryDate || null,
        file_id: input.fileId || null,
        file_url: input.fileUrl || "",
        file_size: input.fileSize || null,
        approved_by: isPublished ? userId : null,
        approved_at: isPublished ? nowIso : null,
      };

      const { data, error } = await (supabase as any)
        .from("company_documents")
        .insert(payload)
        .select("*")
        .single();

      if (error) {
        throw new Error(error.message || "تعذر حفظ التعميم الإداري");
      }
      return mapCompanyDocRow(data as Record<string, unknown>);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.documents.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all });
    },
  });

  return { publishCompanyDoc, generateOfficialRef, acknowledgeCompanyDoc, createCompanyCircular };
}
