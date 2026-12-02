'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { BellRing, Check, Plus, RotateCcw } from 'lucide-react';
import { LivePassPreview } from '@/components/passes/LivePassPreview';
import {
  getVerticalPreset,
  type BusinessVerticalId,
} from '@/lib/presets/business-verticals';
import { VerticalIcon } from './VerticalIcon';
import { EASE_EDITORIAL, Tilt3DCard } from './MotionPrimitives';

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

interface PushBannerState {
  id: number;
  merchantName: string;
  title: string;
  message: string;
  isReward: boolean;
}

export function LandingHeroPass() {
  const prefersReduced = useReducedMotion();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [stampsByVertical, setStampsByVertical] = useState<Record<string, number>>(
    () =>
      Object.fromEntries(HERO_SAMPLES.map((item) => [item.verticalId, item.stamps]))
  );
  const [pulseCount, setPulseCount] = useState(0);
  const [pushBanner, setPushBanner] = useState<PushBannerState | null>(null);
  const pushTimerRef = useRef<number | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const sample = HERO_SAMPLES[selectedIndex];
  const preset = getVerticalPreset(sample.verticalId);
  const currentStamps = stampsByVertical[sample.verticalId] ?? sample.stamps;
  const isCompleted = currentStamps >= sample.totalNeeded;

  useEffect(() => {
    return () => {
      if (pushTimerRef.current !== null) {
        window.clearTimeout(pushTimerRef.current);
      }
    };
  }, []);

  const clearPushTimer = () => {
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
  };

  const handleSelectTab = (idx: number) => {
    setSelectedIndex(idx);
    clearPushTimer();
    setPushBanner(null);
  };

  const fireMicroConfetti = () => {
    if (prefersReduced || typeof window === 'undefined') return;

    let originX = 0.72;
    let originY = 0.55;
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      originX = (rect.left + rect.width / 2) / window.innerWidth;
      originY = (rect.top + rect.height / 2) / window.innerHeight;
    }

    confetti({
      particleCount: 36,
      spread: 58,
      startVelocity: 26,
      ticks: 140,
      scalar: 0.8,
      colors: ['#d4a373', '#e9c49a', '#10b981', '#34d399', '#faf7f2'],
      origin: { x: originX, y: originY },
      disableForReducedMotion: true,
    });
  };

  const handleSimulateStamp = () => {
    clearPushTimer();

    if (isCompleted) {
      setStampsByVertical((prev) => ({
        ...prev,
        [sample.verticalId]: sample.stamps,
      }));
      setPushBanner(null);
      return;
    }

    const nextStamps = Math.min(sample.totalNeeded, currentStamps + 1);
    const reachedReward = nextStamps >= sample.totalNeeded;

    setStampsByVertical((prev) => ({
      ...prev,
      [sample.verticalId]: nextStamps,
    }));
    setPulseCount((c) => c + 1);

    const pushTemplate = preset.pushTemplates[0];
    setPushBanner({
      id: Date.now(),
      merchantName: sample.merchantName,
      title: reachedReward
        ? `Premio desbloqueado · ${sample.totalNeeded}/${sample.totalNeeded}`
        : pushTemplate.title,
      message: reachedReward
        ? `¡Listo para canjear! ${preset.defaultReward}.`
        : pushTemplate.message,
      isReward: reachedReward,
    });

    if (reachedReward) {
      fireMicroConfetti();
    }

    pushTimerRef.current = window.setTimeout(() => {
      setPushBanner(null);
      pushTimerRef.current = null;
    }, 4800);
  };

  return (
    <div className="w-full flex flex-col items-center">
      {/* Tabs con indicador compartido layoutId */}
      <div
        className="inline-flex flex-wrap items-center justify-center gap-1 p-1 rounded-xl bg-[#0e0c0b]/95 border border-[#fff8ee]/[0.09] mb-5"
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
              onClick={() => handleSelectTab(idx)}
              className={`relative px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${
                isActive ? 'text-[#090807]' : 'text-zinc-400 hover:text-[#faf7f2]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="hero-vertical-tab"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-[#d4a373]"
                />
              )}
              <span
                className="relative z-10 flex items-center"
                style={{ color: isActive ? '#090807' : itemPreset.defaultBrandColor }}
              >
                <VerticalIcon iconId={itemPreset.stampIcon} className="w-3.5 h-3.5" />
              </span>
              <span className="relative z-10 font-semibold">{item.pillLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Contenedor de tarjeta 3D + Push de pantalla de bloqueo */}
      <div className="relative w-full flex justify-center">
        {/* Notificación Push animada estilo pantalla de bloqueo */}
        <AnimatePresence>
          {pushBanner && (
            <motion.div
              key={pushBanner.id}
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -18, scale: 0.96 }}
              animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 360, damping: 26 }}
              role="status"
              aria-live="polite"
              className="absolute -top-3 left-1/2 -translate-x-1/2 z-30 w-[92%] max-w-[336px] rounded-2xl bg-[#161311]/95 backdrop-blur-xl border border-[#d4a373]/35 shadow-[0_18px_45px_rgba(0,0,0,0.8)] p-3.5"
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                    pushBanner.isReward
                      ? 'bg-[#10b981]/15 border-[#10b981]/40 text-[#34d399]'
                      : 'bg-[#d4a373]/15 border-[#d4a373]/35 text-[#e9c49a]'
                  }`}
                >
                  {pushBanner.isReward ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <BellRing className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-zinc-400 truncate">
                      {pushBanner.merchantName}
                    </span>
                    <span className="text-[10px] font-mono-tabular text-[#34d399] shrink-0">
                      ahora
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#faf7f2] mt-0.5 leading-snug">
                    {pushBanner.title}
                  </p>
                  <p className="text-[11px] text-zinc-300 mt-0.5 leading-snug line-clamp-2">
                    {pushBanner.message}
                  </p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <Tilt3DCard maxTilt={7} className="w-full flex justify-center">
          <AnimatePresence mode="wait">
            <motion.div
              key={sample.verticalId}
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={
                prefersReduced
                  ? { opacity: 1 }
                  : {
                      opacity: 1,
                      y: 0,
                      scale: pulseCount > 0 ? [1, 1.018, 1] : 1,
                    }
              }
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: EASE_EDITORIAL }}
              className="w-full flex justify-center"
            >
              <LivePassPreview
                merchantName={sample.merchantName}
                customerName={sample.customerName}
                passSerialNumber={sample.serial}
                currentStamps={currentStamps}
                totalNeeded={sample.totalNeeded}
                rewardDescription={preset.defaultReward}
                passType="google"
                brandColor={preset.defaultBrandColor}
                businessVertical={sample.verticalId}
                cardGradient={preset.defaultGradient}
                rewardMilestones={preset.defaultMilestones}
                loyaltyTier={isCompleted ? 'gold' : 'silver'}
                totalRewardsRedeemed={isCompleted ? 2 : 1}
              />
            </motion.div>
          </AnimatePresence>
        </Tilt3DCard>
      </div>

      {/* Control táctil interactivo: Simular sello en caja */}
      <div className="mt-5 w-full max-w-[340px] flex flex-col items-center gap-2.5">
        <motion.button
          ref={buttonRef}
          type="button"
          onClick={handleSimulateStamp}
          whileTap={prefersReduced ? undefined : { scale: 0.97 }}
          className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors border ${
            isCompleted
              ? 'bg-[#10b981]/15 hover:bg-[#10b981]/25 text-[#34d399] border-[#10b981]/40'
              : 'bg-[#161311] hover:bg-[#1e1916] text-[#faf7f2] border-[#d4a373]/35 hover:border-[#d4a373]/65'
          }`}
        >
          {isCompleted ? (
            <>
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Premio completado · Reiniciar tarjeta</span>
            </>
          ) : (
            <>
              <Plus className="w-4 h-4 text-[#d4a373]" />
              <span>Simular sello en caja</span>
              <span className="font-mono-tabular text-[11px] text-[#d4a373] ml-1">
                {currentStamps}/{sample.totalNeeded}
              </span>
            </>
          )}
        </motion.button>

        <p className="text-[11px] font-mono-tabular text-zinc-500 text-center">
          Google Wallet y pantalla de inicio · Prueba el sello y el push en vivo
        </p>
      </div>
    </div>
  );
}
