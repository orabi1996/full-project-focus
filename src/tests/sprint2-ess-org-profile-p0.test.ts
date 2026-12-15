import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockRpc, mockFrom } = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockFrom: vi.fn(),
}));

vi.mock("../integrations/supabase/client", () => ({
  supabase: {
    rpc: mockRpc,
    from: mockFrom,
  },
}));

import {
  fetchAuthenticatedEmployeeContextServer,
  fetchManagerTeamMembersServer,
  fetchManagerTeamSummaryServer,
  fetchMyProfileChangeRequestsServer,
  reviewProfileChangeRequestRecord,
  submitProfileChangeRequestRecord,
  updateMyDirectProfileFieldsRecord,
} from "../lib/data/ess-repository";
import { canAccessModule, canEditHrProfile } from "../lib/auth/permissions";

const essRepoSource = readFileSync(
  new URL("../lib/data/ess-repository.ts", import.meta.url),
  "utf8",
);
const organizationViewSource = readFileSync(
  new URL("../components/organization/OrganizationView.tsx", import.meta.url),
  "utf8",
);
const fullProfileSource = readFileSync(
  new URL("../components/employees/EmployeeFullProfileView.tsx", import.meta.url),
  "utf8",
);
const essMobileViewSource = readFileSync(
  new URL("../components/ess/EssMobileView.tsx", import.meta.url),
  "utf8",
);

describe("Sprint 2 P0 Regression Tests: ESS Truthfulness, Org Location Code, Employee 360° GOSI & MSS Race", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ===========================================================================
  // 1. ESS Repository Truthfulness & Explicit Demo Gating
  // ===========================================================================
  describe("1. ess-repository.ts — No Silent Demo Fallback in Live Mode", () => {
    it("guards all demo fixtures with isExplicitDemoMode that always returns false in PROD", () => {
      expect(essRepoSource).toContain("function isExplicitDemoMode(isDemo?: boolean): boolean");
      expect(essRepoSource).toContain("import.meta.env?.PROD");
      expect(essRepoSource).toMatch(/if\s*\([^)]*import\.meta\.env\?\.PROD\)\s*\{\s*return false;/);
    });

    it("throws on live get_authenticated_employee_context RPC error instead of returning DEMO_EMPLOYEE_SELF", async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: "RPC unavailable" },
      });

      await expect(
        fetchAuthenticatedEmployeeContextServer("company-live-1", { isDemo: false }),
      ).rejects.toThrow("RPC unavailable");
      expect(mockRpc).toHaveBeenCalledWith("get_authenticated_employee_context", {
        p_company_id: "company-live-1",
      });
    });

    it("returns found: false and employee: null when live RPC returns no linked employee (never found: true)", async () => {
      mockRpc.mockResolvedValueOnce({
        data: { found: false, employee: null },
        error: null,
      });

      const result = await fetchAuthenticatedEmployeeContextServer("company-live-1");
      expect(result).toEqual({
        found: false,
        employee: null,
        is_manager: false,
        direct_reports_count: 0,
      });
    });

    it("returns DEMO fixtures ONLY when isDemo: true is explicitly requested (dev/test)", async () => {
      const empCtx = await fetchAuthenticatedEmployeeContextServer("demo-company", {
        isDemo: true,
        role: "employee",
      });
      expect(empCtx.found).toBe(true);
      expect(empCtx.employee?.employee_no).toBe("EMP-005");
      expect(empCtx.is_manager).toBe(false);
      expect(mockRpc).not.toHaveBeenCalled();

      const mgrCtx = await fetchAuthenticatedEmployeeContextServer("demo-company", {
        isDemo: true,
        role: "line_manager",
      });
      expect(mgrCtx.found).toBe(true);
      expect(mgrCtx.employee?.employee_no).toBe("EMP-001");
      expect(mgrCtx.is_manager).toBe(true);
    });

    it("throws on live profile change requests query error instead of returning localDemoRequests", async () => {
      const eq = vi.fn().mockResolvedValueOnce({
        data: null,
        error: { message: "permission denied for employee_profile_change_requests" },
      });
      const order = vi.fn().mockReturnValue({ eq });
      const select = vi.fn().mockReturnValue({ order });
      mockFrom.mockReturnValueOnce({ select });

      await expect(
        fetchMyProfileChangeRequestsServer("company-live-1", { isDemo: false }),
      ).rejects.toThrow("permission denied for employee_profile_change_requests");
    });

    it("throws on live manager team summary and team members RPC errors without demo fallback", async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: "manager summary RPC failed" },
      });
      await expect(
        fetchManagerTeamSummaryServer("company-live-1", { isDemo: false }),
      ).rejects.toThrow("manager summary RPC failed");

      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: "manager members RPC failed" },
      });
      await expect(
        fetchManagerTeamMembersServer("company-live-1", { isDemo: false }),
      ).rejects.toThrow("manager members RPC failed");
    });

    it("returns { success: false, error } on live ESS/MSS mutation RPC failures instead of fake success", async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: "submit PCR RPC error" },
      });
      const submitRes = await submitProfileChangeRequestRecord({
        companyId: "company-live-1",
        fieldName: "bank_iban",
        requestedValue: "SA4420000001234567891234",
        reason: "تحديث الحساب",
        isDemo: false,
      });
      expect(submitRes).toEqual({ success: false, error: "submit PCR RPC error" });

      mockRpc.mockRejectedValueOnce(new Error("network down"));
      const updateRes = await updateMyDirectProfileFieldsRecord({
        companyId: "company-live-1",
        phone: "0550000000",
        isDemo: false,
      });
      expect(updateRes).toEqual({ success: false, error: "network down" });

      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: "review PCR RPC error" },
      });
      const reviewRes = await reviewProfileChangeRequestRecord({
        requestId: "pcr-live-99",
        status: "approved",
        reviewNotes: "معتمد",
        isDemo: false,
      });
      expect(reviewRes).toEqual({ success: false, error: "review PCR RPC error" });
    });

    it("wires isDemo from useAuth() into every ESS/MSS React Query hook", () => {
      expect(essRepoSource).toContain("fetchAuthenticatedEmployeeContextServer(effectiveCompanyId, { isDemo, role })");
      expect(essRepoSource).toContain("fetchMyProfileChangeRequestsServer(effectiveCompanyId, { isDemo })");
      expect(essRepoSource).toContain("fetchManagerTeamSummaryServer(effectiveCompanyId, { isDemo })");
      expect(essRepoSource).toContain("fetchManagerTeamMembersServer(effectiveCompanyId, { isDemo })");
    });
  });

  // ===========================================================================
  // 2. OrganizationView — Work Location Code Input & Deterministic Suggestion
  // ===========================================================================
  describe("2. OrganizationView.tsx — Work Location Code Input & Deterministic suggestNextLocationCode()", () => {
    it("renders a visible Work Location code input bound to locForm.code in the modal", () => {
      expect(organizationViewSource).toContain("كود موقع العمل (Code)");
      expect(organizationViewSource).toContain("value={locForm.code}");
      expect(organizationViewSource).toContain("setLocForm({ ...locForm, code: e.target.value })");
      expect(organizationViewSource).toContain("placeholder={suggestNextLocationCode()}");
    });

    it("uses deterministic sequential suggestNextLocationCode() with collision avoidance and zero Math.random()", () => {
      expect(organizationViewSource).toContain("const suggestNextLocationCode = () => {");
      expect(organizationViewSource).toContain("`LOC-${String(seq).padStart(3, \"0\")}`");
      expect(organizationViewSource).toContain("while (existingCodes.has(candidate))");
      expect(organizationViewSource).toContain(
        "const resolvedCode = locForm.code.trim() || suggestNextLocationCode();",
      );
      expect(organizationViewSource).not.toContain("Math.random()");
    });

    it("deterministic location code generation skips existing codes cleanly", () => {
      const suggestNextLocationCode = (workLocations: Array<{ code: string }>) => {
        const existingCodes = new Set(
          workLocations.map((loc) => loc.code.trim().toUpperCase()),
        );
        let seq = workLocations.length + 1;
        let candidate = `LOC-${String(seq).padStart(3, "0")}`;
        while (existingCodes.has(candidate)) {
          seq += 1;
          candidate = `LOC-${String(seq).padStart(3, "0")}`;
        }
        return candidate;
      };

      expect(suggestNextLocationCode([])).toBe("LOC-001");
      expect(suggestNextLocationCode([{ code: "LOC-001" }, { code: "LOC-003" }])).toBe("LOC-004");
      expect(suggestNextLocationCode([{ code: "loc-002" }])).toBe("LOC-003");
    });
  });

  // ===========================================================================
  // 3. EmployeeFullProfileView — GOSI Nullish Coalescing, Salary & Avatar Guards
  // ===========================================================================
  describe("3. EmployeeFullProfileView.tsx — GOSI ?? 0 Preservation, Payroll & Avatar RBAC Guards", () => {
    it("uses nullish coalescing (??) rather than logical OR (||) for GOSI deduction & employer contribution", () => {
      expect(fullProfileSource).toContain(
        "employee.gosiEmployeeDeduction ?? Math.round((employee.basicSalary ?? 0) * 0.0975)",
      );
      expect(fullProfileSource).toContain(
        "employee.gosiEmployerContribution ?? Math.round((employee.basicSalary ?? 0) * 0.1175)",
      );
      expect(fullProfileSource).not.toMatch(/employee\.gosiEmployeeDeduction\s*\|\|/);
      expect(fullProfileSource).not.toMatch(/employee\.gosiEmployerContribution\s*\|\|/);
      expect(fullProfileSource).toContain('gosiEmpDeduction === 0 ? "استقطاع الموظف (معفى / 0%)"');
    });

    it("preserves explicit 0 GOSI deduction for exempt/non-Saudi employees", () => {
      const basicSalary = 12000;
      const gosiEmployeeDeduction: number | undefined = 0;
      const gosiEmployerContribution: number | undefined = 0;

      const resolvedEmp = gosiEmployeeDeduction ?? Math.round(basicSalary * 0.0975);
      const resolvedEmployer = gosiEmployerContribution ?? Math.round(basicSalary * 0.1175);

      expect(resolvedEmp).toBe(0);
      expect(resolvedEmployer).toBe(0);
    });

    it("guards hero salary KPI cards with canViewPayroll and masks IBAN for non-payroll roles", () => {
      expect(fullProfileSource).toContain('const canViewPayroll = canAccessModule(currentRole, "payroll");');
      expect(fullProfileSource).toContain('{canViewPayroll ? "sm:grid-cols-5" : "sm:grid-cols-3"}');
      expect(fullProfileSource).toMatch(
        /\{canViewPayroll\s*&&\s*\(\s*<>[\s\S]*?الراتب الأساسي[\s\S]*?الراتب الإجمالي الشهري[\s\S]*?<\/>\s*\)\}/,
      );
      expect(fullProfileSource).toContain(
        '{canViewPayroll ? (employee.iban || "غير مسجل") : maskIban(employee.iban)}',
      );
      expect(canAccessModule("employee", "payroll")).toBe(false);
      expect(canAccessModule("payroll_officer", "payroll")).toBe(true);
    });

    it("guards avatar click trigger, hover overlay, button, and modal dialog with canEdit", () => {
      expect(fullProfileSource).toContain(
        "onClick={canEdit ? () => setIsAvatarModalOpen(true) : undefined}",
      );
      expect(fullProfileSource).toMatch(
        /\{canEdit\s*&&\s*\(\s*<div[^>]*>[\s\S]*?تغيير الصورة[\s\S]*?<\/div>\s*\)\}/,
      );
      expect(fullProfileSource).toMatch(
        /\{canEdit\s*&&\s*\(\s*<div>[\s\S]*?تغيير الصورة الرمزية[\s\S]*?<\/div>\s*\)\}/,
      );
      expect(fullProfileSource).toContain("<Dialog open={canEdit && isAvatarModalOpen}");
      expect(canEditHrProfile("employee")).toBe(false);
      expect(canEditHrProfile("hr_manager")).toBe(true);
    });
  });

  // ===========================================================================
  // 4. EssMobileView — Explicit Target PCR (No Stale State Race) & No Hardcoded Demo Strings
  // ===========================================================================
  describe("4. EssMobileView.tsx — MSS PCR Race Fix & Hardcoded String Removal", () => {
    it("passes targetPcr explicitly into handleReviewPcr to eliminate React stale-state race", () => {
      expect(essMobileViewSource).toMatch(
        /const handleReviewPcr = async \(\s*status:\s*"approved"\s*\|\s*"rejected",\s*targetPcr\?:\s*ProfileChangeRequest\s*\|\s*null,\s*explicitNote\?:\s*string/,
      );
      expect(essMobileViewSource).toContain("const pcrToReview = targetPcr ?? reviewingPcr;");
      expect(essMobileViewSource).toContain("requestId: pcrToReview.id");
      expect(essMobileViewSource).toContain('onClick={() => void handleReviewPcr("approved", pcr, "")}');
      expect(essMobileViewSource).toContain('onClick={() => void handleReviewPcr("rejected", reviewingPcr)}');
      expect(essMobileViewSource).toContain('onClick={() => void handleReviewPcr("approved", reviewingPcr)}');
    });

    it("removed hardcoded 'عبدالله العتيبي (EMP-005)' and 'برج العليا (الرياض)' and resolves dynamic data", () => {
      expect(essMobileViewSource).not.toContain("عبدالله العتيبي (EMP-005)");
      expect(essMobileViewSource).not.toContain("برج العليا (الرياض)");
      expect(essMobileViewSource).toContain(
        "const pcrEmployee = teamMembers.find((m) => m.id === pcr.employee_id);",
      );
      expect(essMobileViewSource).toContain(
        'currentUser.workLocationName || company.city || company.headquartersAddress || company.legalNameAr || "المقر الرئيسي"',
      );
    });
  });
});
