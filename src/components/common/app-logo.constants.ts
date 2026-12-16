import { useState, useEffect } from "react";

export type BrandLogoId = 1 | 2 | 3 | 4;

export interface BrandLogoConfig {
  id: BrandLogoId;
  titleAr: string;
  titleEn: string;
  subtitleAr: string;
  path: string;
  recommended?: boolean;
}

/**
 * Official Dual-Brand Enterprise Architecture:
 * - HR System Product Name: Focus HRMS
 * - Parent Company / ERP Suite: مدار إكس ERP (MadarX ERP)
 */
export const BRAND_IDENTITY = {
  productNameEn: "Focus HRMS",
  productNameAr: "Focus HRMS — نظام إدارة الموارد البشرية",
  productShortName: "Focus HRMS",
  parentCompanyEn: "MadarX ERP",
  parentCompanyAr: "مدار إكس ERP",
  poweredByAr: "إحدى منظومات مدار إكس ERP",
  poweredByEn: "by MadarX ERP",
  titleSuffix: "Focus HRMS — MadarX ERP",
  version: "v2026",
  copyrightAr: "جميع الحقوق محفوظة لشركة مدار إكس ERP (MadarX ERP)",
  copyrightEn: "All rights reserved to MadarX ERP",
} as const;

export const BRAND_LOGO_OPTIONS: BrandLogoConfig[] = [
  {
    id: 4,
    titleAr: "شعار Focus HRMS الرسمي (مدار إكس ERP)",
    titleEn: "Focus HRMS Official Identity — by MadarX ERP",
    subtitleAr: "الهوية الرسمية المعتمدة لنظام Focus HRMS لإدارة الموارد البشرية التابع لشركة مدار إكس ERP",
    path: "/madarx-logo.png",
    recommended: true,
  },
  {
    id: 1,
    titleAr: "رمز شركة مدار إكس ERP الأم",
    titleEn: "MadarX ERP Parent Mark",
    subtitleAr: "الأيقونة الرمزية للشركة الأم مدار إكس ERP",
    path: "/madarx-mark.png",
  },
];

const STORAGE_KEY = "madarx_active_logo_id";
const EVENT_KEY = "madarx-brand-logo-change";

export function getActiveBrandLogoId(): BrandLogoId {
  return 4;
}

export function getActiveBrandLogoPath(): string {
  return "/madarx-logo.png";
}

export function getActiveBrandMarkPath(): string {
  return "/madarx-mark.png";
}

export function setActiveBrandLogoId(id: BrandLogoId) {
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(STORAGE_KEY, String(id));
      window.dispatchEvent(new CustomEvent(EVENT_KEY, { detail: id }));
    } catch {
      // ignore storage error
    }
  }
}

export function useActiveBrandLogo() {
  const [activeId, setActiveId] = useState<BrandLogoId>(getActiveBrandLogoId);

  useEffect(() => {
    const handleCustom = (e: Event) => {
      const customEvent = e as CustomEvent<BrandLogoId>;
      if (customEvent.detail) {
        setActiveId(customEvent.detail);
      } else {
        setActiveId(getActiveBrandLogoId());
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        setActiveId(Number(e.newValue) as BrandLogoId);
      }
    };

    window.addEventListener(EVENT_KEY, handleCustom);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(EVENT_KEY, handleCustom);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const activeConfig =
    BRAND_LOGO_OPTIONS.find((o) => o.id === activeId) || BRAND_LOGO_OPTIONS[0];

  return {
    activeId,
    activeConfig,
    setBrandLogo: setActiveBrandLogoId,
    options: BRAND_LOGO_OPTIONS,
  };
}
