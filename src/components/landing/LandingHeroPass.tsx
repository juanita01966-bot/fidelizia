'use client';

import React, { useState } from 'react';
import { LivePassPreview } from '@/components/passes/LivePassPreview';
import { getVerticalPreset, type BusinessVerticalId } from '@/lib/presets/business-verticals';
import { VerticalIcon } from './VerticalIcon';

interface HeroShowcaseSample {
  verticalId: BusinessVerticalId;
  pillLabel: string;
  merchantName: string;
  customerName: string;
  serial: string;
  stamps: number;
  totalNeeded: number;
}

const HERO_SAMPLES: HeroShowcaseSample[] = [
  {
    verticalId: 'cafe',
    pillLabel: 'Cafetería',
    merchantName: 'Café Origen Armenia',
    customerName: 'Laura Gómez',
    serial: 'FDZ-CAFE-2026',
    stamps: 7,
    totalNeeded: 10,
  },
  {
    verticalId: 'barbershop',
    pillLabel: 'Barbería',
    merchantName: 'Barbería El Rey',
    customerName: 'Camilo Restrepo',
    serial: 'FDZ-BARB-2026',
    stamps: 6,
    totalNeeded: 8,
  },
  {
    verticalId: 'restaurant',
    pillLabel: 'Restaurante',
    merchantName: 'Bistró La Brasa',
    customerName: 'Valentina Ríos',
    serial: 'FDZ-REST-2026',
    stamps: 5,
    totalNeeded: 8,
  },
  {
    verticalId: 'beauty_spa',
    pillLabel: 'Estética & Spa',
    merchantName: 'Aura Beauty Studio',
    customerName: 'Mariana Mejía',
    serial: 'FDZ-SPA-2026',
    stamps: 4,
    totalNeeded: 6,
  },
];

export function LandingHeroPass() {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const sample = HERO_SAMPLES[selectedIndex];
  const preset = getVerticalPreset(sample.verticalId);

  return (
    <div className="w-full flex flex-col items-center">
      <div
        className="inline-flex flex-wrap items-center justify-center gap-1.5 p-1.5 rounded-xl bg-surface-200/90 border border-white/10 mb-5 shadow-doppelrand"
        role="tablist"
        aria-label="Ejemplos de tarjeta por negocio"
      >
        {HERO_SAMPLES.map((item, idx) => {
          const itemPreset = getVerticalPreset(item.verticalId);
          const isActive = idx === selectedIndex;
          return (
            <button
              key={item.verticalId}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setSelectedIndex(idx)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 ${
                isActive
                  ? 'bg-brand-600 text-white shadow-glow-purple border border-brand-400/40'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              <span style={{ color: isActive ? '#ffffff' : itemPreset.defaultBrandColor }}>
                <VerticalIcon iconId={itemPreset.stampIcon} className="w-3.5 h-3.5" />
              </span>
              <span>{item.pillLabel}</span>
            </button>
          );
        })}
      </div>

      <div className="w-full flex justify-center">
        <LivePassPreview
          merchantName={sample.merchantName}
          customerName={sample.customerName}
          passSerialNumber={sample.serial}
          currentStamps={sample.stamps}
          totalNeeded={sample.totalNeeded}
          rewardDescription={preset.defaultReward}
          passType="google"
          brandColor={preset.defaultBrandColor}
          businessVertical={sample.verticalId}
          cardGradient={preset.defaultGradient}
          rewardMilestones={preset.defaultMilestones}
          loyaltyTier="silver"
          totalRewardsRedeemed={1}
        />
      </div>

      <p className="mt-4 text-[11px] font-mono text-zinc-500 text-center">
        Vista real de tarjeta en Google Wallet y pantalla de inicio · Toca una categoría para probar
      </p>
    </div>
  );
}
