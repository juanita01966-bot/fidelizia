import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  BUSINESS_VERTICAL_LIST,
  BUSINESS_VERTICALS,
  getVerticalPreset,
  inferMerchantVertical,
  type BusinessVerticalId,
} from '@/lib/presets/business-verticals';
import {
  renderAppleStripPng,
  renderGoogleHeroPng,
  renderMerchantLogoPng,
} from '@/lib/wallet/wallet-image-renderer';
import { generateApplePassBuffer } from '@/lib/wallet/apple-wallet-service';
import type { Customer, Location, Merchant, WalletPass } from '@/types/domain';
import { generateAppleWalletCertFixtures } from '../../e2e/lib/fixtures.mjs';
import { inspectPngBuffer, parseZipBuffer } from '../../e2e/lib/pkpass-inspector.mjs';

const PASS_TYPE_ID = 'pass.com.fidelizia.unit';
const TEAM_ID = 'FIDELIZIA9';

function createFixtureEntities(overrides: Partial<Merchant> = {}): {
  merchant: Merchant;
  customer: Customer;
  pass: WalletPass;
  locations: Location[];
} {
  const nowIso = '2026-11-28T18:00:00.000Z';
  const merchant: Merchant = {
    id: '00000000-0000-0000-0000-000000000001',
    user_id: 'owner-1',
    name: 'Café Canelo',
    slug: 'cafe-canelo',
    business_vertical: 'cafe',
    logo_url: 'https://fidelizia.app/logo.png',
    brand_color: '#D49A45',
    secondary_color: '#1E1108',
    google_place_id: null,
    stamps_needed: 10,
    reward_description: 'Café + Croissant',
    cooldown_hours: 3,
    scanner_geofence_meters: 250,
    opening_hours: {},
    is_active: true,
    created_at: nowIso,
    updated_at: nowIso,
    ...overrides,
  };
  const customer: Customer = {
    id: '00000000-0000-0000-0000-000000000005',
    merchant_id: merchant.id,
    phone: '+573001234567',
    full_name: 'Valentina Gómez',
    birthdate: '1994-05-12',
    loyalty_tier: 'gold',
    rfm_segment: 'champion',
    terms_accepted_at: nowIso,
    created_at: nowIso,
    updated_at: nowIso,
  };
  const pass: WalletPass = {
    id: '00000000-0000-0000-0000-000000000006',
    merchant_id: merchant.id,
    customer_id: customer.id,
    pass_serial_number: 'PASS-APPLE-STRIP-001',
    pass_type: 'apple',
    authentication_token: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6',
    push_token: null,
    current_stamps: 4,
    total_visits: 4,
    total_rewards_redeemed: 0,
    last_visit_at: nowIso,
    last_push_title: null,
    last_push_message: null,
    status: 'active',
    created_at: nowIso,
    updated_at: nowIso,
  };
  const locations: Location[] = [
    {
      id: '00000000-0000-0000-0000-000000000002',
      merchant_id: merchant.id,
      name: 'Sede Principal',
      address: 'Calle 85 # 11-53',
      latitude: 4.6682,
      longitude: -74.0538,
      radius_meters: 250,
      relevant_text: 'Estás cerca de Café Canelo',
      is_active: true,
      created_at: nowIso,
    },
  ];
  return { merchant, customer, pass, locations };
}

describe('Business Verticals & Wallet Image Renderer', () => {
  const originalEnv = {
    passTypeId: process.env.APPLE_PASS_TYPE_ID,
    teamId: process.env.APPLE_TEAM_ID,
    wwdr: process.env.APPLE_WWDR_CERT_BASE64,
    cert: process.env.APPLE_SIGNER_CERT_BASE64,
    key: process.env.APPLE_SIGNER_KEY_BASE64,
    appUrl: process.env.NEXT_PUBLIC_APP_URL,
  };

  beforeEach(() => {
    const certs = generateAppleWalletCertFixtures({ passTypeId: PASS_TYPE_ID, teamId: TEAM_ID }) as {
      wwdrCertBase64: string;
      signerCertBase64: string;
      signerKeyBase64: string;
    };
    process.env.APPLE_PASS_TYPE_ID = PASS_TYPE_ID;
    process.env.APPLE_TEAM_ID = TEAM_ID;
    process.env.APPLE_WWDR_CERT_BASE64 = certs.wwdrCertBase64;
    process.env.APPLE_SIGNER_CERT_BASE64 = certs.signerCertBase64;
    process.env.APPLE_SIGNER_KEY_BASE64 = certs.signerKeyBase64;
    process.env.NEXT_PUBLIC_APP_URL = 'https://fidelizia.example.com';
  });

  afterEach(() => {
    if (originalEnv.passTypeId === undefined) delete process.env.APPLE_PASS_TYPE_ID;
    else process.env.APPLE_PASS_TYPE_ID = originalEnv.passTypeId;
    if (originalEnv.teamId === undefined) delete process.env.APPLE_TEAM_ID;
    else process.env.APPLE_TEAM_ID = originalEnv.teamId;
    if (originalEnv.wwdr === undefined) delete process.env.APPLE_WWDR_CERT_BASE64;
    else process.env.APPLE_WWDR_CERT_BASE64 = originalEnv.wwdr;
    if (originalEnv.cert === undefined) delete process.env.APPLE_SIGNER_CERT_BASE64;
    else process.env.APPLE_SIGNER_CERT_BASE64 = originalEnv.cert;
    if (originalEnv.key === undefined) delete process.env.APPLE_SIGNER_KEY_BASE64;
    else process.env.APPLE_SIGNER_KEY_BASE64 = originalEnv.key;
    if (originalEnv.appUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = originalEnv.appUrl;
  });

  it('BUSINESS_VERTICAL_LIST has 9 verticals and getVerticalPreset / inferMerchantVertical work and fallback cleanly', () => {
    const expectedIds: BusinessVerticalId[] = [
      'cafe',
      'barbershop',
      'beauty_spa',
      'restaurant',
      'fitness',
      'retail',
      'pets',
      'automotive',
      'custom',
    ];

    expect(BUSINESS_VERTICAL_LIST).toHaveLength(9);
    expect(BUSINESS_VERTICAL_LIST.map((v) => v.id)).toEqual(expectedIds);

    for (const id of expectedIds) {
      const preset = getVerticalPreset(id);
      expect(preset.id).toBe(id);
      expect(preset.pushTemplates).toHaveLength(4);
      expect(preset.defaultPromos).toHaveLength(3);
      expect(inferMerchantVertical({ business_vertical: id })).toBe(id);
    }

    // Keyword inference checks when business_vertical is omitted
    expect(inferMerchantVertical({ name: 'Espresso Coffee Bar' })).toBe('cafe');
    expect(inferMerchantVertical({ name: 'Barbería Don Carlos' })).toBe('barbershop');
    expect(inferMerchantVertical({ name: 'Aura Beauty & Spa' })).toBe('beauty_spa');
    expect(inferMerchantVertical({ name: 'Taquería Los Compadres' })).toBe('restaurant');
    expect(inferMerchantVertical({ name: 'Iron CrossFit Box' })).toBe('fitness');
    expect(inferMerchantVertical({ name: 'Boutique Atelier' })).toBe('retail');
    expect(inferMerchantVertical({ name: 'Pet Care Veterinaria' })).toBe('pets');
    expect(inferMerchantVertical({ name: 'Car Wash Detail Pro' })).toBe('automotive');

    // Clean fallbacks
    expect(getVerticalPreset('unknown-vertical')).toEqual(BUSINESS_VERTICALS.custom);
    expect(getVerticalPreset(null)).toEqual(BUSINESS_VERTICALS.custom);
    expect(inferMerchantVertical(null)).toBe('custom');
    expect(inferMerchantVertical({})).toBe('custom');
    expect(inferMerchantVertical({ name: 'Negocio Genérico XYZ' })).toBe('custom');
  });

  it('inferMerchantVertical normalizes diacritics and avoids false positives like Cocina de Autor -> automotive', () => {
    expect(inferMerchantVertical({ name: 'Café Canelo' })).toBe('cafe');
    expect(inferMerchantVertical({ name: 'Barbería El Rey' })).toBe('barbershop');
    expect(inferMerchantVertical({ name: 'Estética Aura' })).toBe('beauty_spa');

    const cocinaVertical = inferMerchantVertical({ name: 'Cocina de Autor' });
    expect(cocinaVertical).not.toBe('automotive');
    expect(['restaurant', 'custom']).toContain(cocinaVertical);
  });

  it('bundles PlusJakartaSans-Bold.ttf and renders a valid 1032x336 RGBA PNG (> 5KB) for barbershop', () => {
    const fontPath = path.join(process.cwd(), 'public', 'fonts', 'PlusJakartaSans-Bold.ttf');
    expect(fs.existsSync(fontPath)).toBe(true);
    expect(fs.statSync(fontPath).size).toBeGreaterThan(1000);

    const { merchant } = createFixtureEntities({
      name: 'Barbería El Rey',
      slug: 'barberia-el-rey',
      business_vertical: 'barbershop',
      brand_color: '#C9A25B',
      secondary_color: '#111318',
      stamps_needed: 8,
      reward_description: 'Corte clásico + barba gratis',
    });

    const png = renderGoogleHeroPng(merchant, { stamps: 4, needed: 8, tier: 'gold' });
    expect(Buffer.isBuffer(png)).toBe(true);
    expect(png.length).toBeGreaterThan(5120);

    const info = inspectPngBuffer(png);
    expect(info.valid).toBe(true);
    expect(info.width).toBe(1032);
    expect(info.height).toBe(336);
    expect(info.colorType).toBe(6); // RGBA
    expect(info.hasIend).toBe(true);
  });

  it('renderGoogleHeroPng returns a valid RGBA PNG (> 1000 bytes, 1032x336)', () => {
    const { merchant } = createFixtureEntities();
    const png = renderGoogleHeroPng(merchant, { stamps: 6, needed: 10, tier: 'gold' });
    expect(Buffer.isBuffer(png)).toBe(true);
    expect(png.length).toBeGreaterThan(1000);

    const info = inspectPngBuffer(png);
    expect(info.valid).toBe(true);
    expect(info.width).toBe(1032);
    expect(info.height).toBe(336);
    expect(info.colorType).toBe(6); // RGBA
    expect(info.hasIend).toBe(true);
  });

  it('renderMerchantLogoPng returns a valid RGBA PNG (> 500 bytes, 660x660)', () => {
    const { merchant } = createFixtureEntities();
    const png = renderMerchantLogoPng(merchant);
    expect(Buffer.isBuffer(png)).toBe(true);
    expect(png.length).toBeGreaterThan(500);

    const info = inspectPngBuffer(png);
    expect(info.valid).toBe(true);
    expect(info.width).toBe(660);
    expect(info.height).toBe(660);
    expect(info.colorType).toBe(6); // RGBA
    expect(info.hasIend).toBe(true);
  });

  it('renderAppleStripPng returns valid RGBA PNGs at scale 1 (375x123) and scale 2 (750x246)', () => {
    const { merchant } = createFixtureEntities();

    const strip1x = renderAppleStripPng(merchant, { stamps: 4, needed: 10, tier: 'gold' }, 1);
    const info1x = inspectPngBuffer(strip1x);
    expect(info1x.valid).toBe(true);
    expect(info1x.width).toBe(375);
    expect(info1x.height).toBe(123);
    expect(info1x.colorType).toBe(6);
    expect(strip1x.length).toBeGreaterThan(500);

    const strip2x = renderAppleStripPng(merchant, { stamps: 4, needed: 10, tier: 'gold' }, 2);
    const info2x = inspectPngBuffer(strip2x);
    expect(info2x.valid).toBe(true);
    expect(info2x.width).toBe(750);
    expect(info2x.height).toBe(246);
    expect(info2x.colorType).toBe(6);
    expect(strip2x.length).toBeGreaterThan(1000);
  });

  it('generateApplePassBuffer includes strip.png and strip@2x.png inside generated .pkpass buffers', async () => {
    const { merchant, customer, pass, locations } = createFixtureEntities();
    const pkpassBuf = await generateApplePassBuffer(customer, pass, merchant, locations);
    expect(Buffer.isBuffer(pkpassBuf)).toBe(true);

    const { entries } = parseZipBuffer(pkpassBuf) as { entries: Map<string, Buffer> };
    expect(entries.has('strip.png')).toBe(true);
    expect(entries.has('strip@2x.png')).toBe(true);

    const strip1xInfo = inspectPngBuffer(entries.get('strip.png')!);
    expect(strip1xInfo.valid).toBe(true);
    expect(strip1xInfo.width).toBe(375);
    expect(strip1xInfo.height).toBe(123);

    const strip2xInfo = inspectPngBuffer(entries.get('strip@2x.png')!);
    expect(strip2xInfo.valid).toBe(true);
    expect(strip2xInfo.width).toBe(750);
    expect(strip2xInfo.height).toBe(246);
  });
});
