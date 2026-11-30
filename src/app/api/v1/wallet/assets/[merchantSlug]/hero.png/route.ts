import { NextRequest, NextResponse } from 'next/server';
import {
  getVerticalPreset,
  inferMerchantVertical,
  isBusinessVerticalId,
} from '@/lib/presets/business-verticals';
import { merchantRepo } from '@/lib/repositories';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { renderGoogleHeroPng } from '@/lib/wallet/wallet-image-renderer';
import type { Merchant } from '@/types/domain';

export const runtime = 'nodejs';

// Valid 1x1 dark PNG as absolute last-resort fallback so wallet asset routes never HTTP 500
const EMERGENCY_FALLBACK_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

function humanizeSlug(slug: string): string {
  const clean = decodeURIComponent(slug || '')
    .trim()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ');
  if (!clean || clean.toLowerCase() === 'default') return 'Fidelizia Club';
  return clean
    .split(' ')
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : ''))
    .join(' ');
}

function sanitizeHexParam(raw: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) return `#${trimmed}`;
  return undefined;
}

function buildFallbackMerchant(merchantSlug: string, searchParams: URLSearchParams): Merchant {
  const rawName = searchParams.get('name')?.trim();
  const name = rawName && rawName.length > 0 ? rawName.slice(0, 64) : humanizeSlug(merchantSlug);
  const verticalParam = searchParams.get('vertical')?.trim();
  const rewardParam = searchParams.get('reward')?.trim();
  const neededParam = searchParams.get('needed');
  const parsedNeeded =
    neededParam !== null && Number.isFinite(Number(neededParam)) && Number(neededParam) > 0
      ? Math.min(30, Math.max(1, Math.round(Number(neededParam))))
      : 10;

  const verticalId = isBusinessVerticalId(verticalParam)
    ? verticalParam
    : inferMerchantVertical({ name, slug: merchantSlug, reward_description: rewardParam });
  const preset = getVerticalPreset(verticalId);

  const brandColor = sanitizeHexParam(searchParams.get('color')) ?? preset.defaultBrandColor;
  const secondaryColor = sanitizeHexParam(searchParams.get('secondary')) ?? preset.defaultSecondaryColor;
  const nowIso = new Date().toISOString();

  return {
    id: `fallback-${merchantSlug || 'default'}`,
    user_id: null,
    name,
    slug: merchantSlug || 'default',
    logo_url: null,
    brand_color: brandColor,
    secondary_color: secondaryColor,
    google_place_id: null,
    stamps_needed: parsedNeeded,
    reward_description: rewardParam || preset.defaultReward,
    cooldown_hours: 4,
    scanner_geofence_meters: 500,
    opening_hours: {},
    business_vertical: verticalId,
    card_gradient: preset.defaultGradient,
    is_active: true,
    created_at: nowIso,
    updated_at: nowIso,
  };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ merchantSlug: string }> }
) {
  const { merchantSlug } = await params;
  const { searchParams } = new URL(req.url);

  const stampsParam = searchParams.get('stamps');
  const neededParam = searchParams.get('needed');
  const tierParam = searchParams.get('tier');
  const verticalParam = searchParams.get('vertical')?.trim();
  const colorParam = sanitizeHexParam(searchParams.get('color'));

  const stamps =
    stampsParam !== null && !Number.isNaN(Number(stampsParam)) ? Number(stampsParam) : undefined;
  const needed =
    neededParam !== null && !Number.isNaN(Number(neededParam)) ? Number(neededParam) : undefined;
  const tier = tierParam?.trim() || undefined;

  let merchant: Merchant | null = null;
  if (merchantSlug && merchantSlug.toLowerCase() !== 'default') {
    try {
      const supabase = getSupabaseAdmin();
      merchant = await merchantRepo.getBySlug(supabase, merchantSlug);
    } catch (dbErr) {
      console.warn('[Wallet Hero Asset] DB lookup falló, usando fallback:', dbErr);
    }
  }

  const resolvedMerchant: Merchant = merchant
    ? {
        ...merchant,
        ...(isBusinessVerticalId(verticalParam) ? { business_vertical: verticalParam } : {}),
        ...(colorParam ? { brand_color: colorParam } : {}),
      }
    : buildFallbackMerchant(merchantSlug, searchParams);

  try {
    const pngBuffer = renderGoogleHeroPng(resolvedMerchant, { stamps, needed, tier });
    return new NextResponse(new Uint8Array(pngBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=300',
      },
    });
  } catch (renderErr) {
    console.error('[Wallet Hero Asset Error] Reintentando con fallback seguro:', renderErr);
    try {
      const safeFallback = buildFallbackMerchant('default', new URLSearchParams());
      const pngBuffer = renderGoogleHeroPng(safeFallback, { stamps: 1, needed: 10, tier: 'bronze' });
      return new NextResponse(new Uint8Array(pngBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=60',
        },
      });
    } catch {
      return new NextResponse(new Uint8Array(EMERGENCY_FALLBACK_PNG), {
        status: 200,
        headers: {
          'Content-Type': 'image/png',
          'Cache-Control': 'no-store',
        },
      });
    }
  }
}
