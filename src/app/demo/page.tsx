'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Gift,
  Image as ImageIcon,
  PlusCircle,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Store,
  Wallet,
} from 'lucide-react';
import { LivePassPreview } from '@/components/passes/LivePassPreview';
import { RealQrCode } from '@/components/passes/RealQrCode';
import {
  BUSINESS_VERTICAL_LIST,
  getVerticalPreset,
} from '@/lib/presets/business-verticals';
import type { BusinessVerticalId, Merchant, WalletPass } from '@/types/domain';

interface ProvisionResponse {
  success: boolean;
  merchant: Merchant;
  pass: Omit<WalletPass, 'authentication_token'>;
  joinUrl: string;
  scannerUrl: string;
  heroPreviewUrl?: string;
  googleSaveUrl?: string;
  appleDownloadUrl?: string;
  metadata?: {
    businessVertical?: BusinessVerticalId;
    businessVerticalColumnFallback?: boolean;
  };
  walletDiagnostics?: {
    googleWallet?: {
      configured?: boolean;
      hasIssuerId?: boolean;
      hasServiceAccountEmail?: boolean;
      privateKeyValidFormat?: boolean;
      missing?: string[];
    };
    appleWallet?: {
      configured?: boolean;
      isHttpsWebService?: boolean;
      hasSignerCert?: boolean;
      hasWwdrCert?: boolean;
      missing?: string[];
    };
    classSync?: { success: boolean; simulated?: boolean; error?: string } | null;
    googleError?: string;
    businessVerticalColumnFallback?: boolean;
  };
  message?: string;
}

interface ActionDiagnostic {
  kind: 'stamp' | 'push';
  httpStatus: number;
  success: boolean;
  message: string;
  rawError?: string;
  timestamp: string;
}

const DEFAULT_SAMPLE_NAMES: Record<BusinessVerticalId, string> = {
  cafe: 'Café Origen 82',
  barbershop: 'Barbería El Rey',
  beauty_spa: 'Aura Beauty Studio',
  restaurant: 'Bistró La Brasa',
  fitness: 'Pulse Training Club',
  retail: 'Atelier Urbano',
  pets: 'Huellas Pet Spa',
  automotive: 'Detailing Pro Garage',
  custom: 'Mi Negocio Local',
};

export default function LiveDemoStudioPage() {
  const initialPreset = getVerticalPreset('barbershop');

  const [businessVertical, setBusinessVertical] = useState<BusinessVerticalId>('barbershop');
  const [businessName, setBusinessName] = useState(DEFAULT_SAMPLE_NAMES.barbershop);
  const [brandColor, setBrandColor] = useState(initialPreset.defaultBrandColor);
  const [stampsNeeded, setStampsNeeded] = useState(8);
  const [rewardDescription, setRewardDescription] = useState(initialPreset.defaultReward);
  const [ownerPhone, setOwnerPhone] = useState('');
  const [passType, setPassType] = useState<'google' | 'apple'>('google');

  const [provisioning, setProvisioning] = useState(false);
  const [provisionError, setProvisionError] = useState<string | null>(null);
  const [provisioned, setProvisioned] = useState<ProvisionResponse | null>(null);

  const [actionLoading, setActionLoading] = useState<'stamp' | 'push' | null>(null);
  const [diagnosticsLog, setDiagnosticsLog] = useState<ActionDiagnostic[]>([]);
  const [heroImageError, setHeroImageError] = useState(false);
  const [heroRefreshNonce, setHeroRefreshNonce] = useState(0);
  const [copiedJoinUrl, setCopiedJoinUrl] = useState(false);
  const [isPitchScriptOpen, setIsPitchScriptOpen] = useState(false);

  const activePreset = useMemo(
    () => getVerticalPreset(businessVertical),
    [businessVertical]
  );

  const handleSelectVertical = (id: BusinessVerticalId) => {
    const preset = getVerticalPreset(id);
    const isUsingDefaultSample = Object.values(DEFAULT_SAMPLE_NAMES).includes(businessName.trim());
    setBusinessVertical(id);
    setBrandColor(preset.defaultBrandColor);
    setRewardDescription(preset.defaultReward);
    if (isUsingDefaultSample) {
      setBusinessName(DEFAULT_SAMPLE_NAMES[id]);
    }
  };

  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    setProvisioning(true);
    setProvisionError(null);
    setHeroImageError(false);

    try {
      const res = await fetch('/api/v1/demo/provision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'provision',
          businessName: businessName.trim(),
          businessVertical,
          brandColor,
          stampsNeeded,
          rewardDescription: rewardDescription.trim(),
          ownerPhone: ownerPhone.trim() || undefined,
          passType,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || 'No se pudo crear la tarjeta demo');
      }

      setProvisioned(data as ProvisionResponse);
      setDiagnosticsLog([]);
      setHeroRefreshNonce(Date.now());
    } catch (err: unknown) {
      setProvisionError(
        err instanceof Error ? err.message : 'Error de conexión al aprovisionar demo'
      );
    } finally {
      setProvisioning(false);
    }
  };

  const handleSimulateStamp = async () => {
    if (!provisioned) return;
    setActionLoading('stamp');
    try {
      const res = await fetch('/api/v1/demo/provision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'simulate_stamp',
          merchantSlug: provisioned.merchant.slug,
          passSerialNumber: provisioned.pass.pass_serial_number,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Error al simular visita');
      }

      setHeroImageError(false);
      setHeroRefreshNonce(Date.now());
      setProvisioned((prev) =>
        prev
          ? {
              ...prev,
              pass: data.pass ?? prev.pass,
              heroPreviewUrl: data.heroPreviewUrl ?? prev.heroPreviewUrl,
            }
          : prev
      );

      const sync = data.walletSync || {};
      setDiagnosticsLog((prev) => [
        {
          kind: 'stamp',
          httpStatus: Number(sync.httpStatus ?? 200),
          success: Boolean(sync.success),
          message:
            sync.message ||
            `Sello agregado (${data.pass?.current_stamps ?? '?'} / ${provisioned.merchant.stamps_needed})`,
          rawError: sync.rawError,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    } catch (err: unknown) {
      setDiagnosticsLog((prev) => [
        {
          kind: 'stamp',
          httpStatus: 500,
          success: false,
          message: err instanceof Error ? err.message : 'Error inesperado',
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    } finally {
      setActionLoading(null);
    }
  };

  const handleTestPush = async () => {
    if (!provisioned) return;
    setActionLoading('push');
    try {
      const res = await fetch('/api/v1/demo/provision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'test_push',
          merchantSlug: provisioned.merchant.slug,
          passSerialNumber: provisioned.pass.pass_serial_number,
          title: `2×1 Hoy en ${provisioned.merchant.name}`,
          message: activePreset.pushTemplates[0]?.message,
        }),
      });
      const data = await res.json();
      setDiagnosticsLog((prev) => [
        {
          kind: 'push',
          httpStatus: Number(data.httpStatus ?? res.status),
          success: Boolean(data.success),
          message: data.message || 'Push procesado',
          rawError:
            data.rawError || (Array.isArray(data.errors) ? data.errors.join(' | ') : undefined),
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    } catch (err: unknown) {
      setDiagnosticsLog((prev) => [
        {
          kind: 'push',
          httpStatus: 500,
          success: false,
          message: err instanceof Error ? err.message : 'Error al enviar push',
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    } finally {
      setActionLoading(null);
    }
  };

  const fullJoinUrl = useMemo(() => {
    if (!provisioned) return '';
    if (typeof window === 'undefined') return provisioned.joinUrl;
    return `${window.location.origin}${provisioned.joinUrl}`;
  }, [provisioned]);

  const resolvedHeroPreviewUrl = useMemo(() => {
    if (!provisioned) return '';
    const base =
      provisioned.heroPreviewUrl ||
      `/api/v1/wallet/assets/${encodeURIComponent(provisioned.merchant.slug)}/hero.png?stamps=${provisioned.pass.current_stamps}&needed=${provisioned.merchant.stamps_needed}&tier=bronze`;
    if (!heroRefreshNonce) return base;
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}r=${heroRefreshNonce}`;
  }, [provisioned, heroRefreshNonce]);

  const handleCopyJoinUrl = async () => {
    if (!fullJoinUrl) return;
    try {
      await navigator.clipboard.writeText(fullJoinUrl);
      setCopiedJoinUrl(true);
      setTimeout(() => setCopiedJoinUrl(false), 2000);
    } catch {
      // Clipboard opcional en contextos HTTP
    }
  };

  const currentStamps = provisioned?.pass.current_stamps ?? 1;
  const serialPreview = provisioned?.pass.pass_serial_number ?? 'DEMO-PREVIEW-01';
  const displayName = provisioned?.merchant.name || businessName || 'Tu Negocio';

  return (
    <div className="min-h-screen bg-[#08080a] text-white selection:bg-[#8b5cf6]/30">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/4 h-96 w-96 rounded-full bg-[#8b5cf6]/12 blur-[140px]" />
        <div className="absolute bottom-0 right-1/5 h-96 w-96 rounded-full bg-[#d4a373]/10 blur-[140px]" />
      </div>

      <header className="relative z-10 border-b border-white/10 bg-[#08080a]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/admin/dashboard"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Panel Admin</span>
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-[#8b5cf6]/40 bg-[#8b5cf6]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-[#c4b5fd]">
                  <Sparkles className="h-3 w-3" /> Modo Demo en Vivo
                </span>
                <span className="text-xs text-zinc-400">Negocio por Negocio</span>
              </div>
              <h1 className="text-base font-bold tracking-tight text-white sm:text-lg">
                Fidelizia Live Demo Studio
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Store className="h-4 w-4 text-[#d4a373]" />
            <span className="hidden md:inline">9 rubros listos para pitch presencial en 60 segundos</span>
            <span className="md:hidden">9 rubros · Pitch 60s</span>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12 lg:gap-8 lg:py-8">
        {/* Left column: Step 1, Step 2, Step 3 & Pitch Script */}
        <div className="space-y-6 lg:col-span-7">
          {/* Collapsible 60s Door-to-Door Sales Script */}
          <div className="overflow-hidden rounded-2xl border border-[#d4a373]/30 bg-[#141210]/90">
            <button
              type="button"
              onClick={() => setIsPitchScriptOpen((prev) => !prev)}
              aria-expanded={isPitchScriptOpen}
              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.03] sm:px-5"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#d4a373]/40 bg-[#d4a373]/15 text-[#f3d5b5]">
                  <BookOpen className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-[#f3d5b5]">
                    Guion de Venta 60s · Puerta a Puerta
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Estructura probada para cerrar a {displayName} sin fricción
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-300">
                {isPitchScriptOpen ? 'Ocultar' : 'Ver guion'}
                {isPitchScriptOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </span>
            </button>

            {isPitchScriptOpen && (
              <div className="grid gap-3 border-t border-white/10 px-4 py-4 text-xs sm:grid-cols-3 sm:px-5">
                <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#c4b5fd]">
                    0–15s · Gancho Visual
                  </span>
                  <p className="mt-1.5 leading-relaxed text-zinc-200">
                    &ldquo;Hola, mira cómo se vería la tarjeta oficial de{' '}
                    <strong className="text-white">{displayName}</strong> dentro del Wallet del celular de tus clientes, sin descargar ninguna app.&rdquo;
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                    15–40s · Efecto Wow
                  </span>
                  <p className="mt-1.5 leading-relaxed text-zinc-200">
                    Escanea el QR con el celular del dueño, guarda la tarjeta y presiona{' '}
                    <strong className="text-white">+1 Sello</strong> y{' '}
                    <strong className="text-white">Push 2×1</strong> para que vea vibrar su propia pantalla de bloqueo.
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#d4a373]">
                    40–60s · Cierre Directo
                  </span>
                  <p className="mt-1.5 leading-relaxed text-zinc-200">
                    &ldquo;Con 1 mensaje en días flojos recuperas la inversión del mes. Te la dejo funcionando hoy mismo en 10 minutos, ¿activamos tu sede?&rdquo;
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Step 1: Configure Prospect Business */}
          <form
            onSubmit={handleProvision}
            className="rounded-3xl border border-white/10 bg-[#111115]/90 p-5 shadow-2xl sm:p-6"
          >
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#d4a373]">
                  Paso 1 · Personaliza al instante
                </p>
                <h2 className="text-lg font-bold text-white sm:text-xl">
                  Configura el negocio del prospecto
                </h2>
              </div>
              <span className="rounded-xl border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-zinc-200">
                {activePreset.label}
              </span>
            </div>

            {/* 9 Verticals */}
            <div className="mb-5">
              <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Rubro del Negocio (9 verticales)
              </label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {BUSINESS_VERTICAL_LIST.map((v) => {
                  const selected = v.id === businessVertical;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => handleSelectVertical(v.id)}
                      className={`min-h-[54px] rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${
                        selected
                          ? 'border-[#8b5cf6] bg-[#8b5cf6]/18 text-white shadow-[0_0_20px_rgba(139,92,246,0.22)]'
                          : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/25 hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold leading-tight">{v.label}</span>
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/20"
                          style={{ backgroundColor: v.defaultBrandColor }}
                        />
                      </div>
                      <p className="mt-1 line-clamp-1 text-[10px] text-zinc-400">
                        {v.shortDesc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Nombre del Negocio
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Ej. Barbería El Rey"
                  className="min-h-[44px] w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-[#8b5cf6]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Color Principal de Marca
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    type="color"
                    aria-label="Selector de color de marca"
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    className="h-11 w-12 shrink-0 cursor-pointer rounded-xl border border-white/15 bg-transparent"
                  />
                  <input
                    type="text"
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    pattern="^#[0-9a-fA-F]{6}$"
                    className="min-h-[44px] w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-[#8b5cf6]"
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Premio al completar la tarjeta
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={200}
                  value={rewardDescription}
                  onChange={(e) => setRewardDescription(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#8b5cf6]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Sellos necesarios ({stampsNeeded})
                </label>
                <input
                  type="range"
                  min={3}
                  max={20}
                  value={stampsNeeded}
                  onChange={(e) => setStampsNeeded(Number(e.target.value))}
                  className="mt-3 w-full accent-[#8b5cf6]"
                />
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Teléfono del dueño (opcional, E.164)
                </label>
                <input
                  type="tel"
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  placeholder="+573001234567"
                  className="min-h-[44px] w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#8b5cf6]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Wallet del teléfono del dueño
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPassType('google')}
                    className={`min-h-[44px] rounded-xl border py-2.5 text-xs font-semibold transition ${
                      passType === 'google'
                        ? 'border-[#8b5cf6] bg-[#8b5cf6]/20 text-white'
                        : 'border-white/10 bg-white/5 text-zinc-400'
                    }`}
                  >
                    Android · Google
                  </button>
                  <button
                    type="button"
                    onClick={() => setPassType('apple')}
                    className={`min-h-[44px] rounded-xl border py-2.5 text-xs font-semibold transition ${
                      passType === 'apple'
                        ? 'border-[#d4a373] bg-[#d4a373]/20 text-white'
                        : 'border-white/10 bg-white/5 text-zinc-400'
                    }`}
                  >
                    iPhone · Apple
                  </button>
                </div>
              </div>
            </div>

            {provisionError && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{provisionError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={provisioning}
              className="mt-6 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#8b5cf6] to-[#6d28d9] px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-[#8b5cf6]/25 transition hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
            >
              {provisioning ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Aprovisionando comercio y pase en vivo...
                </>
              ) : (
                <>
                  <Wallet className="h-4 w-4" />
                  Crear Tarjeta Demo en Vivo
                </>
              )}
            </button>
          </form>

          {/* Step 2 & Step 3 when provisioned */}
          {provisioned && (
            <div className="space-y-6 rounded-3xl border border-white/10 bg-[#111115]/90 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
                    Paso 2 · Entrega al dueño del negocio
                  </p>
                  <h3 className="text-lg font-bold text-white">
                    {provisioned.merchant.name} ·{' '}
                    <span className="font-mono text-xs text-zinc-400">
                      {provisioned.pass.pass_serial_number}
                    </span>
                  </h3>
                </div>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                  {provisioned.pass.current_stamps} / {provisioned.merchant.stamps_needed} sellos
                </span>
              </div>

              {provisioned.walletDiagnostics?.businessVerticalColumnFallback && (
                <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-[11px] text-sky-200">
                  Modo compatibilidad activo: la tabla remota aún no tiene la columna{' '}
                  <code className="font-mono">business_vertical</code>, pero el demo sigue operando normalmente con el rubro{' '}
                  <strong>{activePreset.label}</strong>.
                </div>
              )}

              <div className="grid gap-5 sm:grid-cols-[auto,1fr] sm:items-center">
                <div className="flex flex-col items-center rounded-2xl border border-white/10 bg-white p-3">
                  <RealQrCode value={fullJoinUrl} size={140} />
                  <span className="mt-1.5 flex items-center gap-1 text-[10px] font-semibold text-zinc-800">
                    <QrCode className="h-3 w-3" />
                    /join/{provisioned.merchant.slug}
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2.5">
                    {provisioned.googleSaveUrl ? (
                      <a
                        href={provisioned.googleSaveUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-black transition hover:bg-zinc-200"
                      >
                        <Smartphone className="h-4 w-4" />
                        Guardar en Google Wallet
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
                        Google Wallet:{' '}
                        {provisioned.walletDiagnostics?.googleError ||
                          (provisioned.walletDiagnostics?.googleWallet?.configured
                            ? 'Selecciona Android · Google para generar enlace directo'
                            : 'Credenciales incompletas (GOOGLE_ISSUER_ID / SERVICE_ACCOUNT / PRIVATE_KEY)')}
                      </div>
                    )}

                    {provisioned.appleDownloadUrl ? (
                      <a
                        href={provisioned.appleDownloadUrl}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#d4a373]/50 bg-[#d4a373]/15 px-4 py-2.5 text-xs font-bold text-[#f3d5b5] transition hover:bg-[#d4a373]/25"
                      >
                        <Gift className="h-4 w-4" />
                        Descargar Apple Wallet (.pkpass)
                      </a>
                    ) : (
                      <div className="rounded-xl border border-zinc-700 bg-zinc-900/70 px-3.5 py-2 text-xs text-zinc-400">
                        Apple Wallet: Certificados no configurados en este servidor
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                    <Link
                      href={provisioned.joinUrl}
                      target="_blank"
                      className="inline-flex items-center gap-1 text-[#c4b5fd] hover:underline"
                    >
                      Abrir landing pública <ExternalLink className="h-3 w-3" />
                    </Link>
                    <button
                      type="button"
                      onClick={handleCopyJoinUrl}
                      className="inline-flex items-center gap-1 text-zinc-300 transition hover:text-white"
                    >
                      {copiedJoinUrl ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" />
                          Enlace copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copiar enlace QR
                        </>
                      )}
                    </button>
                    <Link
                      href={provisioned.scannerUrl}
                      target="_blank"
                      className="inline-flex items-center gap-1 text-[#d4a373] hover:underline"
                    >
                      Scanner POS (PIN: 1234) <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              </div>

              {/* Live Server-Rendered Hero PNG Banner */}
              <div className="rounded-2xl border border-white/10 bg-black/40 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-[#c4b5fd]" />
                    <span className="text-xs font-bold text-white">
                      Vista Real del Banner PNG (Google/Apple Wallet)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setHeroImageError(false);
                        setHeroRefreshNonce(Date.now());
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 transition hover:bg-white/10 hover:text-white"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Refrescar PNG
                    </button>
                    {resolvedHeroPreviewUrl && (
                      <a
                        href={resolvedHeroPreviewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[#c4b5fd] hover:underline"
                      >
                        Abrir <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>

                {heroImageError ? (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-6 text-center text-xs text-amber-200">
                    No se pudo cargar el banner PNG desde el servidor. Presiona{' '}
                    <strong>Refrescar PNG</strong> para reintentar.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0b0b0e]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resolvedHeroPreviewUrl}
                      alt={`Banner real de Wallet para ${provisioned.merchant.name}`}
                      onError={() => setHeroImageError(true)}
                      className="h-auto w-full object-cover"
                    />
                  </div>
                )}
                <p className="mt-2 font-mono text-[10px] text-zinc-500">
                  Renderizado dinámico en servidor · {provisioned.pass.current_stamps}/
                  {provisioned.merchant.stamps_needed} sellos · Se actualiza al sumar sellos.
                </p>
              </div>

              {/* Step 3: Live Controls */}
              <div className="border-t border-white/10 pt-5">
                <p className="mb-3 text-[11px] font-bold uppercase tracking-widest text-[#d4a373]">
                  Paso 3 · Prueba en vivo frente al cliente
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={handleSimulateStamp}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-[#8b5cf6]/50 bg-[#8b5cf6]/18 px-4 py-3 text-xs font-bold text-white transition hover:bg-[#8b5cf6]/28 active:scale-[0.98] disabled:opacity-50"
                  >
                    <PlusCircle className="h-4 w-4 text-[#c4b5fd]" />
                    {actionLoading === 'stamp'
                      ? 'Sumando sello...'
                      : '+1 Sello (Simular Visita)'}
                  </button>

                  <button
                    type="button"
                    disabled={actionLoading !== null}
                    onClick={handleTestPush}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-[#d4a373]/50 bg-[#d4a373]/18 px-4 py-3 text-xs font-bold text-[#f3d5b5] transition hover:bg-[#d4a373]/28 active:scale-[0.98] disabled:opacity-50"
                  >
                    <Bell className="h-4 w-4 text-[#d4a373]" />
                    {actionLoading === 'push'
                      ? 'Enviando push...'
                      : 'Disparar Push 2×1'}
                  </button>
                </div>

                {diagnosticsLog.length > 0 && (
                  <div className="mt-4 space-y-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Telemetría HTTP en tiempo real
                    </p>
                    {diagnosticsLog.map((entry, idx) => (
                      <div
                        key={`${entry.timestamp}-${idx}`}
                        className={`rounded-xl border px-4 py-2.5 text-xs ${
                          entry.success
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                            : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                          <span className="flex items-center gap-1.5">
                            {entry.success ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                            )}
                            <span className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-[10px]">
                              HTTP {entry.httpStatus}
                            </span>
                            <span>{entry.kind === 'stamp' ? '+1 Sello' : 'Push 2×1'}</span>
                          </span>
                          <span className="font-mono text-[10px] opacity-75">
                            {entry.timestamp}
                          </span>
                        </div>
                        <p className="mt-1">{entry.message}</p>
                        {entry.rawError && entry.rawError !== entry.message && (
                          <p className="mt-1 font-mono text-[10px] opacity-75">
                            Detalle técnico: {entry.rawError}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right column: Real-time LivePassPreview */}
        <div className="lg:col-span-5">
          <div className="sticky top-6 rounded-3xl border border-white/10 bg-[#111115]/90 p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
                  Vista Previa en Tiempo Real
                </p>
                <h3 className="text-base font-bold text-white">
                  {businessName || 'Tu Negocio'}
                </h3>
              </div>
              <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300">
                {passType === 'google' ? 'Google Wallet' : 'Apple Wallet'}
              </span>
            </div>

            <div className="flex justify-center py-2">
              <LivePassPreview
                merchantName={businessName || 'Tu Negocio'}
                customerName="Dueño / Cliente VIP"
                passSerialNumber={serialPreview}
                currentStamps={currentStamps}
                totalNeeded={stampsNeeded}
                rewardDescription={rewardDescription}
                passType={passType}
                brandColor={brandColor}
                businessVertical={businessVertical}
                cardGradient={activePreset.defaultGradient}
                rewardMilestones={activePreset.defaultMilestones}
                locationAddress="Zona T · Sede Principal"
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
