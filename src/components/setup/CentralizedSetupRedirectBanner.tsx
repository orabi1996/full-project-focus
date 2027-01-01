import React from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, SlidersHorizontal } from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { useApp } from "../../lib/context/AppContext";
import { canAccessSetup } from "../../lib/auth/permissions";
import {
  getCentralizedSetupLink,
  getCentralizedSetupPath,
} from "../../lib/setup/setup-unification-registry";

export interface CentralizedSetupRedirectBannerProps {
  moduleId: string;
  compact?: boolean;
  className?: string;
}

export function CentralizedSetupRedirectBanner({
  moduleId,
  compact = false,
  className = "",
}: CentralizedSetupRedirectBannerProps) {
  const navigate = useNavigate();
  const { currentRole } = useApp();

  // Never display system/regulations setup banners or shortcuts to employees or non-setup roles.
  if (!canAccessSetup(currentRole)) {
    return null;
  }

  const entry = getCentralizedSetupLink(moduleId);
  const targetPath = getCentralizedSetupPath(moduleId);

  const moduleNameAr = entry?.moduleNameAr ?? "هذا القسم";
  const setupTitleAr = entry?.setupTitleAr ?? "مركز تهيئة النظام";
  const setupHubLabelAr = entry?.setupHubLabelAr ?? "مركز تهيئة النظام الموحد";
  const descriptionAr =
    entry?.descriptionAr ??
    "يمكنك إدارة وتعديل كافة السياسات والإعدادات المرجعية من مكان واحد موحد لضمان الاتساق والحوكمة.";

  const handleNavigate = () => {
    navigate({ href: targetPath });
  };

  if (compact) {
    return (
      <div
        dir="rtl"
        data-testid={`centralized-setup-banner-${moduleId}`}
        className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-primary/20 bg-primary/[0.04] px-3.5 py-2.5 text-xs ${className}`.trim()}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </span>
          <p className="font-medium text-foreground leading-relaxed">
            تم توحيد كافة إعدادات وتهيئة{" "}
            <span className="font-bold text-primary">{moduleNameAr}</span> داخل مركز تهيئة النظام
            الموحد
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid={`centralized-setup-cta-${moduleId}`}
          onClick={handleNavigate}
          className="h-7 shrink-0 gap-1.5 rounded-lg border-primary/30 bg-background/90 px-3 text-[11px] font-bold text-primary hover:bg-primary/10 hover:text-primary cursor-pointer"
        >
          <span>الانتقال لـ {setupTitleAr}</span>
          <ArrowLeft className="h-3.5 w-3.5" />
        </Button>
      </div>
    );
  }

  return (
    <section
      dir="rtl"
      aria-label={`إعدادات وتهيئة ${moduleNameAr}`}
      data-testid={`centralized-setup-banner-${moduleId}`}
      className={`rounded-2xl border border-primary/20 bg-gradient-to-l from-primary/[0.06] via-card to-card p-4 shadow-xs ${className}`.trim()}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
            <SlidersHorizontal className="h-4 w-4" />
          </div>

          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className="border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary"
              >
                {setupHubLabelAr}
              </Badge>
              <span className="text-[11px] text-muted-foreground">
                مركز تهيئة النظام الموحد
              </span>
            </div>

            <p className="text-sm font-bold text-foreground leading-snug">
              تم توحيد كافة إعدادات وتهيئة {moduleNameAr} داخل مركز تهيئة النظام الموحد
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">{descriptionAr}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center sm:self-center">
          <Button
            type="button"
            size="sm"
            data-testid={`centralized-setup-cta-${moduleId}`}
            onClick={handleNavigate}
            className="gap-1.5 rounded-xl font-bold shadow-xs cursor-pointer"
          >
            <span>الانتقال لـ {setupTitleAr}</span>
            <ArrowLeft className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </section>
  );
}
