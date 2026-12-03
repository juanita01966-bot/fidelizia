#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { createClient } from '@supabase/supabase-js';

const ROOT_DIR = process.cwd();

const VERTICAL_DEFAULTS = {
  cafe: {
    brandColor: '#D49A45',
    secondaryColor: '#1E1108',
    gradient: { preset: 'roasted_gold', from: '#241407', via: '#140b04', to: '#080402', angle: 165 },
    reward: 'Bebida de especialidad gratis (cualquier tamaño)',
    stampsNeeded: 10,
    milestones: [
      { id: 'cafe-m1', stamp_number: 3, reward: 'Shot extra o leche vegetal sin costo', icon: 'coffee' },
      { id: 'cafe-m2', stamp_number: 6, reward: 'Pieza de panadería artesanal de cortesía', icon: 'cookie' },
      { id: 'cafe-m3', stamp_number: 10, reward: 'Bebida de especialidad gratis a tu elección', icon: 'gift' },
    ],
    promos: [
      'Bebida de especialidad de cortesía',
      '2x1 en espresso y métodos filtrados',
      'Doble sello de fidelidad en tu próxima visita',
    ],
  },
  barbershop: {
    brandColor: '#D4A373',
    secondaryColor: '#121216',
    gradient: { preset: 'obsidian', from: '#121216', via: '#1c1917', to: '#09090b', angle: 145 },
    reward: 'Corte + Perfilado de Barba VIP gratis',
    stampsNeeded: 6,
    milestones: [
      { id: 'barber-m1', stamp_number: 2, reward: 'Lavado capilar + masaje con toalla caliente', icon: 'sparkles' },
      { id: 'barber-m2', stamp_number: 4, reward: 'Perfilado de cejas o barba de cortesía', icon: 'star' },
      { id: 'barber-m3', stamp_number: 6, reward: 'Corte + Perfilado de Barba VIP gratis', icon: 'gift' },
    ],
    promos: [
      'Toalla caliente y masaje capilar de cortesía',
      '15% OFF en pomadas y aceites para barba',
      'Doble sello en cortes martes y miércoles',
    ],
  },
  beauty_spa: {
    brandColor: '#C084FC',
    secondaryColor: '#1B1026',
    gradient: { preset: 'purple_pbr', from: '#1f1035', via: '#140a24', to: '#09070f', angle: 150 },
    reward: 'Sesión de spa o manicure semipermanente gratis',
    stampsNeeded: 8,
    milestones: [
      { id: 'spa-m1', stamp_number: 3, reward: 'Hidratación profunda o aromaterapia de cortesía', icon: 'sparkles' },
      { id: 'spa-m2', stamp_number: 6, reward: '20% OFF en tu próximo tratamiento', icon: 'percent' },
      { id: 'spa-m3', stamp_number: 8, reward: 'Sesión de spa o manicure semipermanente gratis', icon: 'gift' },
    ],
    promos: [
      'Aromaterapia o exfoliación de cortesía',
      '20% OFF en tratamientos faciales entre semana',
      'Doble sello en tu próxima cita reservada',
    ],
  },
  restaurant: {
    brandColor: '#F59E0B',
    secondaryColor: '#18110B',
    gradient: { preset: 'roasted_gold', from: '#24140a', via: '#180f0a', to: '#09080a', angle: 155 },
    reward: 'Plato fuerte de autor o cóctel doble gratis',
    stampsNeeded: 8,
    milestones: [
      { id: 'rest-m1', stamp_number: 3, reward: 'Entrada o bebida de la casa de cortesía', icon: 'cup' },
      { id: 'rest-m2', stamp_number: 6, reward: 'Postre de autor sin costo', icon: 'star' },
      { id: 'rest-m3', stamp_number: 8, reward: 'Plato fuerte de autor gratis', icon: 'gift' },
    ],
    promos: [
      'Postre de la casa de cortesía',
      '2x1 en cócteles de autor hoy',
      'Doble sello en cenas de lunes a jueves',
    ],
  },
  fitness: {
    brandColor: '#10B981',
    secondaryColor: '#071C17',
    gradient: { preset: 'emerald', from: '#052e2b', via: '#064e3b', to: '#041210', angle: 145 },
    reward: '1 semana adicional o sesión personalizada gratis',
    stampsNeeded: 10,
    milestones: [
      { id: 'fit-m1', stamp_number: 4, reward: 'Batido proteico o bebida isotónica gratis', icon: 'cup' },
      { id: 'fit-m2', stamp_number: 7, reward: 'Pase de invitado VIP para entrenar con un amigo', icon: 'sparkles' },
      { id: 'fit-m3', stamp_number: 10, reward: 'Sesión de entrenamiento personalizado gratis', icon: 'gift' },
    ],
    promos: [
      'Pase de invitado VIP gratis por 1 día',
      'Batido proteico de cortesía post-entreno',
      'Doble sello entrenando antes de las 9am',
    ],
  },
  retail: {
    brandColor: '#8B5CF6',
    secondaryColor: '#111019',
    gradient: { preset: 'purple_pbr', from: '#1a0b2e', via: '#231245', to: '#0b0912', angle: 135 },
    reward: 'Bono de compra VIP o accesorio exclusivo gratis',
    stampsNeeded: 6,
    milestones: [
      { id: 'ret-m1', stamp_number: 2, reward: '10% OFF en tu siguiente compra', icon: 'percent' },
      { id: 'ret-m2', stamp_number: 4, reward: 'Acceso anticipado a nueva colección', icon: 'sparkles' },
      { id: 'ret-m3', stamp_number: 6, reward: 'Bono de compra VIP redimible en tienda', icon: 'gift' },
    ],
    promos: [
      '15% OFF exclusivo para miembros Wallet',
      'Envío o empaque de regalo sin costo',
      'Doble sello en compras superiores al ticket promedio',
    ],
  },
  pets: {
    brandColor: '#38BDF8',
    secondaryColor: '#0B1622',
    gradient: { preset: 'cobalt', from: '#0f172a', via: '#172554', to: '#070b14', angle: 145 },
    reward: 'Baño medicado / peluquería completa gratis',
    stampsNeeded: 6,
    milestones: [
      { id: 'pet-m1', stamp_number: 2, reward: 'Snack saludable o corte de uñas de cortesía', icon: 'star' },
      { id: 'pet-m2', stamp_number: 4, reward: '15% OFF en accesorios y alimento', icon: 'percent' },
      { id: 'pet-m3', stamp_number: 6, reward: 'Baño y peluquería completa gratis', icon: 'gift' },
    ],
    promos: [
      'Snack premium de regalo para tu mascota',
      '15% OFF en grooming entre semana',
      'Doble sello en tu próxima visita',
    ],
  },
  automotive: {
    brandColor: '#3B82F6',
    secondaryColor: '#0A101D',
    gradient: { preset: 'cobalt', from: '#0f172a', via: '#1e3a8a', to: '#030712', angle: 140 },
    reward: 'Lavado Premium + Encerado protector gratis',
    stampsNeeded: 6,
    milestones: [
      { id: 'auto-m1', stamp_number: 2, reward: 'Aspirado profundo o aromatizante de cortesía', icon: 'sparkles' },
      { id: 'auto-m2', stamp_number: 4, reward: 'Hidratación de plásticos y llantas gratis', icon: 'star' },
      { id: 'auto-m3', stamp_number: 6, reward: 'Lavado Premium + Encerado protector gratis', icon: 'gift' },
    ],
    promos: [
      'Brillado de llantas de cortesía hoy',
      '20% OFF en detailing interior',
      'Doble sello lavando de lunes a miércoles',
    ],
  },
  custom: {
    brandColor: '#8B5CF6',
    secondaryColor: '#09090B',
    gradient: { preset: 'obsidian', from: '#09090b', via: '#18181b', to: '#09090b', angle: 135 },
    reward: 'Beneficio exclusivo VIP de cortesía',
    stampsNeeded: 8,
    milestones: [
      { id: 'cust-m1', stamp_number: 3, reward: 'Obsequio de bienvenida nivel Plata', icon: 'star' },
      { id: 'cust-m2', stamp_number: 6, reward: 'Descuento especial VIP en tienda', icon: 'percent' },
      { id: 'cust-m3', stamp_number: 8, reward: 'Beneficio exclusivo VIP de cortesía', icon: 'gift' },
    ],
    promos: [
      'Beneficio sorpresa para miembros Wallet',
      '15% OFF en tu próxima visita',
      'Doble sello en tu consumo de hoy',
    ],
  },
};

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function slugify(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

function printHelp() {
  console.log(`
Fidelizia Factory — Provisioning CLI

Uso:
  node scripts/provision-client.mjs --config brands/mi-negocio.brand.json [--seed-demo-customer] [--dry-run]
  node scripts/provision-client.mjs --name "Barbería El Rey" --vertical barbershop [--slug barberia-el-rey] [--color "#D4A373"] [--dry-run]

Opciones:
  --config <path>          Ruta a manifiesto JSON de marca
  --name <string>          Nombre comercial del negocio
  --slug <string>          Slug URL (opcional, se genera desde --name)
  --vertical <id>          cafe | barbershop | beauty_spa | restaurant | fitness | retail | pets | automotive | custom
  --color <hex>            Color principal de marca (ej. #D4A373)
  --secondary <hex>        Color secundario de marca (ej. #121216)
  --stamps <number>        Sellos necesarios para el premio (default según rubro)
  --reward <string>        Descripción del premio principal
  --logo <url>             URL HTTPS pública o ruta relativa (/brands/<slug>/logo.png)
  --address <string>       Dirección de la sede principal
  --lat <number>           Latitud de la sede (default 4.6682)
  --lng <number>           Longitud de la sede (default -74.0538)
  --admin-password <str>   Contraseña inicial DSB del administrador (mín. 6 caracteres)
  --admin-pin <4 digits>   PIN POS del administrador/gerente (default 9999)
  --cashier-pin <4 digits> PIN POS del cajero (default 1234)
  --price <cop>            Precio mensual en COP (default 300000)
  --trial-days <days>      Días de prueba gratis (default 7)
  --seed-demo-customer     Crea un cliente y tarjeta demo inicial para pruebas en celular
  --dry-run                Valida y muestra el payload normalizado sin escribir en Supabase
  --help                   Muestra esta ayuda
`);
}

function isMissingVerticalColumnError(error) {
  const msg = String(error?.message || error || '');
  return msg.includes('business_vertical') && /(column|schema cache|PGRST204|42703)/i.test(msg);
}

function isMissingBillingColumnError(error) {
  const msg = String(error?.message || error || '');
  return (
    /(subscription_status|plan_price_cop|trial_ends_at|billing_provider)/i.test(msg) &&
    /(column|schema cache|PGRST204|42703)/i.test(msg)
  );
}

async function main() {
  loadDotEnv(path.join(ROOT_DIR, '.env.local'));
  loadDotEnv(path.join(ROOT_DIR, '.env'));

  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.help) {
    printHelp();
    process.exit(0);
  }

  let fileConfig = {};
  if (cli.config) {
    const absPath = path.isAbsolute(cli.config) ? cli.config : path.join(ROOT_DIR, cli.config);
    if (!fs.existsSync(absPath)) {
      console.error(`Error: no se encontró el archivo de configuración: ${absPath}`);
      process.exit(1);
    }
    fileConfig = JSON.parse(fs.readFileSync(absPath, 'utf8'));
  }

  const name = String(cli.name || fileConfig.name || '').trim();
  if (name.length < 2) {
    console.error('Error: debes especificar --name o "name" en --config (mínimo 2 caracteres).');
    process.exit(1);
  }

  const slug = slugify(cli.slug || fileConfig.slug || name);
  if (!slug) {
    console.error('Error: no se pudo generar un slug válido.');
    process.exit(1);
  }

  const rawVertical = String(cli.vertical || fileConfig.business_vertical || fileConfig.vertical || 'custom')
    .trim()
    .toLowerCase();
  const vertical = Object.prototype.hasOwnProperty.call(VERTICAL_DEFAULTS, rawVertical)
    ? rawVertical
    : 'custom';
  const preset = VERTICAL_DEFAULTS[vertical];

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
  let logoUrl = cli.logo ?? fileConfig.logo_url ?? fileConfig.logoUrl ?? null;
  if (typeof logoUrl === 'string' && logoUrl.startsWith('/')) {
    logoUrl = `${appUrl}${logoUrl}`;
  }

  const brandColor = String(cli.color || fileConfig.brand_color || fileConfig.brandColor || preset.brandColor);
  const secondaryColor = String(
    cli.secondary || fileConfig.secondary_color || fileConfig.secondaryColor || preset.secondaryColor
  );
  const stampsNeeded = Math.max(
    1,
    Math.min(30, Number(cli.stamps || fileConfig.stamps_needed || fileConfig.stampsNeeded || preset.stampsNeeded))
  );
  const rewardDescription = String(
    cli.reward || fileConfig.reward_description || fileConfig.rewardDescription || preset.reward
  ).trim();

  const cardGradient = fileConfig.card_gradient || preset.gradient;
  const cardPattern = fileConfig.card_pattern || 'guilloche';
  const cardMorphology = fileConfig.card_morphology || 'orthogonal';
  const loyaltyProgramMode = fileConfig.loyalty_program_mode || 'multi_tier';
  const rewardMilestones = Array.isArray(fileConfig.reward_milestones)
    ? fileConfig.reward_milestones
    : preset.milestones;
  const preconfiguredRewards = Array.isArray(fileConfig.preconfigured_rewards)
    ? fileConfig.preconfigured_rewards.slice(0, 3)
    : preset.promos;

  const locInput = fileConfig.location || {};
  const location = {
    name: String(locInput.name || `Sede Principal ${name}`),
    address: String(cli.address || locInput.address || 'Dirección principal'),
    latitude: Number(cli.lat ?? locInput.latitude ?? 4.6682),
    longitude: Number(cli.lng ?? locInput.longitude ?? -74.0538),
    radius_meters: Number(locInput.radius_meters || locInput.radiusMeters || 250),
    relevant_text: String(
      locInput.relevant_text ||
        locInput.relevantText ||
        `¡Estás cerca de ${name}! Presenta tu pase para acumular sellos.`
    ),
    is_active: true,
  };

  const adminUsername = String(fileConfig.credentials?.adminUsername || `admin-${slug}`).slice(0, 60);
  const adminPassword = String(
    cli['admin-password'] || fileConfig.credentials?.adminPassword || `Fdz${crypto.randomBytes(4).toString('hex')}!`
  );
  const adminPin = String(cli['admin-pin'] || fileConfig.credentials?.adminPin || '9999');
  const cashierPin = String(cli['cashier-pin'] || fileConfig.credentials?.cashierPin || '1234');

  if (!/^\d{4}$/.test(adminPin) || !/^\d{4}$/.test(cashierPin)) {
    console.error('Error: --admin-pin y --cashier-pin deben tener exactamente 4 dígitos numéricos.');
    process.exit(1);
  }
  if (adminPassword.length < 6) {
    console.error('Error: --admin-password debe tener al menos 6 caracteres.');
    process.exit(1);
  }

  const planPriceCop = Math.max(0, Math.round(Number(cli.price ?? fileConfig.plan_price_cop ?? 300000)));
  const trialDays = Math.max(1, Math.min(90, Math.round(Number(cli['trial-days'] ?? fileConfig.trial_days ?? 7))));
  const trialEndsAt = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000).toISOString();

  const merchantPayload = {
    name,
    slug,
    business_vertical: vertical,
    logo_url: logoUrl,
    brand_color: brandColor,
    secondary_color: secondaryColor,
    google_place_id: fileConfig.google_place_id || null,
    stamps_needed: stampsNeeded,
    reward_description: rewardDescription,
    cooldown_hours: Number(fileConfig.cooldown_hours || 3),
    scanner_geofence_meters: Number(fileConfig.scanner_geofence_meters || 250),
    card_pattern: cardPattern,
    card_morphology: cardMorphology,
    card_gradient: cardGradient,
    loyalty_program_mode: loyaltyProgramMode,
    reward_milestones: rewardMilestones,
    preconfigured_rewards: preconfiguredRewards,
    show_emv_chip: fileConfig.show_emv_chip ?? true,
    show_hologram: fileConfig.show_hologram ?? true,
    opening_hours: fileConfig.opening_hours || {},
    subscription_status: 'trialing',
    plan_price_cop: planPriceCop,
    trial_ends_at: trialEndsAt,
    billing_provider: fileConfig.billing_provider || 'manual',
    is_active: true,
  };

  const urls = {
    join: `${appUrl}/join/${slug}`,
    booking: `${appUrl}/booking/${slug}`,
    scanner: `${appUrl}/scanner/${slug}`,
    dashboard: `${appUrl}/dsb`,
    heroPng: `${appUrl}/api/v1/wallet/assets/${slug}/hero.png?stamps=3&needed=${stampsNeeded}&tier=gold`,
    logoPng: `${appUrl}/api/v1/wallet/assets/${slug}/logo.png`,
  };

  const [adminPinHash, adminPwdHash, cashierPinHash] = await Promise.all([
    bcrypt.hash(adminPin, 10),
    bcrypt.hash(adminPassword, 10),
    bcrypt.hash(cashierPin, 10),
  ]);

  if (cli['dry-run']) {
    console.log(
      JSON.stringify(
        {
          mode: 'dry-run',
          merchant: merchantPayload,
          location,
          employeesPreview: [
            { name: `Admin ${name}`, username: adminUsername, role: 'admin', pinHashed: adminPinHash.startsWith('$2') },
            { name: `Caja ${name}`, username: `caja-${slug}`, role: 'cashier', pinHashed: cashierPinHash.startsWith('$2') },
          ],
          urls,
          seedDemoCustomer: Boolean(cli['seed-demo-customer']),
        },
        null,
        2
      )
    );
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error(
      'Error: faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local (usa --dry-run para probar sin BD).'
    );
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Upsert merchant (tolerante si falta columna business_vertical en Supabase remoto)
  let merchant = null;
  let verticalColumnFallback = false;

  const { data: existing } = await supabase
    .from('merchants')
    .select('id')
    .eq('slug', slug)
    .maybeSingle();

  const tryPersistMerchant = async (payload) => {
    if (existing?.id) {
      return supabase
        .from('merchants')
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq('id', existing.id)
        .select('*')
        .single();
    }
    return supabase.from('merchants').insert(payload).select('*').single();
  };

  let currentPayload = { ...merchantPayload };
  let merchantRes = await tryPersistMerchant(currentPayload);
  if (merchantRes.error && isMissingVerticalColumnError(merchantRes.error)) {
    verticalColumnFallback = true;
    const { business_vertical: _ignored, ...withoutVertical } = currentPayload;
    currentPayload = withoutVertical;
    merchantRes = await tryPersistMerchant(currentPayload);
  }
  if (merchantRes.error && isMissingBillingColumnError(merchantRes.error)) {
    const {
      subscription_status: _s,
      plan_price_cop: _p,
      trial_ends_at: _t,
      billing_provider: _b,
      ...withoutBilling
    } = currentPayload;
    currentPayload = withoutBilling;
    merchantRes = await tryPersistMerchant(currentPayload);
  }
  if (merchantRes.error || !merchantRes.data) {
    console.error('Error persistiendo merchant:', merchantRes.error?.message || 'desconocido');
    process.exit(1);
  }
  merchant = merchantRes.data;

  // 2. Ensure primary location
  const { data: existingLocs } = await supabase
    .from('locations')
    .select('id')
    .eq('merchant_id', merchant.id)
    .limit(1);

  let locationId = existingLocs?.[0]?.id || null;
  if (locationId) {
    await supabase.from('locations').update(location).eq('id', locationId);
  } else {
    const { data: createdLoc, error: locErr } = await supabase
      .from('locations')
      .insert({ ...location, merchant_id: merchant.id })
      .select('id')
      .single();
    if (locErr) {
      console.error('Error creando sede:', locErr.message);
      process.exit(1);
    }
    locationId = createdLoc.id;
  }

  // 3. Ensure admin & cashier employees (bcrypt hashed)
  const { data: existingEmps } = await supabase
    .from('employees')
    .select('id, role, username')
    .eq('merchant_id', merchant.id);

  const hasAdmin = (existingEmps || []).some((e) => e.role === 'admin' || e.role === 'manager');
  const hasCashier = (existingEmps || []).some((e) => e.role === 'cashier');

  if (!hasAdmin) {
    const { error: empErr } = await supabase.from('employees').insert({
      merchant_id: merchant.id,
      location_id: locationId,
      name: `Admin ${name}`,
      username: adminUsername,
      pin_hash: adminPinHash,
      dsb_password_hash: adminPwdHash,
      role: 'admin',
      is_active: true,
    });
    if (empErr) {
      console.error('Error creando administrador:', empErr.message);
      process.exit(1);
    }
  }

  if (!hasCashier) {
    const { error: cashErr } = await supabase.from('employees').insert({
      merchant_id: merchant.id,
      location_id: locationId,
      name: `Caja ${name}`,
      username: `caja-${slug}`,
      pin_hash: cashierPinHash,
      dsb_password_hash: adminPwdHash,
      role: 'cashier',
      is_active: true,
    });
    if (cashErr) {
      console.error('Error creando cajero:', cashErr.message);
      process.exit(1);
    }
  }

  // 4. Optional demo customer & pass
  let demoPass = null;
  if (cli['seed-demo-customer']) {
    const demoPhone = String(fileConfig.demoCustomer?.phone || '+573009990001');
    const demoName = String(fileConfig.demoCustomer?.fullName || `Cliente VIP ${name}`);

    let { data: cust } = await supabase
      .from('customers')
      .select('*')
      .eq('merchant_id', merchant.id)
      .eq('phone', demoPhone)
      .maybeSingle();

    if (!cust) {
      const { data: createdCust, error: custErr } = await supabase
        .from('customers')
        .insert({
          merchant_id: merchant.id,
          full_name: demoName,
          phone: demoPhone,
          loyalty_tier: 'bronze',
          rfm_segment: 'new',
          terms_accepted_at: new Date().toISOString(),
        })
        .select('*')
        .single();
      if (custErr) {
        console.error('Error creando cliente demo:', custErr.message);
        process.exit(1);
      }
      cust = createdCust;
    }

    const { data: existingPass } = await supabase
      .from('wallet_passes')
      .select('*')
      .eq('merchant_id', merchant.id)
      .eq('customer_id', cust.id)
      .limit(1)
      .maybeSingle();

    if (existingPass) {
      demoPass = existingPass;
    } else {
      const prefix = slug.replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 6) || 'FIDZ';
      const serial = `PASS-${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const { data: createdPass, error: passErr } = await supabase
        .from('wallet_passes')
        .insert({
          merchant_id: merchant.id,
          customer_id: cust.id,
          pass_type: 'google',
          pass_serial_number: serial,
          authentication_token: crypto.randomBytes(24).toString('hex'),
          current_stamps: 1,
          total_visits: 1,
          total_rewards_redeemed: 0,
          status: 'active',
        })
        .select('*')
        .single();
      if (passErr) {
        console.error('Error creando pase demo:', passErr.message);
        process.exit(1);
      }
      demoPass = createdPass;
    }
  }

  console.log(
    JSON.stringify(
      {
        success: true,
        merchantId: merchant.id,
        slug: merchant.slug,
        name: merchant.name,
        vertical,
        verticalColumnFallback,
        urls,
        credentials: !hasAdmin
          ? {
              merchantSlug: slug,
              adminUsername,
              adminPassword,
              adminPin,
              cashierPin,
            }
          : {
              merchantSlug: slug,
              note: 'Operadores ya existían en Supabase; se preservaron sus credenciales actuales.',
            },
        demoPass: demoPass
          ? {
              serialNumber: demoPass.pass_serial_number,
              currentStamps: demoPass.current_stamps,
            }
          : null,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('[Fidelizia Factory Error]:', err instanceof Error ? err.message : err);
  process.exit(1);
});
