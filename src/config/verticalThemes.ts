import type { BusinessType } from '../types';

export interface VerticalTheme {
  primaryBtn: string;
  activeNav: string;
  iconBox: string;
  softSurface: string;
  heroGradient: string;
  topAccentBorder: string;
  cardSelected: string;
  accentText: string;
  accentLink: string;
  ringFocus: string;
  headerTopRule: string;
  brandIconBg: string;
  checkboxTint: string;
}

export const VERTICAL_THEMES: Record<BusinessType, VerticalTheme> = {
  vegetable_market: {
    primaryBtn: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs',
    activeNav: 'bg-emerald-600 text-white shadow-xs',
    iconBox: 'bg-emerald-100 text-emerald-700',
    softSurface: 'bg-emerald-50/70 border-emerald-200',
    heroGradient: 'bg-gradient-to-r from-emerald-50 via-teal-50/60 to-white border-emerald-200/80',
    topAccentBorder: 'border-t-2 border-t-emerald-500',
    cardSelected: 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600',
    accentText: 'text-emerald-700',
    accentLink: 'text-emerald-700 hover:text-emerald-800 hover:underline',
    ringFocus: 'focus:ring-emerald-600',
    headerTopRule: 'border-t-[3px] border-t-emerald-500',
    brandIconBg: 'bg-emerald-500 text-white',
    checkboxTint: 'text-emerald-600 focus:ring-emerald-600',
  },
  medical_shop: {
    primaryBtn: 'bg-sky-600 hover:bg-sky-700 text-white shadow-xs',
    activeNav: 'bg-sky-600 text-white shadow-xs',
    iconBox: 'bg-sky-100 text-sky-700',
    softSurface: 'bg-sky-50/70 border-sky-200',
    heroGradient: 'bg-gradient-to-r from-sky-50 via-cyan-50/60 to-white border-sky-200/80',
    topAccentBorder: 'border-t-2 border-t-sky-500',
    cardSelected: 'border-sky-600 bg-sky-50/70 ring-1 ring-sky-600',
    accentText: 'text-sky-700',
    accentLink: 'text-sky-700 hover:text-sky-800 hover:underline',
    ringFocus: 'focus:ring-sky-600',
    headerTopRule: 'border-t-[3px] border-t-sky-500',
    brandIconBg: 'bg-sky-500 text-white',
    checkboxTint: 'text-sky-600 focus:ring-sky-600',
  },
  hardware_store: {
    primaryBtn: 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs',
    activeNav: 'bg-indigo-600 text-white shadow-xs',
    iconBox: 'bg-indigo-100 text-indigo-700',
    softSurface: 'bg-indigo-50/70 border-indigo-200',
    heroGradient: 'bg-gradient-to-r from-indigo-50 via-amber-50/40 to-white border-indigo-200/80',
    topAccentBorder: 'border-t-2 border-t-indigo-500',
    cardSelected: 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600',
    accentText: 'text-indigo-700',
    accentLink: 'text-indigo-700 hover:text-indigo-800 hover:underline',
    ringFocus: 'focus:ring-indigo-600',
    headerTopRule: 'border-t-[3px] border-t-indigo-500',
    brandIconBg: 'bg-indigo-500 text-white',
    checkboxTint: 'text-indigo-600 focus:ring-indigo-600',
  },
  clothing_boutique: {
    primaryBtn: 'bg-rose-600 hover:bg-rose-700 text-white shadow-xs',
    activeNav: 'bg-rose-600 text-white shadow-xs',
    iconBox: 'bg-rose-100 text-rose-700',
    softSurface: 'bg-rose-50/70 border-rose-200',
    heroGradient: 'bg-gradient-to-r from-rose-50 via-fuchsia-50/40 to-white border-rose-200/80',
    topAccentBorder: 'border-t-2 border-t-rose-500',
    cardSelected: 'border-rose-600 bg-rose-50/70 ring-1 ring-rose-600',
    accentText: 'text-rose-700',
    accentLink: 'text-rose-700 hover:text-rose-800 hover:underline',
    ringFocus: 'focus:ring-rose-600',
    headerTopRule: 'border-t-[3px] border-t-rose-500',
    brandIconBg: 'bg-rose-500 text-white',
    checkboxTint: 'text-rose-600 focus:ring-rose-600',
  },
};

export const CHART_BAR_COLORS = [
  'bg-teal-600',
  'bg-sky-600',
  'bg-indigo-600',
  'bg-amber-500',
  'bg-rose-500',
  'bg-emerald-600',
] as const;

export const AVATAR_TILE_PALETTE = [
  'bg-teal-100 text-teal-800 border-teal-200',
  'bg-sky-100 text-sky-800 border-sky-200',
  'bg-indigo-100 text-indigo-800 border-indigo-200',
  'bg-amber-100 text-amber-800 border-amber-200',
  'bg-rose-100 text-rose-800 border-rose-200',
  'bg-emerald-100 text-emerald-800 border-emerald-200',
] as const;

export function pickAvatarTile(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TILE_PALETTE[hash % AVATAR_TILE_PALETTE.length];
}
