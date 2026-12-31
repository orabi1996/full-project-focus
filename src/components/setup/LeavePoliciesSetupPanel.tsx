import React, { useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
import { useLeaveTypes, useLeaveMutations } from "../../lib/domains/leaves";
import { BulkLeaveBalanceInitModal } from "../leaves/BulkLeaveBalanceInitModal";
import { useEmployeeDirectory } from "../../lib/domains/employees";
import { useBootstrapData } from "../../lib/domains/bootstrap/use-bootstrap";
import { normalizeLeaveTypeName } from "../../lib/data/operational-repository";
import {
  CalendarCheck,
  Plus,
  ShieldCheck,
  Sliders,
  TrendingUp,
  RotateCcw,
  ArrowLeft,
  Search,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  Loader2,
  PackageCheck,
  Palette,
  FileText,
  Clock,
  Scale,
  Paperclip,
  UserCheck,
  Check,
  Pencil,
  Trash2,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import {
  getCompanyYear,
  isValidTimezone,
} from "../../lib/utils/timezone-dates";
import type { EmployeeDirectoryItem, LeaveTypePolicy } from "../../types";

interface QuickLeavePreset {
  key: string;
  nameAr: string;
  nameEn: string;
  badgeLabel: string;
  subtitleAr: string;
  maxDaysPerYear: number;
  isPaid: boolean;
  color: string;
  deductFromWorkingDaysOnly: boolean;
  allowHalfDay: boolean;
  allowNegativeBalance: boolean;
  requiresAttachment: boolean;
  accrualMethod: "yearly_frontloaded" | "monthly_accrual" | "contract_anniversary";
  carryoverLimitDays: number;
  carryoverExpiryMonths: number;
}

const LEAVE_QUICK_PRESETS: readonly QuickLeavePreset[] = [
  {
    key: "annual_21",
    nameAr: "إجازة سنوية قياسية",
    nameEn: "Standard Annual Leave",
    badgeLabel: "21 يوماً",
    subtitleAr: "مدفوعة الأجر • خصم أيام العمل • ترحيل حتى 10 أيام",
    maxDaysPerYear: 21,
    isPaid: true,
    color: "#059669",
    deductFromWorkingDaysOnly: true,
    allowHalfDay: true,
    allowNegativeBalance: false,
    requiresAttachment: false,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 10,
    carryoverExpiryMonths: 6,
  },
  {
    key: "annual_30",
    nameAr: "إجازة سنوية متقدمة",
    nameEn: "Senior Annual Leave (5+ Years)",
    badgeLabel: "30 يوماً",
    subtitleAr: "مدفوعة الأجر • لمن أمضى 5 سنوات • ترحيل حتى 15 يوماً",
    maxDaysPerYear: 30,
    isPaid: true,
    color: "#004BCE",
    deductFromWorkingDaysOnly: true,
    allowHalfDay: true,
    allowNegativeBalance: false,
    requiresAttachment: false,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 15,
    carryoverExpiryMonths: 6,
  },
  {
    key: "sick_30",
    nameAr: "إجازة مرضية",
    nameEn: "Sick Leave",
    badgeLabel: "30 يوماً",
    subtitleAr: "مدفوعة الأجر • مرفق تقرير طبي إلزامي",
    maxDaysPerYear: 30,
    isPaid: true,
    color: "#d97706",
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
  },
  {
    key: "maternity_84",
    nameAr: "إجازة أمومة/وضع",
    nameEn: "Maternity Leave (12 Weeks)",
    badgeLabel: "84 يوماً — نظام العمل 2026",
    subtitleAr: "12 أسبوعاً بأجر كامل • مرفق طبي إلزامي",
    maxDaysPerYear: 84,
    isPaid: true,
    color: "#7c3aed",
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
  },
  {
    key: "marriage_5",
    nameAr: "إجازة زواج",
    nameEn: "Marriage Leave",
    badgeLabel: "5 أيام — المادة 113",
    subtitleAr: "مدفوعة الأجر • تقويمية • مرفق عقد زواج إلزامي • ترحيل 0",
    maxDaysPerYear: 5,
    isPaid: true,
    color: "#db2777",
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
  },
  {
    key: "bereavement_5",
    nameAr: "إجازة وفاة",
    nameEn: "Bereavement Leave",
    badgeLabel: "5 أيام — المادة 113",
    subtitleAr: "مدفوعة الأجر • تقويمية • مرفق شهادة وفاة إلزامي • ترحيل 0",
    maxDaysPerYear: 5,
    isPaid: true,
    color: "#475569",
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
  },
  {
    key: "paternity_3",
    nameAr: "إجازة أبوة",
    nameEn: "Paternity Leave",
    badgeLabel: "3 أيام — المادة 113",
    subtitleAr: "مدفوعة الأجر • تقويمية • مرفق شهادة ميلاد إلزامي • ترحيل 0",
    maxDaysPerYear: 3,
    isPaid: true,
    color: "#0891b2",
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
  },
  {
    key: "hajj_10",
    nameAr: "إجازة أداء فريضة الحج",
    nameEn: "Hajj Leave",
    badgeLabel: "10 أيام — المادة 114",
    subtitleAr: "مدفوعة الأجر • تقويمية • مرفق تصريح حج إلزامي • ترحيل 0",
    maxDaysPerYear: 10,
    isPaid: true,
    color: "#0d9488",
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
  },
  {
    key: "unpaid_30",
    nameAr: "إجازة بدون أجر",
    nameEn: "Unpaid Leave",
    badgeLabel: "30 يوماً — غير مدفوعة",
    subtitleAr: "غير مدفوعة الأجر • تقويمية • ترحيل 0 • بموافقة المنشأة",
    maxDaysPerYear: 30,
    isPaid: false,
    color: "#64748b",
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: false,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
  },
] as const;

const CORE_SAUDI_PRESET_KEYS = [
  "annual_21",
  "sick_30",
  "marriage_5",
  "bereavement_5",
  "maternity_84",
] as const;

const isCoreSaudiPreset = (key: string): boolean =>
  (CORE_SAUDI_PRESET_KEYS as readonly string[]).includes(key);

const LEAVE_COLOR_PALETTE = [
  { hex: "#004BCE", label: "أزرق ملكي" },
  { hex: "#059669", label: "أخضر زمردي" },
  { hex: "#d97706", label: "كهرماني" },
  { hex: "#7c3aed", label: "بنفسجي" },
  { hex: "#db2777", label: "وردي" },
  { hex: "#0891b2", label: "سماوي" },
  { hex: "#0d9488", label: "تركوازي" },
  { hex: "#475569", label: "رمادي داكن" },
  { hex: "#dc2626", label: "أحمر" },
] as const;

export const LeavePoliciesSetupPanel: React.FC = () => {
  const navigate = useNavigate();
  const { currentRole, company: appCompany } = useApp();
  const { company: bootstrapCompany } = useBootstrapData();
  const company = bootstrapCompany || appCompany;

  const canManage = canManageModule(currentRole, "leaves");

  // Timezone check
  const companyTz = company?.timezone;
  const hasValidTimezone = isValidTimezone(companyTz);
  const currentYear = getCompanyYear(companyTz);

  const { leaveTypes } = useLeaveTypes();
  const {
    addLeaveType,
    updateLeaveType,
    archiveLeaveType,
    deduplicateLeaveTypes,
    adjustLeaveBalance,
    initializeLeaveBalances,
    accrueLeaveBalances,
    carryoverLeaveBalances,
    expireCarryoverBalances,
  } = useLeaveMutations();

  // Synchronous action lock preventing rapid double-click duplicate submissions
  const actionLockRef = useRef(false);
  const [locallyActivatedNames, setLocallyActivatedNames] = useState<Set<string>>(() => new Set());

  // Add / Edit Type Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isBulkInitModalOpen, setIsBulkInitModalOpen] = useState(false);
  const [editingLeaveType, setEditingLeaveType] = useState<LeaveTypePolicy | null>(null);
  const [archivingTarget, setArchivingTarget] = useState<LeaveTypePolicy | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);
  const [isDeduplicating, setIsDeduplicating] = useState(false);
  const [typeNameAr, setTypeNameAr] = useState("");
  const [typeNameEn, setTypeNameEn] = useState("");
  const [typeColor, setTypeColor] = useState<string>("#004BCE");
  const [typeMaxDays, setTypeMaxDays] = useState<number | "">(30);
  const [typeIsPaid, setTypeIsPaid] = useState<boolean>(true);
  const [typeDeductWorkingDays, setTypeDeductWorkingDays] = useState<boolean>(true);
  const [typeAllowHalfDay, setTypeAllowHalfDay] = useState<boolean>(true);
  const [typeAllowNegative, setTypeAllowNegative] = useState<boolean>(false);
  const [typeRequiresAttachment, setTypeRequiresAttachment] = useState<boolean>(false);
  const [typeAccrualMethod, setTypeAccrualMethod] = useState<
    "yearly_frontloaded" | "monthly_accrual" | "contract_anniversary"
  >("yearly_frontloaded");
  const [typeCarryoverLimit, setTypeCarryoverLimit] = useState<number | "">(0);
  const [typeCarryoverExpiryMonths, setTypeCarryoverExpiryMonths] = useState<number | "">(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [creatingPresetKey, setCreatingPresetKey] = useState<string | null>(null);
  const [isBulkCreatingCore, setIsBulkCreatingCore] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{
    current: number;
    total: number;
    currentName: string;
  } | null>(null);

  const isLeavePresetExists = (preset: QuickLeavePreset) => {
    const normalizedPreset = normalizeLeaveTypeName(preset.nameAr);
    return (
      locallyActivatedNames.has(normalizedPreset) ||
      leaveTypes.some(
        (lt) => normalizeLeaveTypeName(lt.nameAr || "") === normalizedPreset,
      )
    );
  };

  const duplicateStats = useMemo(() => {
    const groups = new Map<string, { label: string; count: number }>();
    for (const lt of leaveTypes) {
      const key = normalizeLeaveTypeName(lt.nameAr || "");
      if (!key) continue;
      const entry = groups.get(key);
      if (entry) {
        entry.count += 1;
      } else {
        groups.set(key, { label: lt.nameAr.trim(), count: 1 });
      }
    }
    let duplicateCount = 0;
    const duplicateNames: string[] = [];
    for (const entry of groups.values()) {
      if (entry.count > 1) {
        duplicateCount += entry.count - 1;
        duplicateNames.push(`${entry.label} (×${entry.count})`);
      }
    }
    return { duplicateCount, duplicateNames };
  }, [leaveTypes]);

  const activePresetsCount = LEAVE_QUICK_PRESETS.filter((preset) =>
    isLeavePresetExists(preset),
  ).length;

  const missingCorePresets = LEAVE_QUICK_PRESETS.filter(
    (preset) => isCoreSaudiPreset(preset.key) && !isLeavePresetExists(preset),
  );

  const handleCreateQuickPreset = async (preset: QuickLeavePreset) => {
    if (
      actionLockRef.current ||
      isLeavePresetExists(preset) ||
      creatingPresetKey ||
      isBulkCreatingCore
    ) {
      return;
    }
    actionLockRef.current = true;
    setCreatingPresetKey(preset.key);
    try {
      const created = await addLeaveType({
        nameAr: preset.nameAr,
        nameEn: preset.nameEn,
        isPaid: preset.isPaid,
        maxDaysPerYear: preset.maxDaysPerYear,
        color: preset.color,
        deductFromWorkingDaysOnly: preset.deductFromWorkingDaysOnly,
        allowHalfDay: preset.allowHalfDay,
        allowNegativeBalance: preset.allowNegativeBalance,
        requiresAttachment: preset.requiresAttachment,
        accrualMethod: preset.accrualMethod,
        carryoverLimitDays: preset.carryoverLimitDays,
        carryoverExpiryMonths: preset.carryoverExpiryMonths,
        companyId: company?.id,
        jurisdiction: company?.country || undefined,
      });

      if (created) {
        const normalizedName = normalizeLeaveTypeName(preset.nameAr);
        setLocallyActivatedNames((prev) => {
          const next = new Set(prev);
          next.add(normalizedName);
          return next;
        });
        toast.success(
          `تمت إضافة سياسة «${preset.nameAr}» (${preset.maxDaysPerYear} يوماً) بنجاح`,
        );
      }
    } catch {
      toast.error(`تعذر إضافة قالب «${preset.nameAr}»`);
    } finally {
      actionLockRef.current = false;
      setCreatingPresetKey(null);
    }
  };

  const handleActivateCoreSaudiBundle = async () => {
    if (actionLockRef.current || isBulkCreatingCore || creatingPresetKey) return;
    if (missingCorePresets.length === 0) {
      toast.info("جميع سياسات الحزمة السعودية الأساسية مفعّلة مسبقاً");
      return;
    }

    actionLockRef.current = true;
    const targets = [...missingCorePresets];
    setIsBulkCreatingCore(true);
    let createdCount = 0;
    const failedNames: string[] = [];

    try {
      for (let idx = 0; idx < targets.length; idx += 1) {
        const preset = targets[idx];
        setBulkProgress({
          current: idx + 1,
          total: targets.length,
          currentName: preset.nameAr,
        });
        try {
          const created = await addLeaveType({
            nameAr: preset.nameAr,
            nameEn: preset.nameEn,
            isPaid: preset.isPaid,
            maxDaysPerYear: preset.maxDaysPerYear,
            color: preset.color,
            deductFromWorkingDaysOnly: preset.deductFromWorkingDaysOnly,
            allowHalfDay: preset.allowHalfDay,
            allowNegativeBalance: preset.allowNegativeBalance,
            requiresAttachment: preset.requiresAttachment,
            accrualMethod: preset.accrualMethod,
            carryoverLimitDays: preset.carryoverLimitDays,
            carryoverExpiryMonths: preset.carryoverExpiryMonths,
            companyId: company?.id,
            jurisdiction: company?.country || undefined,
          });
          if (created) {
            const normalizedName = normalizeLeaveTypeName(preset.nameAr);
            setLocallyActivatedNames((prev) => {
              const next = new Set(prev);
              next.add(normalizedName);
              return next;
            });
            createdCount += 1;
          } else {
            failedNames.push(preset.nameAr);
          }
        } catch {
          failedNames.push(preset.nameAr);
        }
      }

      if (failedNames.length === 0 && createdCount > 0) {
        toast.success(
          `تم تفعيل الحزمة السعودية الأساسية بنجاح — أُضيفت ${createdCount} سياسات نظامية`,
        );
      } else if (createdCount > 0 && failedNames.length > 0) {
        toast.warning(
          `أُضيفت ${createdCount} سياسات بنجاح، وتعذّرت إضافة: ${failedNames.join("، ")}`,
        );
      } else if (failedNames.length > 0) {
        toast.error("تعذّر تفعيل سياسات الحزمة السعودية الأساسية، يرجى المحاولة مجدداً");
      }
    } finally {
      actionLockRef.current = false;
      setIsBulkCreatingCore(false);
      setBulkProgress(null);
    }
  };

  const handleDeduplicateLeaveTypes = async () => {
    if (actionLockRef.current || isDeduplicating) return;
    actionLockRef.current = true;
    setIsDeduplicating(true);
    try {
      await deduplicateLeaveTypes(company?.id);
    } finally {
      actionLockRef.current = false;
      setIsDeduplicating(false);
    }
  };

  // Adjust Balance Modal State
  const [isAdjustBalanceOpen, setIsAdjustBalanceOpen] = useState(false);
  const [adjustEmpId, setAdjustEmpId] = useState("");
  const [adjustEmpSearch, setAdjustEmpSearch] = useState("");
  const [adjustTypeId, setAdjustTypeId] = useState("");
  const [adjustDays, setAdjustDays] = useState(1);
  const [adjustReason, setAdjustReason] = useState("");
  const [isAdjustingBalance, setIsAdjustingBalance] = useState(false);

  const { data: directoryData } = useEmployeeDirectory(
    {
      search: adjustEmpSearch.trim() || undefined,
      status: "active",
      pageSize: 50,
    },
    { enabled: canManage },
  );
  const filteredAdjustEmployees = directoryData?.items ?? [];

  const resetAddLeaveForm = () => {
    setTypeNameAr("");
    setTypeNameEn("");
    setTypeColor("#004BCE");
    setTypeMaxDays(30);
    setTypeIsPaid(true);
    setTypeDeductWorkingDays(true);
    setTypeAllowHalfDay(true);
    setTypeAllowNegative(false);
    setTypeRequiresAttachment(false);
    setTypeAccrualMethod("yearly_frontloaded");
    setTypeCarryoverLimit(0);
    setTypeCarryoverExpiryMonths(0);
  };

  const openCreateLeaveTypeModal = () => {
    setEditingLeaveType(null);
    resetAddLeaveForm();
    setIsAddModalOpen(true);
  };

  const openEditLeaveTypeModal = (lt: LeaveTypePolicy) => {
    setEditingLeaveType(lt);
    setTypeNameAr(lt.nameAr || "");
    setTypeNameEn(lt.nameEn || "");
    setTypeColor(lt.color || "#004BCE");
    setTypeMaxDays(lt.maxDaysPerYear ?? 0);
    setTypeIsPaid(Boolean(lt.isPaid));
    setTypeDeductWorkingDays(Boolean(lt.deductFromWorkingDaysOnly));
    setTypeAllowHalfDay(Boolean(lt.allowHalfDay));
    setTypeAllowNegative(Boolean(lt.allowNegativeBalance));
    setTypeRequiresAttachment(Boolean(lt.requiresAttachment));
    setTypeAccrualMethod(lt.accrualMethod || "yearly_frontloaded");
    setTypeCarryoverLimit(lt.carryoverLimitDays ?? 0);
    setTypeCarryoverExpiryMonths(lt.carryoverExpiryMonths ?? 0);
    setIsAddModalOpen(true);
  };

  const handleSaveLeaveType = async () => {
    if (actionLockRef.current || isSubmitting) return;
    if (!typeNameAr.trim()) {
      toast.error("يرجى إدخال اسم نوع الإجازة بالعربية");
      return;
    }
    if (typeMaxDays === "" || Number(typeMaxDays) < 0) {
      toast.error("يرجى تحديد الاستحقاق السنوي بالأيام (أكبر من أو يساوي صفر)");
      return;
    }
    if (typeCarryoverLimit === "" || Number(typeCarryoverLimit) < 0) {
      toast.error("يرجى تحديد الحد الأقصى لترحيل الأيام سنوياً");
      return;
    }
    if (typeCarryoverExpiryMonths === "" || Number(typeCarryoverExpiryMonths) < 0) {
      toast.error("يرجى تحديد مدة صلاحية الرصيد المرحل بالأشهر");
      return;
    }

    const normalizedInputName = normalizeLeaveTypeName(typeNameAr);
    const duplicateExists = leaveTypes.some(
      (lt) =>
        lt.id !== editingLeaveType?.id &&
        normalizeLeaveTypeName(lt.nameAr || "") === normalizedInputName,
    );
    if (duplicateExists) {
      toast.error("نوع الإجازة بهذا الاسم معرّف مسبقاً — يرجى تعديله أو اختيار اسم مختلف");
      return;
    }

    actionLockRef.current = true;
    setIsSubmitting(true);
    try {
      const payload = {
        nameAr: typeNameAr.trim(),
        nameEn: typeNameEn.trim() || undefined,
        isPaid: typeIsPaid,
        maxDaysPerYear: Number(typeMaxDays),
        color: typeColor,
        deductFromWorkingDaysOnly: typeDeductWorkingDays,
        allowHalfDay: typeAllowHalfDay,
        allowNegativeBalance: typeAllowNegative,
        requiresAttachment: typeRequiresAttachment,
        accrualMethod: typeAccrualMethod,
        carryoverLimitDays: Number(typeCarryoverLimit),
        carryoverExpiryMonths: Number(typeCarryoverExpiryMonths),
        companyId: company?.id,
        jurisdiction: company?.country || undefined,
      };

      if (editingLeaveType) {
        const updated = await updateLeaveType(editingLeaveType.id, payload);
        if (updated) {
          const oldNormalized = normalizeLeaveTypeName(editingLeaveType.nameAr || "");
          setLocallyActivatedNames((prev) => {
            const next = new Set(prev);
            if (oldNormalized && oldNormalized !== normalizedInputName) {
              const hasOtherWithOldName = leaveTypes.some(
                (lt) =>
                  lt.id !== editingLeaveType.id &&
                  normalizeLeaveTypeName(lt.nameAr || "") === oldNormalized,
              );
              if (!hasOtherWithOldName) {
                next.delete(oldNormalized);
              }
            }
            next.add(normalizedInputName);
            return next;
          });
          setIsAddModalOpen(false);
          setEditingLeaveType(null);
          resetAddLeaveForm();
        }
      } else {
        const created = await addLeaveType(payload);
        if (created) {
          setLocallyActivatedNames((prev) => {
            const next = new Set(prev);
            next.add(normalizedInputName);
            return next;
          });
          setIsAddModalOpen(false);
          resetAddLeaveForm();
        }
      }
    } catch {
      toast.error("حدث خطأ أثناء حفظ نوع الإجازة");
    } finally {
      actionLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleConfirmArchiveLeaveType = async () => {
    if (!archivingTarget || actionLockRef.current || isArchiving) return;
    actionLockRef.current = true;
    setIsArchiving(true);
    try {
      const target = archivingTarget;
      const ok = await archiveLeaveType(target.id);
      if (ok) {
        const removedNorm = normalizeLeaveTypeName(target.nameAr || "");
        const stillExistsOther = leaveTypes.some(
          (lt) =>
            lt.id !== target.id &&
            normalizeLeaveTypeName(lt.nameAr || "") === removedNorm,
        );
        if (!stillExistsOther) {
          setLocallyActivatedNames((prev) => {
            const next = new Set(prev);
            next.delete(removedNorm);
            return next;
          });
        }
        setArchivingTarget(null);
      }
    } finally {
      actionLockRef.current = false;
      setIsArchiving(false);
    }
  };

  const handleAdjustBalance = async () => {
    if (!adjustEmpId) {
      toast.error("يرجى اختيار الموظف أولاً");
      return;
    }
    if (!adjustDays || Number.isNaN(adjustDays) || adjustDays === 0) {
      toast.error("يرجى إدخال عدد أيام صحيح (+ للإضافة أو - للخصم)");
      return;
    }
    if (!adjustReason.trim()) {
      toast.error("يرجى كتابة سبب تعديل الرصيد");
      return;
    }
    setIsAdjustingBalance(true);
    try {
      const targetType = adjustTypeId || leaveTypes[0]?.id || "";
      const ok = await adjustLeaveBalance(adjustEmpId, targetType, adjustDays, adjustReason.trim());
      if (ok) {
        setIsAdjustBalanceOpen(false);
        setAdjustReason("");
        setAdjustEmpId("");
        setAdjustEmpSearch("");
        setAdjustDays(1);
        toast.success("تم توثيق تعديل الرصيد بنجاح");
      }
    } finally {
      setIsAdjustingBalance(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header with Clear Operational Separation */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base md:text-lg font-black text-foreground flex items-center gap-2">
              <CalendarCheck className="h-5 w-5 text-primary" />
              لائحة الإجازات — شركة «{company?.legalNameAr || "المنشأة"}»
            </h2>
            <Badge variant="outline" className="text-[10px] font-bold border-primary/30 text-primary bg-primary/5 rounded-full px-2.5 py-0.5">
              لائحة الإجازات الموحدة
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-1 max-w-3xl leading-relaxed">
            هذه الشاشة مخصصة لمدراء الموارد البشرية لتهيئة أنواع وسياسات الإجازات، استحقاقاتها السنوية، شروط الترحيل، وإجراء عمليات الترحيل السنوية المركزية (Accruals & Carryover)، بمعزل تام عن شاشات تقديم ومتابعة الطلبات اليومية للموظفين.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate({ to: "/leaves" })}
            className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer border-border/80 hover:bg-secondary"
          >
            الانتقال للعمليات اليومية للإجازات
            <ArrowLeft className="h-4 w-4" />
          </Button>

          {canManage && (
            <Button
              size="sm"
              onClick={openCreateLeaveTypeModal}
              className="rounded-full text-xs font-bold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 h-9 px-4 cursor-pointer shadow-xs"
            >
              <Plus className="h-4 w-4" />
              تعريف نوع إجازة جديد
            </Button>
          )}
        </div>
      </div>

      {/* Timezone Validation Notice */}
      {!hasValidTimezone && canManage && (
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 flex items-center gap-3 text-destructive shadow-xs">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div className="text-xs">
            <p className="font-bold">تنبيه حرج: المنطقة الزمنية للمنشأة غير مهيأة</p>
            <p className="text-[11px] opacity-90 mt-0.5">
              يتطلب تشغيل دورات ترحيل الاستحقاق السنوي وإنهاء الصلاحية ضبط المنطقة الزمنية (Timezone) في ملف المنشأة لمنع افتراضات التواريخ الضمنية.
            </p>
          </div>
        </div>
      )}

      {/* Administrative Batch Operations Card */}
      {canManage && (
        <div className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
            <div>
              <h3 className="text-xs font-black text-foreground flex items-center gap-2">
                <Sliders className="h-4 w-4 text-primary" />
                العمليات الدورية والسنوية لسياسات الأرصدة (Administrative Batch Operations)
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                تنفيذ استحقاق الأرصدة المجمعة، ترحيل رصيد السنة السابقة، وإنهاء صلاحية الأرصدة حسب السياسة المعتمدة لسنة {currentYear}.
              </p>
            </div>
            <Badge variant="outline" className="text-[10px] font-mono font-bold">
              السنة المالية الحالية: {currentYear}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              onClick={() => setIsBulkInitModalOpen(true)}
              data-testid="setup-leaves-bulk-init-btn"
              size="sm"
              className="classera-btn-primary rounded-full font-bold text-xs gap-1.5 h-9 px-4 shadow-xs cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              توليد وفتح أرصدة الموظفين (نظام العمل)
            </Button>

            <Button
              onClick={() => {
                if (!hasValidTimezone) {
                  toast.error("لا يمكن ترحيل الاستحقاق: المنطقة الزمنية للشركة غير مهيأة");
                  return;
                }
                accrueLeaveBalances(currentYear, undefined, undefined, company?.id);
              }}
              disabled={!hasValidTimezone}
              size="sm"
              variant="secondary"
              className="rounded-full font-bold text-xs gap-1.5 bg-secondary text-secondary-foreground hover:bg-secondary/80 h-9 px-4 shadow-xs cursor-pointer disabled:opacity-50"
            >
              <TrendingUp className="h-4 w-4 text-primary" />
              ترحيل الاستحقاق السنوي ({currentYear})
            </Button>

            <Button
              onClick={() => {
                if (!hasValidTimezone) {
                  toast.error("لا يمكن ترحيل الأرصدة: المنطقة الزمنية للشركة غير مهيأة");
                  return;
                }
                carryoverLeaveBalances(currentYear - 1, currentYear, undefined, company?.id);
              }}
              disabled={!hasValidTimezone}
              size="sm"
              variant="secondary"
              className="rounded-full font-bold text-xs gap-1.5 bg-secondary text-secondary-foreground hover:bg-secondary/80 h-9 px-4 shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Sliders className="h-4 w-4 text-primary" />
              ترحيل الأرصدة ({currentYear - 1} → {currentYear})
            </Button>

            <Button
              onClick={() => {
                if (!hasValidTimezone) {
                  toast.error("لا يمكن إنهاء الصلاحية: المنطقة الزمنية للشركة غير مهيأة");
                  return;
                }
                expireCarryoverBalances(currentYear, company?.id);
              }}
              disabled={!hasValidTimezone}
              size="sm"
              variant="outline"
              className="rounded-full font-bold text-xs gap-1.5 border-border/80 hover:bg-secondary h-9 px-4 shadow-xs cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4 text-primary" />
              إنهاء صلاحية الأرصدة المرحّلة
            </Button>

            <Button
              onClick={() => {
                setAdjustTypeId(leaveTypes[0]?.id || "");
                setIsAdjustBalanceOpen(true);
              }}
              size="sm"
              variant="outline"
              className="rounded-full font-bold text-xs gap-1.5 border-border/80 hover:bg-secondary h-9 px-4 shadow-xs cursor-pointer"
            >
              <Sliders className="h-4 w-4 text-emerald-600" />
              تعديل رصيد استثنائي لموظف
            </Button>
          </div>
        </div>
      )}

      {/* Quick Statutory Leave Presets Strip */}
      {canManage && (
        <div
          data-testid="leave-quick-presets-bar"
          className="rounded-3xl border border-primary/20 bg-gradient-to-l from-primary/5 via-card to-card p-5 shadow-xs space-y-4"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-border/50 pb-4">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xs sm:text-sm font-black text-foreground">
                    قوالب الإجازات النظامية الجاهزة (9 قوالب — نظام العمل 2026)
                  </h3>
                  <Badge variant="outline" className="text-[10px] font-bold rounded-full border-primary/30 text-primary bg-primary/5">
                    متوافق مع نظام العمل 2026
                  </Badge>
                  <Badge variant="outline" className="text-[10px] font-bold rounded-full border-border/70 bg-muted/40 text-muted-foreground">
                    {activePresetsCount} / {LEAVE_QUICK_PRESETS.length} مفعّلة
                  </Badge>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  فعّل الإجازات النظامية المعتمدة بنقرة واحدة مع ضبط الاستحقاق السنوي والترحيل والمرفقات الإلزامية تلقائياً، أو فعّل الحزمة الأساسية دفعة واحدة.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                data-testid="activate-core-saudi-bundle-btn"
                disabled={
                  isBulkCreatingCore ||
                  Boolean(creatingPresetKey) ||
                  missingCorePresets.length === 0
                }
                onClick={() => void handleActivateCoreSaudiBundle()}
                className={`rounded-full text-xs font-bold gap-2 h-9 px-4 shadow-xs transition-all ${
                  missingCorePresets.length === 0
                    ? "bg-emerald-500/15 text-emerald-700 border border-emerald-500/30 hover:bg-emerald-500/15 cursor-default"
                    : "bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
                }`}
              >
                {isBulkCreatingCore ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      {bulkProgress
                        ? `جاري التفعيل (${bulkProgress.current}/${bulkProgress.total}): ${bulkProgress.currentName}...`
                        : "جاري تفعيل الحزمة..."}
                    </span>
                  </>
                ) : missingCorePresets.length === 0 ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>الحزمة السعودية الأساسية مفعّلة (5/5)</span>
                  </>
                ) : (
                  <>
                    <PackageCheck className="h-4 w-4" />
                    <span>تفعيل الحزمة السعودية الأساسية دفعة واحدة</span>
                    <span className="rounded-full bg-primary-foreground/20 px-2 py-0.5 text-[10px] font-mono">
                      {missingCorePresets.length}
                    </span>
                  </>
                )}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {LEAVE_QUICK_PRESETS.map((preset) => {
              const alreadyExists = isLeavePresetExists(preset);
              const isCreating = creatingPresetKey === preset.key;
              const isCore = isCoreSaudiPreset(preset.key);
              const disabled =
                alreadyExists || Boolean(creatingPresetKey) || isBulkCreatingCore;

              return (
                <button
                  key={preset.key}
                  type="button"
                  disabled={disabled}
                  onClick={() => void handleCreateQuickPreset(preset)}
                  className={`group flex flex-col justify-between gap-3 rounded-2xl border p-4 text-right transition-all ${
                    alreadyExists
                      ? "border-emerald-500/30 bg-emerald-500/5 cursor-default opacity-85"
                      : "border-border/80 bg-card hover:border-primary/50 hover:bg-primary/5 cursor-pointer shadow-xs disabled:opacity-60"
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: preset.color }}
                        />
                        <p className="text-xs font-black text-foreground truncate">
                          {preset.nameAr}
                        </p>
                      </div>
                      <span className="text-[10px] font-bold rounded-full bg-muted px-2.5 py-0.5 text-foreground shrink-0">
                        {preset.badgeLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      {preset.subtitleAr}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40">
                    {isCore ? (
                      <span className="inline-flex items-center rounded-full bg-primary/5 border border-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                        ضمن الحزمة الأساسية
                      </span>
                    ) : (
                      <span className="text-[10px] text-muted-foreground font-medium">
                        {preset.isPaid ? "مدفوعة الأجر" : "غير مدفوعة"}
                      </span>
                    )}

                    {alreadyExists ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        مضافة مسبقاً
                      </span>
                    ) : isCreating ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-bold text-primary">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        جاري الإضافة...
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-bold text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                        <Plus className="h-3 w-3" />
                        إضافة سريعة
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Duplicate Leave Types Cleanup Banner */}
      {canManage && duplicateStats.duplicateCount > 0 && (
        <div
          data-testid="leave-types-duplicate-banner"
          className="rounded-3xl border border-amber-400/50 bg-amber-500/10 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs"
        >
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-2xl bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-black text-foreground">
                تنبيه: يوجد {duplicateStats.duplicateCount} من أنواع الإجازات المكررة في بيانات المنشأة
              </p>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                الأنواع المكررة: <span className="font-bold text-foreground">{duplicateStats.duplicateNames.join("، ")}</span> — يمكنك إزالة التكرارات تلقائياً مع الإبقاء على أقدم تعريف معتمد وحفظ الأرصدة التاريخية.
              </p>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            data-testid="deduplicate-leave-types-btn"
            disabled={isDeduplicating || isBulkCreatingCore || Boolean(creatingPresetKey)}
            onClick={() => void handleDeduplicateLeaveTypes()}
            className="rounded-full text-xs font-bold gap-2 h-9 px-4 bg-amber-600 hover:bg-amber-700 text-white shrink-0 cursor-pointer shadow-xs"
          >
            {isDeduplicating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>جاري إزالة التكرارات...</span>
              </>
            ) : (
              <>
                <Trash2 className="h-4 w-4" />
                <span>إزالة التكرارات تلقائياً ({duplicateStats.duplicateCount})</span>
              </>
            )}
          </Button>
        </div>
      )}

      {/* Grid of Defined Leave Types */}
      {leaveTypes.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border/80 bg-card p-12 text-center">
          <div className="flex flex-col items-center justify-center gap-3">
            <div className="h-14 w-14 rounded-2xl bg-muted/60 flex items-center justify-center text-muted-foreground">
              <CalendarCheck className="h-7 w-7" />
            </div>
            <p className="font-bold text-foreground text-sm">
              لم يتم تعريف أي سياسات أو أنواع إجازات بعد بشركة «{company?.legalNameAr || "المنشأة"}»
            </p>
            <p className="text-xs text-muted-foreground max-w-md leading-relaxed">
              قم بتهيئة أنواع الإجازات الأساسية (السنوية الاعتيادية، المرضية، الإجازات الطارئة) وتحديد الحد الأقصى للأيام وسياسة الدفع وحساب أيام العمل.
            </p>
            {canManage && (
              <Button
                size="sm"
                onClick={openCreateLeaveTypeModal}
                className="rounded-full text-xs font-bold gap-2 mt-2 cursor-pointer shadow-xs"
              >
                <Plus className="h-4 w-4" />
                تعريف أول نوع إجازة الآن
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {leaveTypes.map((type) => (
            <div
              key={type.id}
              className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-3.5 relative overflow-hidden hover:border-primary/40 transition-all flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className="h-3 w-3 rounded-full shrink-0 mt-1 ring-2 ring-background shadow-xs"
                      style={{ backgroundColor: type.color || "#004BCE" }}
                    />
                    <div className="min-w-0">
                      <h3 className="font-black text-xs text-foreground truncate">{type.nameAr}</h3>
                      {type.nameEn && (
                        <p className="text-[10px] text-muted-foreground font-sans mt-0.5 truncate">{type.nameEn}</p>
                      )}
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className={`text-[10px] rounded-full px-2.5 font-bold ${
                      type.isPaid
                        ? "bg-emerald-500/10 text-emerald-700 border-emerald-200"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {type.isPaid ? "مدفوعة الأجر" : "بدون أجر"}
                  </Badge>
                </div>

                <div className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 text-xs space-y-2 font-mono">
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground font-sans">الاستحقاق السنوي:</span>
                    <span className="font-bold text-foreground font-sans">
                      {type.maxDaysPerYear} يوماً
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground font-sans">طريقة الاستحقاق:</span>
                    <span className="font-bold text-primary font-sans">
                      {type.accrualMethod === "monthly_accrual"
                        ? "استحقاق شهري دوري"
                        : type.accrualMethod === "contract_anniversary"
                        ? "ذكرى العقد السنوية"
                        : "رصيد مقدم سنوي"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground font-sans">احتساب أيام العمل:</span>
                    <span className="font-bold text-emerald-600 font-sans">
                      {type.deductFromWorkingDaysOnly ? "خصم أيام العمل فقط" : "خصم كافة الأيام"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground font-sans">الحد الأقصى للترحيل:</span>
                    <span className="font-bold text-foreground font-sans">
                      {type.carryoverLimitDays > 0 ? `${type.carryoverLimitDays} يوماً` : "غير مسموح"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground font-sans">صلاحية المرحل:</span>
                    <span className="font-bold text-foreground font-sans">
                      {(type.carryoverExpiryMonths ?? 0) > 0 ? `${type.carryoverExpiryMonths} أشهر` : "طوال العام"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center border-t border-border/50 pt-1.5 text-[11px] font-sans">
                    <span className="text-muted-foreground">المرفق الرسمي:</span>
                    <span className={type.requiresAttachment ? "text-amber-600 font-bold" : "text-muted-foreground"}>
                      {type.requiresAttachment ? "إلزامي" : "اختياري"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-border/50">
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <span className={`inline-block h-2 w-2 rounded-full ${type.allowHalfDay ? "bg-emerald-500" : "bg-slate-300"}`} />
                  <span>نصف يوم: {type.allowHalfDay ? "متاح" : "غير متاح"}</span>
                  <span className="mx-1">•</span>
                  <span className={`inline-block h-2 w-2 rounded-full ${type.allowNegativeBalance ? "bg-amber-500" : "bg-slate-300"}`} />
                  <span>رصيد سالب: {type.allowNegativeBalance ? "متاح" : "محظور"}</span>
                </div>

                {canManage && (
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/40">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="edit-leave-type-btn"
                      onClick={() => openEditLeaveTypeModal(type)}
                      className="rounded-full text-[11px] font-bold h-8 px-3.5 gap-1.5 border-border/80 hover:border-primary/50 hover:bg-primary/5 hover:text-primary cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      تعديل
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="archive-leave-type-btn"
                      onClick={() => setArchivingTarget(type)}
                      className="rounded-full text-[11px] font-bold h-8 px-3.5 gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      حذف
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Statutory Guidance and Regional Compliance */}
      <div className="rounded-3xl border border-border/80 bg-muted/20 p-5 text-xs space-y-3">
        <div className="flex items-center gap-2 font-black text-foreground">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          المرجعية النظامية لإعداد سياسات الإجازات (نظام العمل وحزم الدول):
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-muted-foreground leading-relaxed">
          <div className="rounded-2xl border border-border/60 bg-card p-3.5 space-y-1">
            <span className="font-bold text-foreground block">المملكة العربية السعودية (نظام العمل):</span>
            <p>
              • <strong>المادة 109:</strong> إجازة سنوية مدفوعة بأجر لا تقل عن 21 يوماً وتزاد إلى 30 يوماً متى أمضى العامل 5 سنوات متصلة.
            </p>
            <p>
              • <strong>المادة 113:</strong> إجازات بأجر كامل في الزواج (5 أيام)، الوفاة (5 أيام)، ومولود جديد (3 أيام).
            </p>
            <p>
              • <strong>المادة 117:</strong> الإجازة المرضية (أول 30 يوماً بأجر كامل، 60 يوماً بثلاثة أرباع، 30 يوماً بدون أجر).
            </p>
          </div>
          <div className="rounded-2xl border border-border/60 bg-card p-3.5 space-y-1">
            <span className="font-bold text-foreground block">مصر ودول مجلس التعاون (EG, QA, OM, BH):</span>
            <p>
              • <strong>مصر (قانون العمل 12):</strong> 21 يوماً سنوياً تزداد إلى 30 يوماً بعد 10 سنوات خدمة أو لمن تجاوز سن الـ 50.
            </p>
            <p>
              • <strong>قطر وسلطنة عمان والبحرين:</strong> إجازات سنوية اعتيادية (30 يوماً تقويمياً) مع إلزامية توثيق تقارير الإجازات المرضية رسمياً.
            </p>
          </div>
        </div>
      </div>

      {/* Add / Edit Leave Type Dialog */}
      <Dialog
        open={isAddModalOpen}
        onOpenChange={(open) => {
          setIsAddModalOpen(open);
          if (!open) {
            setEditingLeaveType(null);
            resetAddLeaveForm();
          }
        }}
      >
        <DialogContent
          className="max-w-2xl sm:max-w-2xl rounded-3xl sm:rounded-3xl p-6 max-h-[90vh] overflow-y-auto"
          dir="rtl"
        >
          <DialogHeader className="text-right sm:text-right border-b border-border/60 pb-4">
            <DialogTitle className="text-base font-black flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                {editingLeaveType ? (
                  <Pencil className="h-5 w-5" />
                ) : (
                  <CalendarCheck className="h-5 w-5" />
                )}
              </div>
              <span>
                {editingLeaveType ? "تعديل سياسة ونوع الإجازة" : "تعريف نوع وسياسة إجازة جديدة"}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
              {editingLeaveType
                ? "عدّل بيانات وسياسة نوع الإجازة الحالية بوضوح وسيتم تطبيق التغييرات فوراً على تهيئة المنشأة."
                : "صمّم سياسة الإجازة بوضوح عبر تحديد البيانات الأساسية والاستحقاق، ضوابط الترحيل السنوي، وقواعد الخصم والمرفقات."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Card 1: Basic Info & Entitlement */}
            <div className="rounded-2xl border border-border/70 bg-muted/20 p-4 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="h-6 w-6 rounded-full bg-primary/10 text-primary text-[11px] font-black flex items-center justify-center">
                    1
                  </span>
                  <h4 className="font-black text-foreground text-xs">
                    البيانات الأساسية والاستحقاق
                  </h4>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card px-2.5 py-1 text-[11px] font-bold text-foreground">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: typeColor }}
                  />
                  <span>{typeNameAr.trim() || "معاينة نوع الإجازة"}</span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">
                    اسم الإجازة بالعربية <span className="text-destructive">*</span>
                  </label>
                  <input
                    type="text"
                    value={typeNameAr}
                    onChange={(e) => setTypeNameAr(e.target.value)}
                    placeholder="مثال: الإجازة السنوية الاعتيادية"
                    className="w-full h-10 rounded-2xl border border-border/80 bg-card px-3.5 text-xs outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">
                    اسم الإجازة بالإنجليزية (اختياري)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={typeNameEn}
                    onChange={(e) => setTypeNameEn(e.target.value)}
                    placeholder="Example: Annual Leave"
                    className="w-full h-10 rounded-2xl border border-border/80 bg-card px-3.5 text-xs outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50 font-sans text-left"
                  />
                </div>
              </div>

              {/* Color Palette Swatches */}
              <div className="space-y-2">
                <label className="font-bold text-foreground flex items-center gap-1.5">
                  <Palette className="h-3.5 w-3.5 text-primary" />
                  <span>لون التمييز في التقويم والبطاقات</span>
                </label>
                <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-border/60 bg-card p-3">
                  {LEAVE_COLOR_PALETTE.map((swatch) => {
                    const isSelected = typeColor === swatch.hex;
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        title={swatch.label}
                        aria-label={swatch.label}
                        onClick={() => setTypeColor(swatch.hex)}
                        className={`h-8 w-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                          isSelected
                            ? "ring-2 ring-offset-2 ring-primary scale-110 shadow-sm"
                            : "opacity-80 hover:opacity-100 hover:scale-105"
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      >
                        {isSelected && <Check className="h-4 w-4 text-white stroke-[3]" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">
                    الاستحقاق السنوي (أيام) <span className="text-destructive">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={typeMaxDays}
                      onChange={(e) =>
                        setTypeMaxDays(e.target.value === "" ? "" : Number(e.target.value))
                      }
                      className="w-full h-10 rounded-2xl border border-border/80 bg-card pr-3.5 pl-16 font-mono text-xs outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50"
                    />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-muted-foreground">
                      يوم / سنة
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">
                    طبيعة الأجر <span className="text-destructive">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border/80 bg-card p-1 h-10">
                    <button
                      type="button"
                      onClick={() => setTypeIsPaid(true)}
                      className={`rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                        typeIsPaid
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      مدفوعة الأجر
                    </button>
                    <button
                      type="button"
                      onClick={() => setTypeIsPaid(false)}
                      className={`rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                        !typeIsPaid
                          ? "bg-slate-700 text-white shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      بدون أجر
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="font-bold text-foreground block">
                  طريقة الاستحقاق (Accrual Method) <span className="text-destructive">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        value: "yearly_frontloaded",
                        title: "رصيد مقدم سنوي",
                        desc: "يُمنح كامل الرصيد بداية السنة",
                      },
                      {
                        value: "monthly_accrual",
                        title: "استحقاق شهري دوري",
                        desc: "يتراكم الرصيد تدريجياً كل شهر",
                      },
                      {
                        value: "contract_anniversary",
                        title: "ذكرى العقد السنوية",
                        desc: "يتجدد حسب تاريخ التحاق الموظف",
                      },
                    ] as const
                  ).map((option) => {
                    const active = typeAccrualMethod === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setTypeAccrualMethod(option.value)}
                        className={`rounded-2xl border p-3 text-right transition-all cursor-pointer space-y-1 ${
                          active
                            ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                            : "border-border/70 bg-card hover:border-primary/40"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-black text-[11px] text-foreground">
                            {option.title}
                          </span>
                          <span
                            className={`h-3.5 w-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border"
                            }`}
                          >
                            {active && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                          </span>
                        </div>
                        <p className="text-[10px] text-muted-foreground leading-relaxed">
                          {option.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Card 2: Carryover & Balance Validity */}
            <div className="rounded-2xl border border-border/70 bg-muted/20 p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="h-6 w-6 rounded-full bg-primary/10 text-primary text-[11px] font-black flex items-center justify-center">
                    2
                  </span>
                  <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                    <RotateCcw className="h-3.5 w-3.5 text-primary" />
                    الترحيل وصلاحية الرصيد
                  </h4>
                </div>
                <Badge
                  variant="outline"
                  className="text-[10px] font-bold rounded-full border-border/70 bg-card text-muted-foreground"
                >
                  {Number(typeCarryoverLimit || 0) > 0
                    ? `ترحيل حتى ${typeCarryoverLimit} يوماً`
                    : "بدون ترحيل للسنة القادمة"}
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">
                    الحد الأقصى للترحيل سنوياً (أيام)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={typeCarryoverLimit}
                    onChange={(e) =>
                      setTypeCarryoverLimit(e.target.value === "" ? "" : Number(e.target.value))
                    }
                    placeholder="0 لعدم الترحيل"
                    className="w-full h-10 rounded-2xl border border-border/80 bg-card px-3.5 font-mono text-xs outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    القيمة 0 تعني عدم ترحيل الرصيد غير المستخدم بنهاية السنة.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">
                    صلاحية الرصيد المرحّل (أشهر)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={typeCarryoverExpiryMonths}
                    onChange={(e) =>
                      setTypeCarryoverExpiryMonths(
                        e.target.value === "" ? "" : Number(e.target.value),
                      )
                    }
                    placeholder="0 لعدم الإنهاء"
                    className="w-full h-10 rounded-2xl border border-border/80 bg-card px-3.5 font-mono text-xs outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    القيمة 0 تُبقي الرصيد المرحّل صالحاً طوال السنة دون انتهاء تلقائي.
                  </p>
                </div>
              </div>
            </div>

            {/* Card 3: Policy Rules & Controls (Segmented Toggle Cards) */}
            <div className="rounded-2xl border border-border/70 bg-muted/20 p-4 space-y-3.5">
              <div className="flex items-center gap-2 border-b border-border/50 pb-2.5">
                <span className="h-6 w-6 rounded-full bg-primary/10 text-primary text-[11px] font-black flex items-center justify-center">
                  3
                </span>
                <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                  قواعد وضوابط السياسة
                </h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Rule 1: Working Days vs Calendar Days */}
                <div className="rounded-2xl border border-border/70 bg-card p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <Clock className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-foreground text-xs">احتساب أيام الخصم</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        تحديد استثناء عطلات نهاية الأسبوع والإجازات الرسمية.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-muted/50 p-1">
                    <button
                      type="button"
                      onClick={() => setTypeDeductWorkingDays(true)}
                      className={`rounded-lg py-1.5 text-[11px] font-bold transition-all cursor-pointer ${
                        typeDeductWorkingDays
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      أيام العمل فقط
                    </button>
                    <button
                      type="button"
                      onClick={() => setTypeDeductWorkingDays(false)}
                      className={`rounded-lg py-1.5 text-[11px] font-bold transition-all cursor-pointer ${
                        !typeDeductWorkingDays
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      أيام تقويمية
                    </button>
                  </div>
                </div>

                {/* Rule 2: Half Day */}
                <div className="rounded-2xl border border-border/70 bg-card p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <Scale className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-foreground text-xs">تقديم نصف يوم (0.5)</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        إتاحة طلب نصف يوم عمل ضمن رصيد هذه الإجازة.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-muted/50 p-1">
                    <button
                      type="button"
                      onClick={() => setTypeAllowHalfDay(true)}
                      className={`rounded-lg py-1.5 text-[11px] font-bold transition-all cursor-pointer ${
                        typeAllowHalfDay
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      متاح
                    </button>
                    <button
                      type="button"
                      onClick={() => setTypeAllowHalfDay(false)}
                      className={`rounded-lg py-1.5 text-[11px] font-bold transition-all cursor-pointer ${
                        !typeAllowHalfDay
                          ? "bg-slate-700 text-white shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      غير متاح
                    </button>
                  </div>
                </div>

                {/* Rule 3: Negative Balance */}
                <div className="rounded-2xl border border-border/70 bg-card p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-foreground text-xs">الرصيد السالب (سلفة إجازة)</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        السماح بالتقديم بما يتجاوز الرصيد المتاح حالياً.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-muted/50 p-1">
                    <button
                      type="button"
                      onClick={() => setTypeAllowNegative(true)}
                      className={`rounded-lg py-1.5 text-[11px] font-bold transition-all cursor-pointer ${
                        typeAllowNegative
                          ? "bg-amber-600 text-white shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      مسموح
                    </button>
                    <button
                      type="button"
                      onClick={() => setTypeAllowNegative(false)}
                      className={`rounded-lg py-1.5 text-[11px] font-bold transition-all cursor-pointer ${
                        !typeAllowNegative
                          ? "bg-slate-700 text-white shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      محظور
                    </button>
                  </div>
                </div>

                {/* Rule 4: Official Attachment */}
                <div className="rounded-2xl border border-border/70 bg-card p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <Paperclip className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-foreground text-xs">المرفق الرسمي أو الطبي</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        إلزام الموظف بإرفاق مستند إثبات عند رفع الطلب.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-muted/50 p-1">
                    <button
                      type="button"
                      onClick={() => setTypeRequiresAttachment(true)}
                      className={`rounded-lg py-1.5 text-[11px] font-bold transition-all cursor-pointer ${
                        typeRequiresAttachment
                          ? "bg-amber-600 text-white shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      إلزامي
                    </button>
                    <button
                      type="button"
                      onClick={() => setTypeRequiresAttachment(false)}
                      className={`rounded-lg py-1.5 text-[11px] font-bold transition-all cursor-pointer ${
                        !typeRequiresAttachment
                          ? "bg-slate-700 text-white shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      اختياري
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-0 gap-2.5 pt-4 border-t border-border/60">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setIsAddModalOpen(false);
                setEditingLeaveType(null);
                resetAddLeaveForm();
              }}
              className="rounded-full text-xs font-bold h-10 px-5 cursor-pointer"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSubmitting}
              onClick={() => void handleSaveLeaveType()}
              className="rounded-full text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-6 gap-2 cursor-pointer"
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isSubmitting
                ? "جاري الحفظ..."
                : editingLeaveType
                ? "حفظ التعديلات"
                : "حفظ السياسة"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Archive / Delete Leave Type Confirmation Dialog */}
      <AlertDialog
        open={Boolean(archivingTarget)}
        onOpenChange={(open) => {
          if (!open && !isArchiving) {
            setArchivingTarget(null);
          }
        }}
      >
        <AlertDialogContent dir="rtl" className="rounded-3xl">
          <AlertDialogHeader className="text-right space-y-2">
            <AlertDialogTitle className="text-base font-black text-foreground flex items-center gap-2">
              <span className="h-9 w-9 rounded-2xl bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
                <Trash2 className="h-5 w-5" />
              </span>
              <span>حذف وأرشفة نوع الإجازة «{archivingTarget?.nameAr}»؟</span>
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
              سيتم إزالة هذا النوع من شاشة تهيئة الإجازات ومن قائمة التقديم الجديدة للموظفين، بينما تبقى الأرصدة التاريخية والطلبات السابقة محفوظة بالكامل في سجل التدقيق دون فقدان أي بيانات.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <AlertDialogCancel
              disabled={isArchiving}
              className="rounded-full text-xs font-bold h-9 px-5 cursor-pointer"
            >
              إلغاء
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isArchiving}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmArchiveLeaveType();
              }}
              className="rounded-full text-xs font-bold h-9 px-5 bg-destructive text-destructive-foreground hover:bg-destructive/90 gap-2 cursor-pointer"
            >
              {isArchiving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isArchiving ? "جاري الحذف..." : "تأكيد الحذف والأرشفة"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Adjust Balance Dialog */}
      <Dialog open={isAdjustBalanceOpen} onOpenChange={setIsAdjustBalanceOpen}>
        <DialogContent
          className="max-w-xl sm:max-w-xl rounded-3xl sm:rounded-3xl p-6 max-h-[90vh] overflow-y-auto"
          dir="rtl"
        >
          <DialogHeader className="text-right sm:text-right border-b border-border/60 pb-4">
            <DialogTitle className="text-base font-black flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                <Sliders className="h-5 w-5" />
              </div>
              <span>تعديل رصيد إجازة استثنائي (Balance Adjustment)</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
              إضافة أو خصم أيام رصيد لموظف محدد مع توثيق الأسباب في سجل التدقيق الإداري والمالي.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Card 1: Employee & Leave Type */}
            <div className="rounded-2xl border border-border/70 bg-muted/20 p-4 space-y-3.5">
              <div className="flex items-center gap-2 border-b border-border/50 pb-2.5">
                <UserCheck className="h-4 w-4 text-primary" />
                <h4 className="font-black text-foreground text-xs">
                  الموظف ونوع الإجازة
                </h4>
              </div>

              <div className="space-y-2">
                <label className="font-bold text-foreground block">
                  الموظف المعني <span className="text-destructive">*</span>
                </label>
                <div className="relative">
                  <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="ابحث بالاسم أو الرقم الوظيفي..."
                    value={adjustEmpSearch}
                    onChange={(e) => setAdjustEmpSearch(e.target.value)}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-card pr-10 pl-3.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50"
                  />
                </div>
                <select
                  value={adjustEmpId}
                  onChange={(e) => setAdjustEmpId(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-card px-3.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50 font-semibold"
                >
                  <option value="">-- اختر الموظف --</option>
                  {filteredAdjustEmployees.map((emp: EmployeeDirectoryItem) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.firstNameAr} {emp.lastNameAr} {emp.employeeNo ? `(${emp.employeeNo})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-foreground block">
                  نوع الإجازة <span className="text-destructive">*</span>
                </label>
                <select
                  value={adjustTypeId}
                  onChange={(e) => setAdjustTypeId(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-card px-3.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50 font-semibold"
                >
                  {leaveTypes.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.nameAr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Card 2: Adjustment Amount & Audit Reason */}
            <div className="rounded-2xl border border-border/70 bg-muted/20 p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2.5">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-emerald-600" />
                  <h4 className="font-black text-foreground text-xs">
                    قيمة التعديل والتوثيق الإداري
                  </h4>
                </div>
                <Badge
                  variant="outline"
                  className={`text-[10px] font-bold rounded-full px-2.5 ${
                    adjustDays > 0
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700"
                      : adjustDays < 0
                      ? "border-rose-500/30 bg-rose-500/10 text-rose-700"
                      : "border-border bg-muted text-muted-foreground"
                  }`}
                >
                  {adjustDays > 0
                    ? `إضافة (+${adjustDays} يوم)`
                    : adjustDays < 0
                    ? `خصم (${adjustDays} يوم)`
                    : "أدخل قيمة غير صفرية"}
                </Badge>
              </div>

              <div className="space-y-2">
                <label className="font-bold text-foreground block">
                  عدد الأيام للتعديل (+ إضافة / - خصم) <span className="text-destructive">*</span>
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <input
                    type="number"
                    step="0.5"
                    value={adjustDays}
                    onChange={(e) => setAdjustDays(Number(e.target.value))}
                    className="sm:w-36 h-10 rounded-2xl border border-border/80 bg-card px-3.5 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[1, 3, 5, -1, -3].map((presetVal) => (
                      <button
                        key={presetVal}
                        type="button"
                        onClick={() => setAdjustDays(presetVal)}
                        className={`h-8 px-3 rounded-full text-[11px] font-mono font-bold border transition-all cursor-pointer ${
                          adjustDays === presetVal
                            ? presetVal > 0
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-rose-600 bg-rose-600 text-white"
                            : "border-border/80 bg-card text-foreground hover:border-primary/40"
                        }`}
                      >
                        {presetVal > 0 ? `+${presetVal}` : presetVal}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-foreground block">
                  سبب التعديل الاستثنائي <span className="text-destructive">*</span>
                </label>
                <textarea
                  rows={3}
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="مثال: رصيد تعويضي عن ساعات عمل إضافية في عطلة رسمية..."
                  className="w-full rounded-2xl border border-border/80 bg-card p-3.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50 leading-relaxed"
                />
                <p className="text-[10px] text-muted-foreground">
                  يُحفظ السبب تلقائياً في سجل التدقيق الإداري والمالي مع اسم المستخدم وتوقيت العملية.
                </p>
              </div>
            </div>
          </div>

          <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-0 gap-2.5 pt-4 border-t border-border/60">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsAdjustBalanceOpen(false)}
              className="rounded-full text-xs font-bold h-10 px-5 cursor-pointer"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleAdjustBalance}
              disabled={isAdjustingBalance}
              className="rounded-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 h-10 gap-2 cursor-pointer"
            >
              {isAdjustingBalance && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isAdjustingBalance ? "جاري الحفظ والتوثيق..." : "حفظ وتوثيق التعديل"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Unified Statutory Reference — نظام العمل السعودي */}
      <section
        data-testid="leave-regulation-statutory-rules"
        className="rounded-3xl border border-border/80 bg-card p-5 shadow-2xs space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2.5">
          <h3 className="text-sm font-black text-foreground flex items-center gap-2">
            <ShieldCheck className="h-4.5 w-4.5 text-emerald-600" />
            الضوابط النظامية المرجعية في لائحة الإجازات (نظام العمل السعودي)
          </h3>
          <Badge variant="outline" className="rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 border-emerald-300">
            مرجع موحّد
          </Badge>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
          <div className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 space-y-1">
            <span className="font-black text-foreground block">1. الإجازة السنوية (م 109)</span>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              21 يوماً مدفوعة الأجر وتزداد إلى 30 يوماً بعد إمضاء 5 سنوات خدمة متصلة لدى المنشأة.
            </p>
          </div>
          <div className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 space-y-1">
            <span className="font-black text-foreground block">2. الإجازة المرضية (م 117)</span>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              أول 30 يوماً بأجر كامل، ثم 60 يوماً بثلاثة أرباع الأجر، ثم 30 يوماً بدون أجر خلال السنة.
            </p>
          </div>
          <div className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 space-y-1">
            <span className="font-black text-foreground block">3. المناسبات الاجتماعية (م 113)</span>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              5 أيام بأجر كامل للزواج أو الوفاة (زوج/أصول/فروع)، و3 أيام لإجازة الأبوة عند المولود.
            </p>
          </div>
          <div className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 space-y-1">
            <span className="font-black text-foreground block">4. الحج والوضع (م 114 و 151)</span>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              حج 10–15 يوماً مرة واحدة بعد سنتين خدمة، وإجازة وضع 12 أسبوعاً (84 يوماً) بأجر كامل.
            </p>
          </div>
        </div>
      </section>
      {canManage && (
        <BulkLeaveBalanceInitModal
          open={isBulkInitModalOpen}
          onOpenChange={setIsBulkInitModalOpen}
          defaultYear={currentYear}
          companyId={company?.id}
          companyName={company?.legalNameAr || "المنشأة"}
          employees={filteredAdjustEmployees}
          onExecute={(opts) => initializeLeaveBalances(opts)}
        />
      )}
    </div>
  );
};
