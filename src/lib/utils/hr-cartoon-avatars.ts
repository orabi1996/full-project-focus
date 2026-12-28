/**
 * Focus HRMS — Built-In Cartoon Character Avatars for HR & Enterprise Staff
 *
 * 100% self-contained local inline SVG data URIs (zero external domains, zero Unsplash,
 * works offline & online in both Live and Demo environments).
 * Designed with clean flat-vector aesthetics tailored for Saudi/Arab & modern workplaces.
 */

export type HrCartoonAvatarCategory = "male" | "female";

export interface HrCartoonAvatarOption {
  id: string;
  labelAr: string;
  labelEn: string;
  roleTagAr: string;
  category: HrCartoonAvatarCategory;
  dataUrl: string;
}

function toSvgDataUrl(svgBody: string): string {
  const fullSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="240" height="240">${svgBody}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(fullSvg)}`;
}

// ─── Male Cartoon HR Characters (6) ──────────────────────────────────────────

const SVG_SAUDI_EXEC = `
  <defs>
    <linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#DBEAFE"/>
      <stop offset="100%" stop-color="#BFDBFE"/>
    </linearGradient>
    <clipPath id="c1"><circle cx="60" cy="60" r="60"/></clipPath>
  </defs>
  <g clip-path="url(#c1)">
    <rect width="120" height="120" fill="url(#bg1)"/>
    <circle cx="96" cy="24" r="22" fill="#93C5FD" opacity="0.35"/>
    <!-- White Thobe & Shoulders -->
    <path d="M18 122 C20 94 36 86 60 86 C84 86 100 94 102 122 Z" fill="#FFFFFF"/>
    <path d="M52 86 L60 104 L68 86 Z" fill="#E2E8F0"/>
    <rect x="57.5" y="96" width="5" height="26" rx="2.5" fill="#F1F5F9"/>
    <!-- Shemagh Drape Behind Head -->
    <path d="M27 52 C24 72 26 95 36 108 L45 102 L44 62 Z" fill="#FFFFFF"/>
    <path d="M93 52 C96 72 94 95 84 108 L75 102 L76 62 Z" fill="#FFFFFF"/>
    <path d="M27 52 C25 70 28 90 36 103 L40 99 L39 62 Z" fill="#DC2626" opacity="0.72"/>
    <path d="M93 52 C95 70 92 90 84 103 L80 99 L81 62 Z" fill="#DC2626" opacity="0.72"/>
    <!-- Neck -->
    <rect x="52" y="75" width="16" height="15" rx="6" fill="#E6B28A"/>
    <!-- Face -->
    <ellipse cx="60" cy="56" rx="21" ry="24" fill="#F1C29B"/>
    <!-- Neat Beard -->
    <path d="M40 58 C40 73 49 81 60 81 C71 81 80 73 80 58 C78 65 71 70 60 70 C49 70 42 65 40 58 Z" fill="#27272A"/>
    <!-- Mustache -->
    <path d="M51 66 Q60 62 69 66 Q60 68 51 66 Z" fill="#27272A"/>
    <!-- Smile -->
    <path d="M54 70 Q60 75 66 70" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/>
    <!-- Eyes & Brows -->
    <circle cx="52" cy="54" r="2.6" fill="#18181B"/>
    <circle cx="68" cy="54" r="2.6" fill="#18181B"/>
    <path d="M47 48 Q52 46 56 48" fill="none" stroke="#27272A" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M64 48 Q68 46 73 48" fill="none" stroke="#27272A" stroke-width="2.2" stroke-linecap="round"/>
    <!-- Shemagh Top -->
    <path d="M31 44 C31 24 44 17 60 17 C76 17 89 24 89 44 C82 37 72 35 60 35 C48 35 38 37 31 44 Z" fill="#FFFFFF"/>
    <path d="M36 39 C41 25 50 20 60 20 C70 20 79 25 84 39 C76 34 68 33 60 33 C52 33 44 34 36 39 Z" fill="#DC2626" opacity="0.78"/>
    <!-- Black Iqal -->
    <rect x="33" y="25" width="54" height="6" rx="3" fill="#18181B"/>
    <rect x="35" y="30" width="50" height="4.5" rx="2.2" fill="#27272A"/>
  </g>
`;

const SVG_SAUDI_HR = `
  <defs>
    <linearGradient id="bg2" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#E0F2FE"/>
      <stop offset="100%" stop-color="#BAE6FD"/>
    </linearGradient>
    <clipPath id="c2"><circle cx="60" cy="60" r="60"/></clipPath>
  </defs>
  <g clip-path="url(#c2)">
    <rect width="120" height="120" fill="url(#bg2)"/>
    <circle cx="24" cy="24" r="18" fill="#7DD3FC" opacity="0.35"/>
    <!-- White Thobe & Bisht Collar -->
    <path d="M18 122 C20 94 36 86 60 86 C84 86 100 94 102 122 Z" fill="#FFFFFF"/>
    <path d="M52 86 L60 100 L68 86 Z" fill="#0284C7" opacity="0.18"/>
    <!-- White Ghutra Drape -->
    <path d="M29 50 C25 70 27 92 37 106 L46 98 L45 60 Z" fill="#F8FAFC"/>
    <path d="M91 50 C95 70 93 92 83 106 L74 98 L75 60 Z" fill="#F8FAFC"/>
    <!-- Neck & Face -->
    <rect x="52" y="75" width="16" height="14" rx="6" fill="#E3AD84"/>
    <ellipse cx="60" cy="56" rx="21" ry="23.5" fill="#F4C7A1"/>
    <!-- Light Stubble Beard -->
    <path d="M41 61 C42 74 50 80 60 80 C70 80 78 74 79 61 C75 69 68 73 60 73 C52 73 45 69 41 61 Z" fill="#3F3F46" opacity="0.85"/>
    <!-- Warm Smile -->
    <path d="M53 68 Q60 74 67 68" fill="none" stroke="#9A3412" stroke-width="2.3" stroke-linecap="round"/>
    <!-- Glasses -->
    <circle cx="51" cy="54" r="7" fill="#FFFFFF" fill-opacity="0.35" stroke="#1E293B" stroke-width="2.2"/>
    <circle cx="69" cy="54" r="7" fill="#FFFFFF" fill-opacity="0.35" stroke="#1E293B" stroke-width="2.2"/>
    <line x1="58" y1="54" x2="62" y2="54" stroke="#1E293B" stroke-width="2.2"/>
    <circle cx="51" cy="54" r="2.2" fill="#0F172A"/>
    <circle cx="69" cy="54" r="2.2" fill="#0F172A"/>
    <!-- Ghutra Top -->
    <path d="M31 44 C32 23 44 17 60 17 C76 17 88 23 89 44 C81 37 71 35 60 35 C49 35 39 37 31 44 Z" fill="#FFFFFF"/>
    <!-- Black Iqal -->
    <rect x="33" y="25" width="54" height="6" rx="3" fill="#0F172A"/>
    <rect x="35" y="30" width="50" height="4" rx="2" fill="#1E293B"/>
  </g>
`;

const SVG_CORP_MANAGER = `
  <defs>
    <linearGradient id="bg3" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#E0E7FF"/>
      <stop offset="100%" stop-color="#C7D2FE"/>
    </linearGradient>
    <clipPath id="c3"><circle cx="60" cy="60" r="60"/></clipPath>
  </defs>
  <g clip-path="url(#c3)">
    <rect width="120" height="120" fill="url(#bg3)"/>
    <!-- Navy Suit -->
    <path d="M16 122 C19 94 36 86 60 86 C84 86 101 94 104 122 Z" fill="#1E3A8A"/>
    <!-- White Shirt & Tie -->
    <polygon points="48,86 60,115 72,86" fill="#FFFFFF"/>
    <polygon points="57,91 63,91 65,113 60,119 55,113" fill="#2563EB"/>
    <polygon points="56,87 64,87 62,93 58,93" fill="#1D4ED8"/>
    <!-- Neck & Ears -->
    <rect x="52" y="74" width="16" height="15" rx="6" fill="#E3AD84"/>
    <circle cx="38" cy="57" r="5" fill="#F1C29B"/>
    <circle cx="82" cy="57" r="5" fill="#F1C29B"/>
    <!-- Face -->
    <ellipse cx="60" cy="55" rx="21.5" ry="24" fill="#F3C6A2"/>
    <!-- Hair -->
    <path d="M38 50 C38 30 48 22 61 22 C75 22 83 31 82 50 C78 40 72 36 60 36 C48 36 42 41 38 50 Z" fill="#1E293B"/>
    <!-- Neat Beard -->
    <path d="M40 60 C41 74 49 81 60 81 C71 81 79 74 80 60 C76 68 70 72 60 72 C50 72 44 68 40 60 Z" fill="#1E293B"/>
    <!-- Eyes & Smile -->
    <circle cx="52" cy="54" r="2.5" fill="#0F172A"/>
    <circle cx="68" cy="54" r="2.5" fill="#0F172A"/>
    <path d="M47 48 Q52 46 56 48" fill="none" stroke="#1E293B" stroke-width="2" stroke-linecap="round"/>
    <path d="M64 48 Q68 46 73 48" fill="none" stroke="#1E293B" stroke-width="2" stroke-linecap="round"/>
    <path d="M54 68 Q60 73 66 68" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/>
  </g>
`;

const SVG_TEACHER_MALE = `
  <defs>
    <linearGradient id="bg4" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#CCFBF1"/>
      <stop offset="100%" stop-color="#99F6E4"/>
    </linearGradient>
    <clipPath id="c4"><circle cx="60" cy="60" r="60"/></clipPath>
  </defs>
  <g clip-path="url(#c4)">
    <rect width="120" height="120" fill="url(#bg4)"/>
    <!-- Smart Cardigan & Collared Shirt -->
    <path d="M16 122 C20 94 36 86 60 86 C84 86 100 94 104 122 Z" fill="#0F766E"/>
    <polygon points="48,86 60,110 72,86" fill="#F8FAFC"/>
    <path d="M48 86 L55 98 L60 93 L65 98 L72 86" fill="#E2E8F0"/>
    <!-- Neck & Ears -->
    <rect x="52" y="75" width="16" height="14" rx="6" fill="#DEA77D"/>
    <circle cx="38" cy="56" r="4.8" fill="#F0C19A"/>
    <circle cx="82" cy="56" r="4.8" fill="#F0C19A"/>
    <!-- Face -->
    <ellipse cx="60" cy="55" rx="21" ry="23.5" fill="#F3C7A4"/>
    <!-- Friendly Wavy Hair -->
    <path d="M38 50 C37 29 48 21 62 21 C76 21 84 31 82 50 C77 39 69 36 58 36 C48 36 42 40 38 50 Z" fill="#334155"/>
    <!-- Glasses -->
    <rect x="44" y="49" width="13" height="10" rx="4" fill="#FFFFFF" fill-opacity="0.35" stroke="#0F172A" stroke-width="2"/>
    <rect x="63" y="49" width="13" height="10" rx="4" fill="#FFFFFF" fill-opacity="0.35" stroke="#0F172A" stroke-width="2"/>
    <line x1="57" y1="54" x2="63" y2="54" stroke="#0F172A" stroke-width="2"/>
    <circle cx="50.5" cy="54" r="2.2" fill="#0F172A"/>
    <circle cx="69.5" cy="54" r="2.2" fill="#0F172A"/>
    <!-- Warm Smile -->
    <path d="M53 67 Q60 73 67 67" fill="none" stroke="#9A3412" stroke-width="2.4" stroke-linecap="round"/>
  </g>
`;

const SVG_TECH_ENGINEER = `
  <defs>
    <linearGradient id="bg5" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#EDE9FE"/>
      <stop offset="100%" stop-color="#DDD6FE"/>
    </linearGradient>
    <clipPath id="c5"><circle cx="60" cy="60" r="60"/></clipPath>
  </defs>
  <g clip-path="url(#c5)">
    <rect width="120" height="120" fill="url(#bg5)"/>
    <!-- Modern Pullover -->
    <path d="M16 122 C20 94 36 86 60 86 C84 86 100 94 104 122 Z" fill="#4C1D95"/>
    <path d="M47 86 Q60 98 73 86 Z" fill="#7C3AED"/>
    <!-- Headset Band -->
    <path d="M36 56 C36 28 46 20 60 20 C74 20 84 28 84 56" fill="none" stroke="#312E81" stroke-width="4"/>
    <rect x="32" y="48" width="7" height="16" rx="3.5" fill="#4F46E5"/>
    <rect x="81" y="48" width="7" height="16" rx="3.5" fill="#4F46E5"/>
    <!-- Neck & Face -->
    <rect x="52" y="74" width="16" height="14" rx="6" fill="#D99B72"/>
    <ellipse cx="60" cy="56" rx="20.5" ry="23" fill="#EBB992"/>
    <!-- Hair -->
    <path d="M40 49 C40 31 50 25 60 25 C71 25 80 31 80 49 C74 40 68 38 60 38 C52 38 46 40 40 49 Z" fill="#1F2937"/>
    <!-- Short Beard & Smile -->
    <path d="M43 64 C45 74 52 79 60 79 C68 79 75 74 77 64 C73 70 67 73 60 73 C53 73 47 70 43 64 Z" fill="#1F2937"/>
    <circle cx="52" cy="54" r="2.5" fill="#111827"/>
    <circle cx="68" cy="54" r="2.5" fill="#111827"/>
    <path d="M54 67 Q60 72 66 67" fill="none" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round"/>
    <!-- Mic Boom -->
    <path d="M36 62 Q43 72 52 70" fill="none" stroke="#312E81" stroke-width="2" stroke-linecap="round"/>
  </g>
`;

const SVG_OPS_SPECIALIST = `
  <defs>
    <linearGradient id="bg6" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FEF3C7"/>
      <stop offset="100%" stop-color="#FDE68A"/>
    </linearGradient>
    <clipPath id="c6"><circle cx="60" cy="60" r="60"/></clipPath>
  </defs>
  <g clip-path="url(#c6)">
    <rect width="120" height="120" fill="url(#bg6)"/>
    <!-- Crisp Polo Shirt -->
    <path d="M16 122 C20 94 36 86 60 86 C84 86 100 94 104 122 Z" fill="#0369A1"/>
    <path d="M48 86 L60 100 L72 86" fill="#0EA5E9"/>
    <!-- Lanyard & ID Badge -->
    <path d="M47 87 L60 108 L73 87" fill="none" stroke="#F8FAFC" stroke-width="2.5"/>
    <rect x="54" y="106" width="12" height="14" rx="2" fill="#FFFFFF"/>
    <rect x="56" y="109" width="8" height="3" rx="1" fill="#0284C7"/>
    <!-- Neck & Ears -->
    <rect x="52" y="74" width="16" height="14" rx="6" fill="#D5966B"/>
    <circle cx="38" cy="56" r="4.8" fill="#E8B48A"/>
    <circle cx="82" cy="56" r="4.8" fill="#E8B48A"/>
    <!-- Face -->
    <ellipse cx="60" cy="55" rx="21" ry="23.5" fill="#EEBE96"/>
    <!-- Hair -->
    <path d="M39 48 C39 28 49 22 60 22 C72 22 81 28 81 48 C76 38 69 35 60 35 C51 35 44 38 39 48 Z" fill="#292524"/>
    <!-- Eyes & Friendly Smile -->
    <circle cx="52" cy="54" r="2.5" fill="#1C1917"/>
    <circle cx="68" cy="54" r="2.5" fill="#1C1917"/>
    <path d="M47 48 Q52 46 56 48" fill="none" stroke="#292524" stroke-width="2" stroke-linecap="round"/>
    <path d="M64 48 Q68 46 73 48" fill="none" stroke="#292524" stroke-width="2" stroke-linecap="round"/>
    <path d="M53 66 Q60 72 67 66" fill="none" stroke="#9A3412" stroke-width="2.4" stroke-linecap="round"/>
  </g>
`;

// ─── Female Cartoon HR Characters (6) ────────────────────────────────────────

const SVG_EXEC_FEMALE = `
  <defs>
    <linearGradient id="bg7" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FCE7F3"/>
      <stop offset="100%" stop-color="#FBCFE8"/>
    </linearGradient>
    <clipPath id="c7"><circle cx="60" cy="60" r="60"/></clipPath>
  </defs>
  <g clip-path="url(#c7)">
    <rect width="120" height="120" fill="url(#bg7)"/>
    <!-- Formal Blazer -->
    <path d="M16 122 C20 94 36 86 60 86 C84 86 100 94 104 122 Z" fill="#1E293B"/>
    <!-- Hijab Outer Drape -->
    <path d="M29 58 C29 27 42 19 60 19 C78 19 91 27 91 58 C91 80 86 98 76 110 L44 110 C34 98 29 80 29 58 Z" fill="#1D4ED8"/>
    <path d="M36 84 C44 96 52 104 60 106 C68 104 76 96 84 84 L80 112 L40 112 Z" fill="#1E40AF"/>
    <!-- Face -->
    <ellipse cx="60" cy="56" rx="18.5" ry="21.5" fill="#F5CBA7"/>
    <!-- Hijab Inner Frame -->
    <path d="M41 53 C43 39 51 34 60 34 C69 34 77 39 79 53 C75 44 68 41 60 41 C52 41 45 44 41 53 Z" fill="#EFF6FF"/>
    <!-- Eyes, Soft Lashes & Warm Smile -->
    <circle cx="53" cy="55" r="2.4" fill="#1E293B"/>
    <circle cx="67" cy="55" r="2.4" fill="#1E293B"/>
    <path d="M49 50 Q53 48 57 50" fill="none" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M63 50 Q67 48 71 50" fill="none" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
    <circle cx="47" cy="61" r="3" fill="#FDA4AF" opacity="0.45"/>
    <circle cx="73" cy="61" r="3" fill="#FDA4AF" opacity="0.45"/>
    <path d="M54 66 Q60 71 66 66" fill="none" stroke="#BE185D" stroke-width="2.2" stroke-linecap="round"/>
  </g>
`;

const SVG_HR_FEMALE = `
  <defs>
    <linearGradient id="bg8" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#D1FAE5"/>
      <stop offset="100%" stop-color="#A7F3D0"/>
    </linearGradient>
    <clipPath id="c8"><circle cx="60" cy="60" r="60"/></clipPath>
  </defs>
  <g clip-path="url(#c8)">
    <rect width="120" height="120" fill="url(#bg8)"/>
    <!-- Blazer -->
    <path d="M16 122 C20 94 36 86 60 86 C84 86 100 94 104 122 Z" fill="#065F46"/>
    <!-- Teal Hijab -->
    <path d="M29 58 C29 27 42 19 60 19 C78 19 91 27 91 58 C91 80 85 98 76 110 L44 110 C35 98 29 80 29 58 Z" fill="#0D9488"/>
    <path d="M36 82 C46 95 54 102 60 104 C66 102 74 95 84 82 L80 112 L40 112 Z" fill="#0F766E"/>
    <!-- Face -->
    <ellipse cx="60" cy="56" rx="18.5" ry="21.5" fill="#F3C59F"/>
    <!-- Inner Cap -->
    <path d="M41 53 C43 39 51 34 60 34 C69 34 77 39 79 53 C75 44 68 41 60 41 C52 41 45 44 41 53 Z" fill="#F0FDFA"/>
    <!-- Eyes & Smile -->
    <circle cx="53" cy="55" r="2.4" fill="#1E293B"/>
    <circle cx="67" cy="55" r="2.4" fill="#1E293B"/>
    <path d="M49 50 Q53 48 57 50" fill="none" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M63 50 Q67 48 71 50" fill="none" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
    <circle cx="47" cy="61" r="2.8" fill="#FB7185" opacity="0.38"/>
    <circle cx="73" cy="61" r="2.8" fill="#FB7185" opacity="0.38"/>
    <path d="M54 66 Q60 71 66 66" fill="none" stroke="#9F1239" stroke-width="2.2" stroke-linecap="round"/>
  </g>
`;

const SVG_TEACHER_FEMALE = `
  <defs>
    <linearGradient id="bg9" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F3E8FF"/>
      <stop offset="100%" stop-color="#E9D5FF"/>
    </linearGradient>
    <clipPath id="c9"><circle cx="60" cy="60" r="60"/></clipPath>
  </defs>
  <g clip-path="url(#c9)">
    <rect width="120" height="120" fill="url(#bg9)"/>
    <!-- Jacket -->
    <path d="M16 122 C20 94 36 86 60 86 C84 86 100 94 104 122 Z" fill="#581C87"/>
    <!-- Lavender/Violet Hijab -->
    <path d="M29 58 C29 27 42 19 60 19 C78 19 91 27 91 58 C91 80 85 98 76 110 L44 110 C35 98 29 80 29 58 Z" fill="#7C3AED"/>
    <path d="M36 82 C46 95 54 102 60 104 C66 102 74 95 84 82 L80 112 L40 112 Z" fill="#6D28D9"/>
    <!-- Face -->
    <ellipse cx="60" cy="56" rx="18.5" ry="21.5" fill="#F5CBA7"/>
    <path d="M41 53 C43 39 51 34 60 34 C69 34 77 39 79 53 C75 44 68 41 60 41 C52 41 45 44 41 53 Z" fill="#FAF5FF"/>
    <!-- Round Glasses -->
    <circle cx="52" cy="55" r="6.2" fill="#FFFFFF" fill-opacity="0.35" stroke="#3B0764" stroke-width="1.9"/>
    <circle cx="68" cy="55" r="6.2" fill="#FFFFFF" fill-opacity="0.35" stroke="#3B0764" stroke-width="1.9"/>
    <line x1="58.2" y1="55" x2="61.8" y2="55" stroke="#3B0764" stroke-width="1.9"/>
    <circle cx="52" cy="55" r="2.1" fill="#1E293B"/>
    <circle cx="68" cy="55" r="2.1" fill="#1E293B"/>
    <path d="M54 67 Q60 72 66 67" fill="none" stroke="#9D174D" stroke-width="2.2" stroke-linecap="round"/>
  </g>
`;

const SVG_FINANCE_FEMALE = `
  <defs>
    <linearGradient id="bg10" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FFEDD5"/>
      <stop offset="100%" stop-color="#FED7AA"/>
    </linearGradient>
    <clipPath id="c10"><circle cx="60" cy="60" r="60"/></clipPath>
  </defs>
  <g clip-path="url(#c10)">
    <rect width="120" height="120" fill="url(#bg10)"/>
    <!-- Tailored Blazer -->
    <path d="M16 122 C20 94 36 86 60 86 C84 86 100 94 104 122 Z" fill="#334155"/>
    <!-- Burgundy Hijab -->
    <path d="M29 58 C29 27 42 19 60 19 C78 19 91 27 91 58 C91 80 85 98 76 110 L44 110 C35 98 29 80 29 58 Z" fill="#9F1239"/>
    <path d="M36 82 C46 95 54 102 60 104 C66 102 74 95 84 82 L80 112 L40 112 Z" fill="#881337"/>
    <!-- Face -->
    <ellipse cx="60" cy="56" rx="18.5" ry="21.5" fill="#F0BE96"/>
    <path d="M41 53 C43 39 51 34 60 34 C69 34 77 39 79 53 C75 44 68 41 60 41 C52 41 45 44 41 53 Z" fill="#FFF1F2"/>
    <circle cx="53" cy="55" r="2.4" fill="#1E293B"/>
    <circle cx="67" cy="55" r="2.4" fill="#1E293B"/>
    <path d="M49 50 Q53 48 57 50" fill="none" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M63 50 Q67 48 71 50" fill="none" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M54 66 Q60 71 66 66" fill="none" stroke="#9F1239" stroke-width="2.2" stroke-linecap="round"/>
  </g>
`;

const SVG_TECH_FEMALE = `
  <defs>
    <linearGradient id="bg11" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#CFFAFE"/>
      <stop offset="100%" stop-color="#A5F3FC"/>
    </linearGradient>
    <clipPath id="c11"><circle cx="60" cy="60" r="60"/></clipPath>
  </defs>
  <g clip-path="url(#c11)">
    <rect width="120" height="120" fill="url(#bg11)"/>
    <!-- Jacket -->
    <path d="M16 122 C20 94 36 86 60 86 C84 86 100 94 104 122 Z" fill="#155E75"/>
    <!-- Slate-Cyan Hijab -->
    <path d="M29 58 C29 27 42 19 60 19 C78 19 91 27 91 58 C91 80 85 98 76 110 L44 110 C35 98 29 80 29 58 Z" fill="#0284C7"/>
    <path d="M36 82 C46 95 54 102 60 104 C66 102 74 95 84 82 L80 112 L40 112 Z" fill="#0369A1"/>
    <!-- Face -->
    <ellipse cx="60" cy="56" rx="18.5" ry="21.5" fill="#F4C7A2"/>
    <path d="M41 53 C43 39 51 34 60 34 C69 34 77 39 79 53 C75 44 68 41 60 41 C52 41 45 44 41 53 Z" fill="#ECFEFF"/>
    <!-- Modern Glasses -->
    <rect x="45.5" y="50" width="11.5" height="9" rx="3.5" fill="#FFFFFF" fill-opacity="0.35" stroke="#0F172A" stroke-width="1.8"/>
    <rect x="63" y="50" width="11.5" height="9" rx="3.5" fill="#FFFFFF" fill-opacity="0.35" stroke="#0F172A" stroke-width="1.8"/>
    <line x1="57" y1="54.5" x2="63" y2="54.5" stroke="#0F172A" stroke-width="1.8"/>
    <circle cx="51.2" cy="54.5" r="2.1" fill="#0F172A"/>
    <circle cx="68.8" cy="54.5" r="2.1" fill="#0F172A"/>
    <path d="M54 67 Q60 71.5 66 67" fill="none" stroke="#BE185D" stroke-width="2.1" stroke-linecap="round"/>
  </g>
`;

const SVG_SUPPORT_FEMALE = `
  <defs>
    <linearGradient id="bg12" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#DCFCE7"/>
      <stop offset="100%" stop-color="#BBF7D0"/>
    </linearGradient>
    <clipPath id="c12"><circle cx="60" cy="60" r="60"/></clipPath>
  </defs>
  <g clip-path="url(#c12)">
    <rect width="120" height="120" fill="url(#bg12)"/>
    <!-- Cardigan -->
    <path d="M16 122 C20 94 36 86 60 86 C84 86 100 94 104 122 Z" fill="#166534"/>
    <!-- Sage/Emerald Hijab -->
    <path d="M29 58 C29 27 42 19 60 19 C78 19 91 27 91 58 C91 80 85 98 76 110 L44 110 C35 98 29 80 29 58 Z" fill="#059669"/>
    <path d="M36 82 C46 95 54 102 60 104 C66 102 74 95 84 82 L80 112 L40 112 Z" fill="#047857"/>
    <!-- Face -->
    <ellipse cx="60" cy="56" rx="18.5" ry="21.5" fill="#F2C39B"/>
    <path d="M41 53 C43 39 51 34 60 34 C69 34 77 39 79 53 C75 44 68 41 60 41 C52 41 45 44 41 53 Z" fill="#ECFDF5"/>
    <circle cx="53" cy="55" r="2.4" fill="#1E293B"/>
    <circle cx="67" cy="55" r="2.4" fill="#1E293B"/>
    <path d="M49 50 Q53 48 57 50" fill="none" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M63 50 Q67 48 71 50" fill="none" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
    <circle cx="47" cy="61" r="2.8" fill="#FDA4AF" opacity="0.4"/>
    <circle cx="73" cy="61" r="2.8" fill="#FDA4AF" opacity="0.4"/>
    <path d="M54 66 Q60 72 66 66" fill="none" stroke="#9F1239" stroke-width="2.2" stroke-linecap="round"/>
  </g>
`;

export const HR_CARTOON_AVATARS: readonly HrCartoonAvatarOption[] = [
  {
    id: "saudi-exec",
    labelAr: "مدير تنفيذي",
    labelEn: "Saudi Executive",
    roleTagAr: "قيادي",
    category: "male",
    dataUrl: toSvgDataUrl(SVG_SAUDI_EXEC),
  },
  {
    id: "saudi-hr",
    labelAr: "أخصائي موارد",
    labelEn: "HR Specialist",
    roleTagAr: "موارد بشرية",
    category: "male",
    dataUrl: toSvgDataUrl(SVG_SAUDI_HR),
  },
  {
    id: "corp-manager",
    labelAr: "مدير إداري",
    labelEn: "Corporate Manager",
    roleTagAr: "إدارة ومالية",
    category: "male",
    dataUrl: toSvgDataUrl(SVG_CORP_MANAGER),
  },
  {
    id: "teacher-male",
    labelAr: "معلم / أكاديمي",
    labelEn: "Educator",
    roleTagAr: "تعليمي",
    category: "male",
    dataUrl: toSvgDataUrl(SVG_TEACHER_MALE),
  },
  {
    id: "tech-engineer",
    labelAr: "مهندس تقنية",
    labelEn: "Tech Engineer",
    roleTagAr: "تقنية",
    category: "male",
    dataUrl: toSvgDataUrl(SVG_TECH_ENGINEER),
  },
  {
    id: "ops-specialist",
    labelAr: "أخصائي عمليات",
    labelEn: "Operations Staff",
    roleTagAr: "عمليات",
    category: "male",
    dataUrl: toSvgDataUrl(SVG_OPS_SPECIALIST),
  },
  {
    id: "exec-female",
    labelAr: "مديرة تنفيذية",
    labelEn: "Executive Director",
    roleTagAr: "قيادية",
    category: "female",
    dataUrl: toSvgDataUrl(SVG_EXEC_FEMALE),
  },
  {
    id: "hr-female",
    labelAr: "أخصائية موارد",
    labelEn: "HR Specialist (F)",
    roleTagAr: "موارد بشرية",
    category: "female",
    dataUrl: toSvgDataUrl(SVG_HR_FEMALE),
  },
  {
    id: "teacher-female",
    labelAr: "معلمة / مشرفة",
    labelEn: "Educator (F)",
    roleTagAr: "تعليمية",
    category: "female",
    dataUrl: toSvgDataUrl(SVG_TEACHER_FEMALE),
  },
  {
    id: "finance-female",
    labelAr: "محاسبة ومالية",
    labelEn: "Finance Analyst",
    roleTagAr: "مالية",
    category: "female",
    dataUrl: toSvgDataUrl(SVG_FINANCE_FEMALE),
  },
  {
    id: "tech-female",
    labelAr: "أخصائية تقنية",
    labelEn: "Tech Specialist (F)",
    roleTagAr: "تقنية",
    category: "female",
    dataUrl: toSvgDataUrl(SVG_TECH_FEMALE),
  },
  {
    id: "support-female",
    labelAr: "منسقة ودعم",
    labelEn: "Coordinator",
    roleTagAr: "دعم وعلاقات",
    category: "female",
    dataUrl: toSvgDataUrl(SVG_SUPPORT_FEMALE),
  },
];

/**
 * Deterministically picks a clean built-in HR cartoon avatar as a safe fallback
 * when an employee has no custom uploaded photo yet (zero external Unsplash requests).
 */
export function getDefaultHrCartoonAvatar(
  gender?: string | null,
  seed?: string | null,
): string {
  const normalizedGender = String(gender || "").trim().toLowerCase();
  const isFemale =
    normalizedGender === "female" ||
    normalizedGender === "f" ||
    normalizedGender === "أنثى" ||
    normalizedGender === "انثى";

  const pool = isFemale
    ? HR_CARTOON_AVATARS.filter((a) => a.category === "female")
    : HR_CARTOON_AVATARS.filter((a) => a.category === "male");

  if (!seed) return pool[0].dataUrl;

  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length].dataUrl;
}
