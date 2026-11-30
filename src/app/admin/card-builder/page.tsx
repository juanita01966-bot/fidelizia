'use client';

import React, { useEffect, useState } from 'react';
import { CreditCard, Save, Loader2, Sparkles, Image as ImageIcon, RefreshCw, ExternalLink } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { LivePassPreview } from '@/components/passes/LivePassPreview';
import { soundEngine } from '@/lib/audio/sound-effects';
import {
  BUSINESS_VERTICAL_LIST,
  getVerticalPreset,
  inferMerchantVertical,
} from '@/lib/presets/business-verticals';
import type { BusinessVerticalId, CardGradientConfig, RewardMilestone } from '@/types/domain';
import { toast } from 'sonner';

export default function CardBuilderPage() {
  const [merchantName, setMerchantName] = useState('Fidelizia');
  const [merchantSlug, setMerchantSlug] = useState<string | null>(null);
  const [heroVersion, setHeroVersion] = useState<number>(() => Date.now());
  const [heroImgError, setHeroImgError] = useState(false);
  const [businessVertical, setBusinessVertical] = useState<BusinessVerticalId>('custom');
  const [brandColor, setBrandColor] = useState('#8b5cf6');
  const [secondaryColor, setSecondaryColor] = useState<string | undefined>(undefined);
  const [cardGradient, setCardGradient] = useState<CardGradientConfig | undefined>(undefined);
  const [rewardMilestones, setRewardMilestones] = useState<RewardMilestone[] | undefined>(undefined);
  const [stampsNeeded, setStampsNeeded] = useState(10);
  const [rewardDescription, setRewardDescription] = useState('');
  const [passType, setPassType] = useState<'apple' | 'google'>('google');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const colorPresets = [
    { name: 'Púrpura PBR Táctico', value: '#8b5cf6' },
    { name: 'Oro Champaña Cepillado', value: '#d4a373' },
    { name: 'Esmeralda Botánico', value: '#10b981' },
    { name: 'Zafiro Profundo', value: '#3b82f6' },
    { name: 'Carbón Mecha', value: '#3f3f46' },
  ];

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/v1/admin/overview', {
      cache: 'no-store',
      credentials: 'include',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.merchant) {
          setMerchantName(data.merchant.name);
          setMerchantSlug(data.merchant.slug || null);
          setBusinessVertical(inferMerchantVertical(data.merchant));
          setBrandColor(data.merchant.brand_color || '#8b5cf6');
          setSecondaryColor(data.merchant.secondary_color || undefined);
          setCardGradient(data.merchant.card_gradient || undefined);
          setRewardMilestones(data.merchant.reward_milestones || undefined);
          setStampsNeeded(data.merchant.stamps_needed || 10);
          setRewardDescription(data.merchant.reward_description || '');
        }
      })
      .catch(() => {
        // Ignore abort
      })
      .finally(() => setIsLoading(false));

    return () => controller.abort();
  }, []);

  const handleApplyVerticalPreset = () => {
    const preset = getVerticalPreset(businessVertical);
    setBrandColor(preset.defaultBrandColor);
    setSecondaryColor(preset.defaultSecondaryColor);
    setCardGradient(preset.defaultGradient);
    setRewardDescription(preset.defaultReward);
    setRewardMilestones(preset.defaultMilestones);
    toast.success(`Preset "${preset.label}" aplicado`, {
      description: 'Colores, premio y hitos actualizados. Guarda para sincronizar con Wallet.',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const res = await fetch('/api/v1/merchant/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          business_vertical: businessVertical,
          brand_color: brandColor,
          ...(secondaryColor ? { secondary_color: secondaryColor } : {}),
          ...(cardGradient ? { card_gradient: cardGradient } : {}),
          ...(rewardMilestones ? { reward_milestones: rewardMilestones } : {}),
          stamps_needed: Number(stampsNeeded),
          reward_description: rewardDescription.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'No se pudieron guardar los cambios');
      }
      soundEngine.playScanSuccess();
      setHeroImgError(false);
      setHeroVersion(Date.now());
      toast.success('¡Diseño de tarjeta guardado en servidor!', {
        description: `Google Wallet: ${data.googleWalletSync ? 'Sincronizado' : 'Pendiente'} · Pases Apple actualizados: ${data.appleWalletUpdated || 0}`,
      });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error guardando diseño');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="py-20 flex flex-col items-center gap-2 text-zinc-400 text-xs font-mono">
        <Loader2 className="w-6 h-6 animate-spin text-brand-400" />
        <span>Cargando diseñador de tarjeta...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-left">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
          <CreditCard className="w-6 h-6 text-brand-400" />
          Diseñador de Tarjeta Digital
        </h1>
        <p className="text-xs text-zinc-400 mt-1">
          Personaliza la estética, sellos requeridos y recompensas visuales de tus pases en Apple y Google Wallet.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        <Card>
          <CardHeader>
            <CardTitle>Parámetros Visuales y Reglas</CardTitle>
            <CardDescription>
              Los cambios se guardan en Supabase y se sincronizan con las tarjetas instaladas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-5">
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="card-business-vertical" className="text-xs font-mono text-zinc-300">
                    Rubro del Negocio (business_vertical)
                  </label>
                  <button
                    type="button"
                    onClick={handleApplyVerticalPreset}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-brand-400/40 bg-brand-500/15 px-2.5 py-1 text-[11px] font-semibold text-brand-300 hover:bg-brand-500/25 transition-colors"
                  >
                    <Sparkles className="w-3 h-3" />
                    Aplicar Preset del Rubro
                  </button>
                </div>
                <select
                  id="card-business-vertical"
                  value={businessVertical}
                  onChange={(e) => setBusinessVertical(e.target.value as BusinessVerticalId)}
                  className="w-full bg-surface-100 border border-white/10 rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-brand-500"
                >
                  {BUSINESS_VERTICAL_LIST.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} — {v.shortDesc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="card-brand-color" className="text-xs font-mono text-zinc-300 block mb-2">
                  Color Primario de la Tarjeta
                </label>
                <div className="flex items-center gap-3 mb-3">
                  <input
                    type="color"
                    aria-label="Selector de color primario"
                    value={/^#[0-9a-fA-F]{6}$/.test(brandColor) ? brandColor : '#8b5cf6'}
                    onChange={(e) => setBrandColor(e.target.value)}
                    className="w-9 h-9 rounded-lg border border-white/20 bg-transparent cursor-pointer shrink-0"
                  />
                  <input
                    id="card-brand-color"
                    type="text"
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    className="w-28 bg-surface-100 border border-white/10 rounded px-2.5 py-1.5 text-xs font-mono text-white"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {colorPresets.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setBrandColor(preset.value)}
                      className="px-2.5 py-1 rounded text-xs border border-white/5 flex items-center gap-1.5 hover:bg-white/5 text-zinc-300 transition-colors"
                    >
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: preset.value }} />
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-xs font-mono text-zinc-300 block mb-1">
                  Cantidad de Sellos para Ganar Premio
                </span>
                <div className="flex gap-2">
                  {[6, 8, 10, 12].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setStampsNeeded(num)}
                      className={`flex-1 py-2 rounded border text-xs font-mono font-bold transition-all ${
                        stampsNeeded === num
                          ? 'bg-brand-500/30 border-brand-400 text-white shadow-glow-purple'
                          : 'bg-surface-100 border-white/5 text-zinc-400'
                      }`}
                    >
                      {num} Sellos
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="card-reward-desc" className="text-xs font-mono text-zinc-300 block mb-1">
                  Descripción del Premio Ganado *
                </label>
                <input
                  id="card-reward-desc"
                  type="text"
                  required
                  value={rewardDescription}
                  onChange={(e) => setRewardDescription(e.target.value)}
                  placeholder="Ej: Café de Especialidad + Croissant de Almendras"
                  className="w-full bg-surface-100 border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <span className="text-xs font-mono text-zinc-300 block mb-1.5">Previsualizar en:</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPassType('apple')}
                    className={`flex-1 py-2 rounded text-xs font-medium border transition-all ${
                      passType === 'apple'
                        ? 'bg-purple-500/20 border-purple-400 text-white font-bold'
                        : 'bg-surface-100 border-white/5 text-zinc-400'
                    }`}
                  >
                    Apple Wallet (iOS)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPassType('google')}
                    className={`flex-1 py-2 rounded text-xs font-medium border transition-all ${
                      passType === 'google'
                        ? 'bg-purple-500/20 border-purple-400 text-white font-bold'
                        : 'bg-surface-100 border-white/5 text-zinc-400'
                    }`}
                  >
                    Google Wallet (Android)
                  </button>
                </div>
              </div>

              <Button type="submit" variant="primary" size="md" isLoading={isSaving} className="w-full">
                <Save className="w-4 h-4 mr-2" />
                Guardar y Sincronizar Cambios
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="flex flex-col items-center space-y-5">
          <span className="text-xs font-mono text-zinc-400 uppercase tracking-wider">
            Previsualización Interactiva a 60 FPS
          </span>
          <LivePassPreview
            merchantName={merchantName}
            customerName="Titular VIP"
            passSerialNumber="PASS-PREVIEW-001"
            currentStamps={Math.min(4, stampsNeeded)}
            totalNeeded={stampsNeeded}
            rewardDescription={rewardDescription || 'Premio de Autor'}
            passType={passType}
            brandColor={brandColor}
            businessVertical={businessVertical}
            cardGradient={cardGradient}
            rewardMilestones={rewardMilestones}
          />

          {merchantSlug && (
            <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                  <ImageIcon className="w-3.5 h-3.5 text-brand-400" />
                  Vista Real del Banner PNG (Wallet)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setHeroImgError(false);
                      setHeroVersion(Date.now());
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Refrescar
                  </button>
                  <a
                    href={`/api/v1/wallet/assets/${encodeURIComponent(merchantSlug)}/hero.png?stamps=${Math.min(4, stampsNeeded)}&needed=${stampsNeeded}&tier=bronze&v=${heroVersion}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[10px] text-brand-300 hover:underline"
                  >
                    Abrir <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
              {heroImgError ? (
                <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg p-3 text-center">
                  Guarda los cambios o presiona Refrescar para cargar el banner PNG del servidor.
                </p>
              ) : (
                <div className="overflow-hidden rounded-xl border border-white/10 bg-black/50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/v1/wallet/assets/${encodeURIComponent(merchantSlug)}/hero.png?stamps=${Math.min(4, stampsNeeded)}&needed=${stampsNeeded}&tier=bronze&v=${heroVersion}`}
                    alt={`Banner PNG real de ${merchantName}`}
                    onError={() => setHeroImgError(true)}
                    className="w-full h-auto object-cover"
                  />
                </div>
              )}
              <p className="text-[10px] text-zinc-500 font-mono">
                Refleja la última configuración guardada en Supabase para Google y Apple Wallet.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
