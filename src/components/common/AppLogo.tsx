import React from "react";
import { BRAND_IDENTITY, type BrandLogoId } from "./app-logo.constants";

export type { BrandLogoId, BrandLogoConfig } from "./app-logo.constants";

interface AppLogoProps {
  variant?: "full" | "mark" | "horizontal";
  mode?: "hr" | "suite";
  className?: string;
  height?: number | string;
  optionId?: BrandLogoId;
  showTagline?: boolean;
}

/**
 * Crisp geometric Focal-Target + F monogram emblem for Focus HRMS
 * (HR Product under parent suite MadarX ERP / مدار إكس ERP).
 */
const FocusHrmsEmblemSvg: React.FC<{ className?: string }> = ({ className = "h-7 w-7" }) => (
  <svg
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="focusHrmsBg" x1="2" y1="2" x2="38" y2="38" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0052CC" />
        <stop offset="55%" stopColor="#007BFF" />
        <stop offset="100%" stopColor="#00B8D9" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="36" height="36" rx="11" fill="url(#focusHrmsBg)" />
    {/* Subtle focal ring */}
    <circle cx="20" cy="20" r="13.2" stroke="white" strokeOpacity="0.24" strokeWidth="1.5" />
    {/* Stylized F lettermark */}
    <path
      d="M14 12.5H26.5C27.3 12.5 28 13.2 28 14C28 14.8 27.3 15.5 26.5 15.5H17.2V19.2H24.2C25 19.2 25.7 19.9 25.7 20.7C25.7 21.5 25 22.2 24.2 22.2H17.2V27.2C17.2 28.1 16.5 28.8 15.6 28.8C14.7 28.8 14 28.1 14 27.2V14C14 13.2 14.7 12.5 15.5 12.5H14Z"
      fill="white"
    />
    {/* Precision focal accent dot */}
    <circle cx="26.5" cy="26.5" r="2.6" fill="#34D399" />
  </svg>
);

export const AppLogo: React.FC<AppLogoProps> = ({
  variant = "full",
  mode = "suite",
  className = "",
  height = 40,
  showTagline = true,
}) => {
  const numericHeight = typeof height === "number" ? height : parseInt(height, 10) || 40;
  const isCompact = numericHeight <= 34;

  if (variant === "mark") {
    return (
      <div
        data-testid="app-logo-mark"
        aria-label={`${BRAND_IDENTITY.productNameEn} — ${BRAND_IDENTITY.parentCompanyEn}`}
        title={`${BRAND_IDENTITY.productNameEn} — ${BRAND_IDENTITY.poweredByAr}`}
        className={`relative flex items-center justify-center shrink-0 ${className}`}
      >
        <div className="relative h-11 w-11 rounded-2xl bg-card p-1 shadow-md shadow-primary/15 border border-border/80 flex items-center justify-center overflow-hidden transition-transform duration-200 hover:scale-105">
          <FocusHrmsEmblemSvg className="h-9 w-9" />
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="app-logo-full"
      aria-label={`${BRAND_IDENTITY.productNameEn} — ${BRAND_IDENTITY.parentCompanyEn}`}
      className={`inline-flex items-center gap-2.5 select-none ${className}`}
      style={{ minHeight: numericHeight }}
    >
      <div className="shrink-0 rounded-xl shadow-sm shadow-primary/20 transition-transform duration-200 hover:scale-105">
        <FocusHrmsEmblemSvg className={isCompact ? "h-8 w-8" : "h-10 w-10"} />
      </div>

      <div className="flex flex-col leading-none text-start">
        <div className="flex items-baseline gap-1.5" dir="ltr">
          <span
            className={`font-black tracking-tight text-foreground ${
              isCompact ? "text-base" : "text-xl"
            }`}
          >
            Focus
          </span>
          <span
            className={`font-extrabold tracking-wide text-primary ${
              isCompact ? "text-[11px]" : "text-xs"
            } bg-primary/10 px-1.5 py-0.5 rounded-md`}
          >
            HRMS
          </span>
        </div>

        {showTagline && (
          <div className="mt-1 flex items-center gap-1 text-[9.5px] font-bold text-muted-foreground tracking-wide">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
            {mode === "hr" ? (
              <span>إدارة الموارد البشرية</span>
            ) : (
              <>
                <span>{BRAND_IDENTITY.parentCompanyAr}</span>
                <span className="opacity-50">•</span>
                <span dir="ltr" className="font-mono text-[9px] text-primary/80">
                  {BRAND_IDENTITY.parentCompanyEn}
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * Interactive Brand Logo Switcher Component
 */
export const BrandLogoSwitcher: React.FC<{ compact?: boolean; className?: string }> = () => null;

export default AppLogo;
