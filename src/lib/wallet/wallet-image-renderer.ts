import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import {
  getVerticalPreset,
  inferMerchantVertical,
  type StampIconId,
} from '@/lib/presets/business-verticals';
import type { CardGradientConfig, CardPattern, Merchant } from '@/types/domain';

export interface HeroRenderOptions {
  stamps?: number;
  needed?: number;
  tier?: string;
}

export interface AppleStripRenderOptions {
  stamps?: number;
  needed?: number;
  tier?: string;
  reward?: string;
}

const FONT_FAMILY_NAME = 'Plus Jakarta Sans';
const FONT_STACK = `'${FONT_FAMILY_NAME}', sans-serif`;

let cachedBundledFonts: string[] | null = null;

function resolveBundledFontFiles(): string[] {
  if (cachedBundledFonts !== null) {
    return cachedBundledFonts;
  }

  const cwd = process.cwd();
  const candidates = [
    path.join(cwd, 'public', 'fonts', 'PlusJakartaSans-Regular.ttf'),
    path.join(cwd, 'public', 'fonts', 'PlusJakartaSans-SemiBold.ttf'),
    path.join(cwd, 'public', 'fonts', 'PlusJakartaSans-Bold.ttf'),
  ];

  const found = candidates.filter((filePath) => {
    try {
      return fs.existsSync(filePath);
    } catch {
      return false;
    }
  });

  if (found.length > 0) {
    cachedBundledFonts = found;
    return found;
  }

  // Secondary deterministic fallback: Next.js bundled Noto Sans TTF if present
  const notoFallback = path.join(
    cwd,
    'node_modules',
    'next',
    'dist',
    'compiled',
    '@vercel',
    'og',
    'noto-sans-v27-latin-regular.ttf'
  );
  try {
    if (fs.existsSync(notoFallback)) {
      cachedBundledFonts = [notoFallback];
      return cachedBundledFonts;
    }
  } catch {
    // Ignore fs errors and fall back to system fonts
  }

  cachedBundledFonts = [];
  return cachedBundledFonts;
}

const STAMP_ICON_PATHS: Record<StampIconId, string> = {
  coffee:
    'M17 8h1a4 4 0 1 1 0 8h-1 M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z M6 2v2 M10 2v2 M14 2v2',
  scissors:
    'M6 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z M6 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z M20 4L8.12 15.88 M14.47 14.48L20 20 M8.12 8.12L12 12',
  sparkles:
    'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16Z',
  utensils:
    'M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2 M7 2v20 M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7',
  dumbbell:
    'M6.5 6.5h11 M6.5 17.5h11 M3 10v4 M21 10v4 M6 7v10 M18 7v10',
  'shopping-bag':
    'M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z M3 6h18 M16 10a4 4 0 0 1-8 0',
  'paw-print':
    'M11 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z M5 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z M17 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z M7 16c0-2.5 2-4 5-4s5 1.5 5 4c0 1.8-1.5 3-3.2 3-.8 0-1.3-.3-1.8-.3s-1 .3-1.8.3C8.5 19 7 17.8 7 16Z',
  car:
    'M5 17h14v-5l-2-5H7L5 12v5Z M7 17v2 M17 17v2 M7.5 13.5h.01 M16.5 13.5h.01',
  star:
    'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2Z',
};

const CHECK_ICON_PATH = 'M5 12.5l4.2 4.2L19 7.5';
const CROWN_ICON_PATH = 'M3 18h18v2H3v-2Zm0-2l2-9 4.5 4L12 5l2.5 6L19 7l2 9H3Z';

function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeHex(color: string | undefined | null, fallback: string): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function getInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return 'FZ';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function angleToLinearCoords(angleDeg = 160): { x1: string; y1: string; x2: string; y2: string } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const x1 = Math.round((50 - dx * 50) * 10) / 10;
  const y1 = Math.round((50 - dy * 50) * 10) / 10;
  const x2 = Math.round((50 + dx * 50) * 10) / 10;
  const y2 = Math.round((50 + dy * 50) * 10) / 10;
  return { x1: `${x1}%`, y1: `${y1}%`, x2: `${x2}%`, y2: `${y2}%` };
}

function resolvePalette(merchant: Merchant) {
  const verticalId = inferMerchantVertical(merchant);
  const preset = getVerticalPreset(verticalId);
  const brand = sanitizeHex(merchant.brand_color, preset.defaultBrandColor);
  const secondary = sanitizeHex(merchant.secondary_color, preset.defaultSecondaryColor);
  const gradient: CardGradientConfig = merchant.card_gradient?.from
    ? {
        preset: merchant.card_gradient.preset || preset.defaultGradient.preset,
        from: sanitizeHex(merchant.card_gradient.from, preset.defaultGradient.from),
        via: merchant.card_gradient.via
          ? sanitizeHex(merchant.card_gradient.via, preset.defaultGradient.via ?? '#101014')
          : undefined,
        to: sanitizeHex(merchant.card_gradient.to, preset.defaultGradient.to),
        angle: merchant.card_gradient.angle ?? preset.defaultGradient.angle ?? 160,
      }
    : preset.defaultGradient;

  const pattern: CardPattern = merchant.card_pattern ?? 'guilloche';

  return {
    verticalId,
    preset,
    brand,
    secondary,
    gradient,
    pattern,
    iconPath: STAMP_ICON_PATHS[preset.stampIcon] ?? STAMP_ICON_PATHS.star,
  };
}

function svgToPng(svg: string): Buffer {
  const fontFiles = resolveBundledFontFiles();
  const hasBundledFonts = fontFiles.length > 0;
  const isPlusJakarta =
    hasBundledFonts && fontFiles.some((f) => path.basename(f).startsWith('PlusJakartaSans'));

  const resvg = new Resvg(svg, {
    shapeRendering: 2,
    textRendering: 2,
    font: hasBundledFonts
      ? {
          fontFiles,
          loadSystemFonts: false,
          defaultFontFamily: isPlusJakarta ? FONT_FAMILY_NAME : 'Noto Sans',
          sansSerifFamily: isPlusJakarta ? FONT_FAMILY_NAME : 'Noto Sans',
        }
      : {
          loadSystemFonts: true,
          defaultFontFamily: 'sans-serif',
        },
  });

  const rendered = resvg.render();
  return Buffer.from(rendered.asPng());
}

interface TierVisualStyle {
  label: string;
  accent: string;
  stroke: string;
  bgOpacity: string;
}

function resolveTierStyle(tier: string | undefined, brandColor: string): TierVisualStyle {
  const raw = (tier ?? 'bronze').trim().toLowerCase();
  switch (raw) {
    case 'champion':
      return {
        label: 'CHAMPION VIP',
        accent: '#E9D5FF',
        stroke: '#C084FC',
        bgOpacity: '0.20',
      };
    case 'gold':
      return {
        label: 'GOLD VIP',
        accent: '#FDE68A',
        stroke: '#EAB308',
        bgOpacity: '0.18',
      };
    case 'silver':
      return {
        label: 'SILVER ELITE',
        accent: '#E2E8F0',
        stroke: '#94A3B8',
        bgOpacity: '0.16',
      };
    case 'bronze':
    default:
      return {
        label: 'MIEMBRO VIP',
        accent: brandColor,
        stroke: brandColor,
        bgOpacity: '0.16',
      };
  }
}

function renderPatternDefsAndLayer(
  pattern: CardPattern,
  brand: string,
  width: number,
  height: number,
  idPrefix: string
): { defs: string; layer: string } {
  switch (pattern) {
    case 'carbon_fiber':
      return {
        defs: `<pattern id="${idPrefix}Pat" width="16" height="16" patternUnits="userSpaceOnUse">
      <rect width="8" height="8" fill="#ffffff" fill-opacity="0.025"/>
      <rect x="8" y="8" width="8" height="8" fill="#ffffff" fill-opacity="0.025"/>
      <line x1="0" y1="0" x2="8" y2="8" stroke="${brand}" stroke-opacity="0.08" stroke-width="0.8"/>
    </pattern>`,
        layer: `<rect width="${width}" height="${height}" fill="url(#${idPrefix}Pat)"/>`,
      };

    case 'grid_matrix':
      return {
        defs: `<pattern id="${idPrefix}Pat" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#ffffff" stroke-opacity="0.045" stroke-width="0.9"/>
      <circle cx="16" cy="16" r="1.1" fill="${brand}" fill-opacity="0.16"/>
    </pattern>`,
        layer: `<rect width="${width}" height="${height}" fill="url(#${idPrefix}Pat)"/>`,
      };

    case 'brushed_titanium':
      return {
        defs: `<pattern id="${idPrefix}Pat" width="120" height="6" patternUnits="userSpaceOnUse">
      <line x1="0" y1="1.5" x2="120" y2="1.5" stroke="#ffffff" stroke-opacity="0.04" stroke-width="0.8"/>
      <line x1="0" y1="4.5" x2="120" y2="4.5" stroke="${brand}" stroke-opacity="0.05" stroke-width="0.6"/>
    </pattern>`,
        layer: `<rect width="${width}" height="${height}" fill="url(#${idPrefix}Pat)"/>`,
      };

    case 'luxury_filigree':
      return {
        defs: `<pattern id="${idPrefix}Pat" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M24 0 L48 24 L24 48 L0 24 Z" fill="none" stroke="${brand}" stroke-opacity="0.065" stroke-width="0.8"/>
    </pattern>`,
        layer: `<rect width="${width}" height="${height}" fill="url(#${idPrefix}Pat)"/>
  <rect x="14" y="14" width="${width - 28}" height="${height - 28}" rx="14" fill="none" stroke="${brand}" stroke-opacity="0.16" stroke-width="1"/>`,
      };

    case 'guilloche':
    default: {
      const cx = Math.round(width * 0.88);
      const cy = Math.round(height * 0.44);
      const r1 = Math.round(Math.max(width, height) * 0.25);
      const r2 = Math.round(r1 * 0.78);
      const r3 = Math.round(r1 * 0.56);
      return {
        defs: `<pattern id="${idPrefix}Pat" width="60" height="60" patternUnits="userSpaceOnUse">
      <path d="M 0 30 Q 15 12 30 30 T 60 30" fill="none" stroke="${brand}" stroke-opacity="0.055" stroke-width="0.9"/>
      <path d="M 0 38 Q 15 20 30 38 T 60 38" fill="none" stroke="#ffffff" stroke-opacity="0.03" stroke-width="0.7"/>
    </pattern>`,
        layer: `<rect width="${width}" height="${height}" fill="url(#${idPrefix}Pat)"/>
  <circle cx="${cx}" cy="${cy}" r="${r1}" fill="none" stroke="${brand}" stroke-opacity="0.14" stroke-width="1.2"/>
  <circle cx="${cx}" cy="${cy}" r="${r2}" fill="none" stroke="${brand}" stroke-opacity="0.18" stroke-width="0.9" stroke-dasharray="6 5"/>
  <circle cx="${cx}" cy="${cy}" r="${r3}" fill="none" stroke="#ffffff" stroke-opacity="0.07" stroke-width="0.9"/>`,
      };
    }
  }
}

export function renderGoogleHeroPng(merchant: Merchant, options: HeroRenderOptions = {}): Buffer {
  const width = 1032;
  const height = 336;
  const { preset, brand, gradient, pattern, iconPath } = resolvePalette(merchant);

  const needed = Math.max(1, Math.min(30, Math.round(options.needed ?? merchant.stamps_needed ?? 10)));
  const stamps = Math.max(0, Math.min(needed, Math.round(options.stamps ?? 0)));
  const isRewardReady = stamps >= needed;
  const tierStyle = resolveTierStyle(options.tier, brand);

  const rawName = (merchant.name || 'Fidelizia Partner').trim();
  const displayName = truncateText(rawName, 34);
  const merchantName = escapeXml(displayName);
  const nameFontSize =
    displayName.length <= 18 ? 38 : displayName.length <= 24 ? 32 : displayName.length <= 29 ? 27 : 23;

  const subtitle = escapeXml(truncateText(preset.label.toUpperCase(), 38));
  const statusText = escapeXml(
    isRewardReady
      ? '¡Recompensa lista para canjear!'
      : `Faltan ${needed - stamps} ${needed - stamps === 1 ? 'sello' : 'sellos'} para tu premio`
  );

  const gradCoords = angleToLinearCoords(gradient.angle ?? 155);
  const { defs: patDefs, layer: patLayer } = renderPatternDefsAndLayer(
    pattern,
    brand,
    width,
    height,
    'hero'
  );

  // Build visual stamp medallions inside a recessed luxury tray (x=48..984, y=194..294)
  const trayX = 48;
  const trayY = 196;
  const trayW = 936;
  const trayH = 98;
  const maxMedallions = 20;
  const renderAsMedallions = needed <= maxMedallions;

  const medallionParts: string[] = [];
  if (renderAsMedallions) {
    const cols = needed <= 12 ? needed : Math.ceil(needed / 2);
    const rows = needed <= 12 ? 1 : 2;
    const innerPadX = 32;
    const availW = trayW - innerPadX * 2;
    const r = rows === 1 ? Math.min(26, Math.max(18, Math.floor(availW / (cols * 2.55)))) : 16;
    const stepX = cols > 1 ? (availW - r * 2) / (cols - 1) : 0;
    const row1Y = rows === 1 ? trayY + 50 : trayY + 30;
    const row2Y = trayY + 70;

    for (let i = 0; i < needed; i++) {
      const row = rows === 1 ? 0 : Math.floor(i / cols);
      const col = rows === 1 ? i : i % cols;
      const cx = Math.round((trayX + innerPadX + r + col * stepX) * 10) / 10;
      const cy = row === 0 ? row1Y : row2Y;
      const isFilled = i < stamps;
      const isNext = i === stamps && !isRewardReady;
      const isGoal = i === needed - 1;

      if (isFilled) {
        const iconScale = (r * 1.05) / 24;
        const iconTx = Math.round((cx - 12 * iconScale) * 10) / 10;
        const iconTy = Math.round((cy - 12 * iconScale) * 10) / 10;
        medallionParts.push(
          `<g>
            <circle cx="${cx}" cy="${cy}" r="${r + 3}" fill="${brand}" fill-opacity="0.16"/>
            <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#medalFill)" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1.4"/>
            <circle cx="${cx}" cy="${cy}" r="${Math.max(4, r - 3.5)}" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="0.8"/>
            <g transform="translate(${iconTx}, ${iconTy}) scale(${iconScale.toFixed(3)})">
              <path d="${CHECK_ICON_PATH}" fill="none" stroke="#ffffff" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/>
            </g>
          </g>`
        );
      } else if (isGoal) {
        const starScale = (r * 0.96) / 24;
        const starTx = Math.round((cx - 12 * starScale) * 10) / 10;
        const starTy = Math.round((cy - 12 * starScale) * 10) / 10;
        medallionParts.push(
          `<g>
            <circle cx="${cx}" cy="${cy}" r="${r}" fill="#000000" fill-opacity="0.44" stroke="${brand}" stroke-opacity="${
              isNext ? '0.9' : '0.62'
            }" stroke-width="${isNext ? '1.8' : '1.2'}"${isNext ? ' stroke-dasharray="4 3"' : ''}/>
            <g transform="translate(${starTx}, ${starTy}) scale(${starScale.toFixed(3)})">
              <path d="${STAMP_ICON_PATHS.star}" fill="${brand}" fill-opacity="0.25" stroke="${brand}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
            </g>
          </g>`
        );
      } else {
        const label = String(i + 1);
        const fontSize = rows === 1 ? 13 : 10;
        medallionParts.push(
          `<g>
            <circle cx="${cx}" cy="${cy}" r="${r}" fill="#000000" fill-opacity="0.42" stroke="${
              isNext ? brand : '#ffffff'
            }" stroke-opacity="${isNext ? '0.85' : '0.18'}" stroke-width="${
              isNext ? '1.8' : '1.1'
            }"${isNext ? ' stroke-dasharray="4 3"' : ''}/>
            <text x="${cx}" y="${cy + Math.round(fontSize * 0.36)}" text-anchor="middle" font-family="${FONT_STACK}" font-size="${fontSize}" font-weight="700" fill="${
              isNext ? brand : '#ffffff'
            }" fill-opacity="${isNext ? '0.92' : '0.40'}">${label}</text>
          </g>`
        );
      }
    }
  } else {
    // High-count (>20) sleek precision rail
    const barX = trayX + 28;
    const barY = trayY + 42;
    const barW = trayW - 56;
    const fillW = Math.max(stamps > 0 ? 18 : 0, Math.round((barW * stamps) / needed));
    medallionParts.push(
      `<rect x="${barX}" y="${barY}" width="${barW}" height="18" rx="9" fill="#000000" fill-opacity="0.45" stroke="#ffffff" stroke-opacity="0.16" stroke-width="1"/>
      ${fillW > 0 ? `<rect x="${barX}" y="${barY}" width="${fillW}" height="18" rx="9" fill="url(#medalFill)"/>` : ''}`
    );
  }

  const tierPillW = Math.max(176, Math.min(240, tierStyle.label.length * 11 + 58));
  const tierPillX = width - 48 - tierPillW;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="${gradCoords.x1}" y1="${gradCoords.y1}" x2="${gradCoords.x2}" y2="${gradCoords.y2}">
      <stop offset="0%" stop-color="${gradient.from}"/>
      ${gradient.via ? `<stop offset="52%" stop-color="${gradient.via}"/>` : ''}
      <stop offset="100%" stop-color="${gradient.to}"/>
    </linearGradient>
    <radialGradient id="glow" cx="84%" cy="18%" r="58%">
      <stop offset="0%" stop-color="${brand}" stop-opacity="0.28"/>
      <stop offset="60%" stop-color="${brand}" stop-opacity="0.07"/>
      <stop offset="100%" stop-color="${brand}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="topSheen" x1="0%" y1="0%" x2="100%" y2="45%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.09"/>
      <stop offset="45%" stop-color="#ffffff" stop-opacity="0.01"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0.22"/>
    </linearGradient>
    <linearGradient id="medalFill" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${brand}"/>
      <stop offset="100%" stop-color="${brand}" stop-opacity="0.72"/>
    </linearGradient>
    <linearGradient id="rimStroke" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.32"/>
      <stop offset="45%" stop-color="${brand}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0.14"/>
    </linearGradient>
    ${patDefs}
  </defs>

  <rect width="${width}" height="${height}" fill="url(#bg)"/>
  ${patLayer}
  <rect width="${width}" height="${height}" fill="url(#glow)"/>
  <rect width="${width}" height="${height}" fill="url(#topSheen)"/>

  <!-- Metallic hairline outer frame -->
  <rect x="8" y="8" width="${width - 16}" height="${height - 16}" rx="18" fill="none" stroke="url(#rimStroke)" stroke-width="1.2"/>

  <!-- Bespoke vertical emblem -->
  <g transform="translate(48, 42)">
    <rect x="0" y="0" width="82" height="82" rx="22" fill="#000000" fill-opacity="0.36" stroke="${brand}" stroke-opacity="0.65" stroke-width="1.5"/>
    <rect x="4" y="4" width="74" height="74" rx="18" fill="${brand}" fill-opacity="0.12" stroke="#ffffff" stroke-opacity="0.14" stroke-width="0.8"/>
    <g transform="translate(19, 19) scale(1.83)">
      <path d="${iconPath}" fill="none" stroke="${brand}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
  </g>

  <!-- Auto-sized Merchant Name & Vertical Subtitle -->
  <text x="150" y="82" font-family="${FONT_STACK}" font-size="${nameFontSize}" font-weight="700" fill="#ffffff" letter-spacing="-0.4">${merchantName}</text>
  <circle cx="155" cy="108" r="3.5" fill="${brand}"/>
  <text x="167" y="113" font-family="${FONT_STACK}" font-size="14" font-weight="600" fill="#ffffff" fill-opacity="0.72" letter-spacing="1.6">${subtitle}</text>

  <!-- Metallic VIP Tier Pill -->
  <g transform="translate(${tierPillX}, 46)">
    <rect x="0" y="0" width="${tierPillW}" height="40" rx="20" fill="${tierStyle.stroke}" fill-opacity="${tierStyle.bgOpacity}" stroke="${tierStyle.stroke}" stroke-opacity="0.75" stroke-width="1.3"/>
    <g transform="translate(16, 11) scale(0.75)">
      <path d="${CROWN_ICON_PATH}" fill="${tierStyle.accent}"/>
    </g>
    <text x="${Math.round(tierPillW / 2) + 10}" y="25" text-anchor="middle" font-family="${FONT_STACK}" font-size="13" font-weight="700" letter-spacing="1.6" fill="${tierStyle.accent}">${escapeXml(tierStyle.label)}</text>
  </g>

  <!-- Progress Header Row -->
  <text x="52" y="176" font-family="${FONT_STACK}" font-size="13" font-weight="700" fill="#ffffff" fill-opacity="0.66" letter-spacing="1.8">${
    isRewardReady ? 'RECOMPENSA DESBLOQUEADA' : 'PROGRESO DE SELLOS'
  }</text>
  <text x="980" y="176" text-anchor="end" font-family="${FONT_STACK}" font-size="18" font-weight="700" fill="${brand}">${stamps} / ${needed}</text>

  <!-- Recessed Stamp Medallion Tray -->
  <rect x="${trayX}" y="${trayY}" width="${trayW}" height="${trayH}" rx="20" fill="#000000" fill-opacity="0.34" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1.1"/>
  ${medallionParts.join('\n  ')}

  <!-- Status Footer -->
  <text x="52" y="317" font-family="${FONT_STACK}" font-size="13" font-weight="600" fill="#ffffff" fill-opacity="0.64">${statusText}</text>
  <text x="980" y="317" text-anchor="end" font-family="${FONT_STACK}" font-size="12" font-weight="600" fill="${brand}" fill-opacity="0.82" letter-spacing="1.4">FIDELIZIA PASS</text>
</svg>`;

  return svgToPng(svg);
}

export function renderMerchantLogoPng(merchant: Merchant, width = 660, height = 660): Buffer {
  const { brand, gradient, iconPath } = resolvePalette(merchant);
  const initials = escapeXml(getInitials(merchant.name || 'Fidelizia'));
  const cx = width / 2;
  const cy = height / 2;
  const minDim = Math.min(width, height);
  const isCompactIcon = minDim <= 80;
  const radius = minDim * 0.42;
  const cornerRadius = Math.round(minDim * 0.22);
  const gradCoords = angleToLinearCoords(gradient.angle ?? 145);

  if (isCompactIcon) {
    // Razor-sharp compact emblem with zero illegible micro-text
    const iconScale = (minDim * 0.52) / 24;
    const iconTx = Math.round((cx - 12 * iconScale) * 10) / 10;
    const iconTy = Math.round((cy - 12 * iconScale) * 10) / 10;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="iconBg" x1="${gradCoords.x1}" y1="${gradCoords.y1}" x2="${gradCoords.x2}" y2="${gradCoords.y2}">
      <stop offset="0%" stop-color="${gradient.from}"/>
      <stop offset="100%" stop-color="${gradient.to}"/>
    </linearGradient>
    <radialGradient id="iconGlow" cx="50%" cy="28%" r="65%">
      <stop offset="0%" stop-color="${brand}" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="${brand}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${width}" height="${height}" rx="${cornerRadius}" fill="url(#iconBg)"/>
  <rect width="${width}" height="${height}" rx="${cornerRadius}" fill="url(#iconGlow)"/>
  <rect x="1.5" y="1.5" width="${width - 3}" height="${height - 3}" rx="${Math.max(2, cornerRadius - 1)}" fill="none" stroke="${brand}" stroke-opacity="0.7" stroke-width="1.5"/>
  <g transform="translate(${iconTx}, ${iconTy}) scale(${iconScale.toFixed(3)})">
    <path d="${iconPath}" fill="none" stroke="${brand}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>`;
    return svgToPng(svg);
  }

  const iconScale = (minDim * 0.28) / 24;
  const iconTx = Math.round((cx - 12 * iconScale) * 10) / 10;
  const iconTy = Math.round((cy - minDim * 0.25) * 10) / 10;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="logoBg" x1="${gradCoords.x1}" y1="${gradCoords.y1}" x2="${gradCoords.x2}" y2="${gradCoords.y2}">
      <stop offset="0%" stop-color="${gradient.from}"/>
      ${gradient.via ? `<stop offset="50%" stop-color="${gradient.via}"/>` : ''}
      <stop offset="100%" stop-color="${gradient.to}"/>
    </linearGradient>
    <radialGradient id="logoGlow" cx="50%" cy="30%" r="62%">
      <stop offset="0%" stop-color="${brand}" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="${brand}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="logoRim" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.35"/>
      <stop offset="50%" stop-color="${brand}" stop-opacity="0.7"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0.18"/>
    </linearGradient>
  </defs>

  <rect width="${width}" height="${height}" rx="${cornerRadius}" fill="url(#logoBg)"/>
  <rect width="${width}" height="${height}" rx="${cornerRadius}" fill="url(#logoGlow)"/>
  <rect x="${Math.round(minDim * 0.025)}" y="${Math.round(minDim * 0.025)}" width="${Math.round(width - minDim * 0.05)}" height="${Math.round(height - minDim * 0.05)}" rx="${Math.round(cornerRadius * 0.88)}" fill="none" stroke="url(#logoRim)" stroke-width="${Math.max(2, Math.round(minDim * 0.008))}"/>

  <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${brand}" stroke-opacity="0.45" stroke-width="${Math.max(3, Math.round(minDim * 0.01))}"/>
  <circle cx="${cx}" cy="${cy}" r="${radius * 0.88}" fill="none" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1.5" stroke-dasharray="6 6"/>

  <g transform="translate(${iconTx}, ${iconTy}) scale(${iconScale.toFixed(3)})">
    <path d="${iconPath}" fill="none" stroke="${brand}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  </g>

  <text x="${cx}" y="${Math.round(cy + minDim * 0.25)}" text-anchor="middle" font-family="${FONT_STACK}" font-size="${Math.round(minDim * 0.22)}" font-weight="700" letter-spacing="${Math.round(minDim * 0.012)}" fill="#ffffff">${initials}</text>
</svg>`;

  return svgToPng(svg);
}

export function renderAppleStripPng(
  merchant: Merchant,
  options: AppleStripRenderOptions = {},
  scale: 1 | 2 = 2
): Buffer {
  const baseW = 375;
  const baseH = 123;
  const width = baseW * scale;
  const height = baseH * scale;

  const { preset, brand, gradient, pattern } = resolvePalette(merchant);
  const needed = Math.max(1, Math.min(20, Math.round(options.needed ?? merchant.stamps_needed ?? 10)));
  const stamps = Math.max(0, Math.min(needed, Math.round(options.stamps ?? 0)));
  const isRewardReady = stamps >= needed;
  const reward = escapeXml(
    truncateText(options.reward ?? merchant.reward_description ?? preset.defaultReward, 42)
  );
  const tierStyle = resolveTierStyle(options.tier, brand);
  const gradCoords = angleToLinearCoords(gradient.angle ?? 155);
  const { defs: patDefs, layer: patLayer } = renderPatternDefsAndLayer(
    pattern,
    brand,
    baseW,
    baseH,
    'strip'
  );

  // Layout luminous filled vs recessed empty medallions cleanly inside 375x123
  const cols = needed <= 10 ? needed : Math.ceil(needed / 2);
  const rows = needed <= 10 ? 1 : 2;
  const startX = 22;
  const availW = baseW - startX * 2;
  const circleR = rows === 1 ? Math.min(13.5, Math.max(9.5, Math.floor(availW / (cols * 2.55)))) : 9;
  const stepX = cols > 1 ? (availW - circleR * 2) / (cols - 1) : 0;
  const row1Y = rows === 1 ? 61 : 47;
  const row2Y = 73;

  const medallions: string[] = [];
  for (let i = 0; i < needed; i++) {
    const row = rows === 1 ? 0 : Math.floor(i / cols);
    const col = rows === 1 ? i : i % cols;
    const cx = Math.round((startX + circleR + col * stepX) * 10) / 10;
    const cy = row === 0 ? row1Y : row2Y;
    const isFilled = i < stamps;
    const isNext = i === stamps && !isRewardReady;
    const isGoal = i === needed - 1;

    if (isFilled) {
      const iconScale = (circleR * 1.05) / 24;
      const iconTx = Math.round((cx - 12 * iconScale) * 10) / 10;
      const iconTy = Math.round((cy - 12 * iconScale) * 10) / 10;
      medallions.push(
        `<g>
          <circle cx="${cx}" cy="${cy}" r="${circleR + 2}" fill="${brand}" fill-opacity="0.22"/>
          <circle cx="${cx}" cy="${cy}" r="${circleR}" fill="url(#stripMedal)" stroke="#ffffff" stroke-opacity="0.58" stroke-width="0.95"/>
          <g transform="translate(${iconTx}, ${iconTy}) scale(${iconScale.toFixed(3)})">
            <path d="${CHECK_ICON_PATH}" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
          </g>
        </g>`
      );
    } else if (isGoal) {
      const starScale = (circleR * 0.96) / 24;
      const starTx = Math.round((cx - 12 * starScale) * 10) / 10;
      const starTy = Math.round((cy - 12 * starScale) * 10) / 10;
      medallions.push(
        `<g>
          <circle cx="${cx}" cy="${cy}" r="${circleR}" fill="#000000" fill-opacity="0.48" stroke="${brand}" stroke-opacity="${
            isNext ? '0.92' : '0.62'
          }" stroke-width="${isNext ? '1.2' : '0.9'}"${isNext ? ' stroke-dasharray="2.5 2"' : ''}/>
          <g transform="translate(${starTx}, ${starTy}) scale(${starScale.toFixed(3)})">
            <path d="${STAMP_ICON_PATHS.star}" fill="${brand}" fill-opacity="0.25" stroke="${brand}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </g>
        </g>`
      );
    } else {
      const label = String(i + 1);
      const fontSize = rows === 1 ? 8 : 6.8;
      medallions.push(
        `<g>
          <circle cx="${cx}" cy="${cy}" r="${circleR}" fill="#000000" fill-opacity="0.45" stroke="${
            isNext ? brand : '#ffffff'
          }" stroke-opacity="${isNext ? '0.88' : '0.22'}" stroke-width="${
            isNext ? '1.2' : '0.85'
          }"${isNext ? ' stroke-dasharray="2.5 2"' : ''}/>
          <text x="${cx}" y="${cy + fontSize * 0.35}" text-anchor="middle" font-family="${FONT_STACK}" font-size="${fontSize}" font-weight="700" fill="${
            isNext ? brand : '#ffffff'
          }" fill-opacity="${isNext ? '0.9' : '0.38'}">${label}</text>
        </g>`
      );
    }
  }

  const tierW = Math.max(76, Math.min(126, tierStyle.label.length * 6.8 + 18));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${baseW} ${baseH}">
  <defs>
    <linearGradient id="stripBg" x1="${gradCoords.x1}" y1="${gradCoords.y1}" x2="${gradCoords.x2}" y2="${gradCoords.y2}">
      <stop offset="0%" stop-color="${gradient.from}"/>
      ${gradient.via ? `<stop offset="52%" stop-color="${gradient.via}"/>` : ''}
      <stop offset="100%" stop-color="${gradient.to}"/>
    </linearGradient>
    <radialGradient id="stripGlow" cx="85%" cy="14%" r="68%">
      <stop offset="0%" stop-color="${brand}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="${brand}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="stripMedal" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${brand}"/>
      <stop offset="100%" stop-color="${brand}" stop-opacity="0.72"/>
    </linearGradient>
    <linearGradient id="stripRim" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.08"/>
      <stop offset="50%" stop-color="${brand}" stop-opacity="0.65"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0.08"/>
    </linearGradient>
    ${patDefs}
  </defs>

  <rect width="${baseW}" height="${baseH}" fill="url(#stripBg)"/>
  ${patLayer}
  <rect width="${baseW}" height="${baseH}" fill="url(#stripGlow)"/>

  <!-- Metallic hairline top & bottom rims -->
  <line x1="0" y1="0.75" x2="${baseW}" y2="0.75" stroke="url(#stripRim)" stroke-width="1.2"/>
  <line x1="0" y1="${baseH - 0.75}" x2="${baseW}" y2="${baseH - 0.75}" stroke="url(#stripRim)" stroke-width="1.2"/>

  <!-- Top Bar: Tier Pill + Stamp Count -->
  <rect x="18" y="10" width="${tierW}" height="18" rx="9" fill="${tierStyle.stroke}" fill-opacity="${tierStyle.bgOpacity}" stroke="${tierStyle.stroke}" stroke-opacity="0.6" stroke-width="0.8"/>
  <text x="${18 + tierW / 2}" y="22" text-anchor="middle" font-family="${FONT_STACK}" font-size="8.2" font-weight="700" letter-spacing="1.1" fill="${tierStyle.accent}">${escapeXml(tierStyle.label)}</text>
  <text x="357" y="22.5" text-anchor="end" font-family="${FONT_STACK}" font-size="10.5" font-weight="700" fill="#ffffff">${stamps} / ${needed} SELLOS</text>

  <!-- Recessed Medallion Band -->
  <rect x="14" y="34" width="347" height="54" rx="12" fill="#000000" fill-opacity="0.30" stroke="#ffffff" stroke-opacity="0.10" stroke-width="0.8"/>
  ${medallions.join('\n  ')}

  <!-- Reward Goal Footer -->
  <rect x="0" y="96" width="${baseW}" height="27" fill="#000000" fill-opacity="0.34"/>
  <line x1="18" y1="96" x2="357" y2="96" stroke="#ffffff" stroke-opacity="0.10" stroke-width="0.6"/>
  <circle cx="22" cy="109.5" r="2.5" fill="${brand}"/>
  <text x="30" y="113" font-family="${FONT_STACK}" font-size="9.5" font-weight="600" fill="#ffffff" fill-opacity="0.88">${
    isRewardReady ? `¡PREMIO LISTO! ${reward}` : `META: ${reward}`
  }</text>
</svg>`;

  return svgToPng(svg);
}

export function renderAppleIconPng(merchant: Merchant, scale: 1 | 2 = 2): Buffer {
  const size = 29 * scale;
  return renderMerchantLogoPng(merchant, size, size);
}

export function renderAppleLogoPng(merchant: Merchant, scale: 1 | 2 = 2): Buffer {
  const baseW = 160;
  const baseH = 50;
  const width = baseW * scale;
  const height = baseH * scale;
  const { brand, iconPath, preset } = resolvePalette(merchant);
  const rawName = (merchant.name || 'Fidelizia').trim();
  const displayName = truncateText(rawName, 19);
  const name = escapeXml(displayName);
  const nameFontSize = displayName.length <= 12 ? 14 : displayName.length <= 16 ? 12 : 10.5;
  const sub = escapeXml(truncateText(preset.label.split('&')[0].trim().toUpperCase(), 18));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${baseW} ${baseH}">
  <g transform="translate(3, 8)">
    <rect x="0" y="0" width="34" height="34" rx="10" fill="${brand}" fill-opacity="0.22" stroke="${brand}" stroke-opacity="0.85" stroke-width="1.2"/>
    <rect x="2.5" y="2.5" width="29" height="29" rx="7.5" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="0.7"/>
    <g transform="translate(7, 7) scale(0.84)">
      <path d="${iconPath}" fill="none" stroke="${brand}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
  </g>
  <text x="45" y="24" font-family="${FONT_STACK}" font-size="${nameFontSize}" font-weight="700" fill="#ffffff" letter-spacing="0.2">${name}</text>
  <text x="45" y="36.5" font-family="${FONT_STACK}" font-size="7.5" font-weight="600" fill="${brand}" fill-opacity="0.9" letter-spacing="1.2">${sub}</text>
</svg>`;

  return svgToPng(svg);
}
