'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, BellRing, Gift, Milestone } from 'lucide-react';
import {
  BUSINESS_VERTICAL_LIST,
  type BusinessVerticalId,
} from '@/lib/presets/business-verticals';
import { VerticalIcon } from './VerticalIcon';
import { EASE_EDITORIAL } from './MotionPrimitives';

export function VerticalsMasterDetail() {
  const prefersReduced = useReducedMotion();
  const [selectedId, setSelectedId] = useState<BusinessVerticalId>(
    BUSINESS_VERTICAL_LIST[0].id
  );

  const activeVertical =
    BUSINESS_VERTICAL_LIST.find((v) => v.id === selectedId) ??
    BUSINESS_VERTICAL_LIST[0];
  const primaryPush = activeVertical.pushTemplates[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
      {/* Selector Master (5 cols en desktop, rail horizontal snap en móvil) */}
      <div
        role="tablist"
        aria-label="Verticales de negocio disponibles"
        className="lg:col-span-5 flex lg:flex-col gap-2 overflow-x-auto lg:overflow-visible pb-2 lg:pb-0 snap-x snap-mandatory custom-scrollbar"
      >
        {BUSINESS_VERTICAL_LIST.map((vertical) => {
          const isActive = vertical.id === activeVertical.id;
          return (
            <button
              key={vertical.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setSelectedId(vertical.id)}
              className={`relative snap-start shrink-0 lg:shrink flex items-center gap-3 px-4 py-3 rounded-xl text-left transition-colors border ${
                isActive
                  ? 'bg-[#161311] border-[#d4a373]/35 text-[#faf7f2]'
                  : 'bg-[#0e0c0b]/70 border-[#fff8ee]/[0.07] text-zinc-400 hover:text-[#faf7f2] hover:border-[#fff8ee]/[0.16]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="vertical-rail"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="hidden lg:block absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-full bg-[#d4a373]"
                />
              )}

              <span
                className="w-9 h-9 rounded-lg flex items-center justify-center border shrink-0"
                style={{
                  backgroundColor: `${vertical.defaultBrandColor}18`,
                  borderColor: `${vertical.defaultBrandColor}40`,
                  color: vertical.defaultBrandColor,
                }}
              >
                <VerticalIcon iconId={vertical.stampIcon} className="w-4 h-4" />
              </span>

              <div className="min-w-0 flex-1">
                <span className="text-sm font-semibold block truncate">
                  {vertical.label}
                </span>
                <span className="hidden lg:block text-xs text-zinc-500 truncate mt-0.5">
                  {vertical.defaultReward}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Panel Detail Vivo (7 cols) */}
      <div className="lg:col-span-7">
        <div className="rounded-2xl bg-[#0e0c0b] border border-[#fff8ee]/[0.09] p-6 sm:p-8 min-h-[460px] flex flex-col justify-between">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeVertical.id}
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: EASE_EDITORIAL }}
              className="space-y-6"
            >
              {/* Encabezado de vertical */}
              <div className="flex items-start justify-between gap-4 border-b border-[#fff8ee]/[0.08] pb-5">
                <div className="flex items-center gap-3.5">
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center border shrink-0"
                    style={{
                      backgroundColor: `${activeVertical.defaultBrandColor}1f`,
                      borderColor: `${activeVertical.defaultBrandColor}55`,
                      color: activeVertical.defaultBrandColor,
                    }}
                  >
                    <VerticalIcon
                      iconId={activeVertical.stampIcon}
                      className="w-6 h-6"
                    />
                  </div>
                  <div>
                    <h3 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#faf7f2]">
                      {activeVertical.label}
                    </h3>
                    <p className="text-sm text-zinc-400 mt-0.5">
                      {activeVertical.shortDesc}
                    </p>
                  </div>
                </div>
              </div>

              {/* Premio principal */}
              <div className="rounded-xl bg-[#161311] border border-[#d4a373]/25 p-4 flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-[#d4a373]/15 border border-[#d4a373]/30 flex items-center justify-center text-[#d4a373] shrink-0">
                  <Gift className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#d4a373] block">
                    Premio principal configurado
                  </span>
                  <p className="text-sm sm:text-base font-semibold text-[#faf7f2] mt-0.5">
                    {activeVertical.defaultReward}
                  </p>
                </div>
              </div>

              {/* Hitos de recompensa */}
              <div>
                <div className="flex items-center gap-2 text-xs font-mono-tabular uppercase tracking-wider text-zinc-400 mb-3">
                  <Milestone className="w-3.5 h-3.5 text-[#d4a373]" />
                  <span>Hitos de sellos incluidos</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {activeVertical.defaultMilestones.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl bg-[#161311]/70 border border-[#fff8ee]/[0.07] p-3.5"
                    >
                      <span className="inline-block text-xs font-mono-tabular font-semibold text-[#34d399] mb-1.5">
                        Sello #{m.stamp_number}
                      </span>
                      <p className="text-xs text-zinc-300 leading-relaxed">
                        {m.reward}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Mockup de Push en pantalla de bloqueo */}
              <div>
                <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-zinc-500 block mb-2.5">
                  Ejemplo de Push RFM en pantalla de bloqueo
                </span>
                <div className="rounded-2xl bg-[#070606] border border-[#fff8ee]/[0.1] p-4 shadow-[0_14px_34px_rgba(0,0,0,0.6)]">
                  <div className="flex items-start gap-3">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center border shrink-0 mt-0.5"
                      style={{
                        backgroundColor: `${activeVertical.defaultBrandColor}20`,
                        borderColor: `${activeVertical.defaultBrandColor}45`,
                        color: activeVertical.defaultBrandColor,
                      }}
                    >
                      <BellRing className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono-tabular text-zinc-400 truncate">
                          {activeVertical.label} · Google Wallet
                        </span>
                        <span className="text-[11px] font-mono-tabular text-zinc-500 shrink-0">
                          hace 1 min
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#faf7f2] mt-1">
                        {primaryPush.title}
                      </p>
                      <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
                        {primaryPush.message}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer CTA */}
              <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#fff8ee]/[0.08]">
                <span className="text-xs font-mono-tabular text-zinc-500">
                  Personalizable con tu logo, colores y premio en 10 min
                </span>
                <Link
                  href="/demo"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold bg-[#d4a373] hover:bg-[#e9c49a] text-[#090807] transition-colors shrink-0"
                >
                  <span>Probar esta vertical en /demo</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
