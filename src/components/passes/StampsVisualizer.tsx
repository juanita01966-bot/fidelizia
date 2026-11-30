'use client';

import React from 'react';
import {
  Sparkles,
  Check,
  Coffee,
  Gift,
  Cookie,
  Percent,
  Star,
  CupSoda,
  Scissors,
  UtensilsCrossed,
  Dumbbell,
  ShoppingBag,
  PawPrint,
  Car,
} from 'lucide-react';
import {
  getVerticalPreset,
  type BusinessVerticalId,
  type StampIconId,
} from '@/lib/presets/business-verticals';
import { RewardMilestone } from '@/types/domain';
import { cn } from '@/lib/utils';

interface StampsVisualizerProps {
  currentStamps: number;
  totalNeeded: number;
  brandColor?: string;
  milestones?: RewardMilestone[];
  stampIcon?: StampIconId;
  businessVertical?: BusinessVerticalId;
}

export function renderVerticalStampIcon(iconId: StampIconId = 'star', className = 'w-3.5 h-3.5') {
  switch (iconId) {
    case 'coffee':
      return <Coffee className={className} />;
    case 'scissors':
      return <Scissors className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'utensils':
      return <UtensilsCrossed className={className} />;
    case 'dumbbell':
      return <Dumbbell className={className} />;
    case 'shopping-bag':
      return <ShoppingBag className={className} />;
    case 'paw-print':
      return <PawPrint className={className} />;
    case 'car':
      return <Car className={className} />;
    case 'star':
    default:
      return <Star className={className} />;
  }
}

function renderMilestoneIcon(iconType?: string, className = 'w-3 h-3') {
  switch (iconType) {
    case 'cookie':
      return <Cookie className={className} />;
    case 'gift':
      return <Gift className={className} />;
    case 'percent':
      return <Percent className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'star':
      return <Star className={className} />;
    case 'cup':
      return <CupSoda className={className} />;
    case 'coffee':
    default:
      return <Coffee className={className} />;
  }
}

export function StampsVisualizer({
  currentStamps,
  totalNeeded = 10,
  brandColor = '#8b5cf6',
  milestones = [],
  stampIcon,
  businessVertical,
}: StampsVisualizerProps) {
  const safeTotal = Math.max(1, totalNeeded);
  const safeCurrent = Math.max(0, currentStamps);
  const stamps = Array.from({ length: safeTotal }, (_, i) => i + 1);
  const resolvedStampIcon: StampIconId =
    stampIcon ?? (businessVertical ? getVerticalPreset(businessVertical).stampIcon : 'star');
  const completionPct = Math.min(100, Math.round((safeCurrent / safeTotal) * 100));
  const isRewardReady = safeCurrent >= safeTotal;

  return (
    <div className="w-full text-left">
      <div className="flex items-center justify-between mb-2.5 text-[11px] font-mono text-zinc-400">
        <span className="flex items-center gap-1.5 text-zinc-200 font-semibold tracking-[0.08em] uppercase">
          <span style={{ color: brandColor }} className="shrink-0">
            {renderVerticalStampIcon(resolvedStampIcon, 'w-3.5 h-3.5')}
          </span>
          <span>Progreso de Lealtad</span>
        </span>
        <span className="text-white font-bold tabular-nums bg-black/55 px-2 py-0.5 rounded-md border border-white/10">
          {safeCurrent} / {safeTotal} SELLOS
        </span>
      </div>

      <div className="grid grid-cols-5 gap-2">
        {stamps.map((stampNum) => {
          const isStamped = stampNum <= safeCurrent;
          const isNext = stampNum === safeCurrent + 1 && !isRewardReady;
          const isGoal = stampNum === safeTotal;
          const milestone = milestones.find((m) => m.stamp_number === stampNum);

          return (
            <div
              key={stampNum}
              className={cn(
                'group aspect-square rounded-xl relative flex flex-col items-center justify-center transition-all duration-300',
                isStamped
                  ? 'border text-white'
                  : 'bg-gradient-to-b from-black/75 via-zinc-950/90 to-black border text-zinc-500 shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]',
                !isStamped && !isNext && !isGoal && 'border-white/[0.09]',
                isNext && 'border-dashed'
              )}
              style={
                isStamped
                  ? {
                      background: `radial-gradient(circle at 35% 25%, ${brandColor}3d 0%, ${brandColor}16 70%, rgba(0,0,0,0.45) 100%)`,
                      borderColor: `${brandColor}95`,
                      boxShadow: `inset 0 1px 2px rgba(255,255,255,0.28), 0 0 14px ${brandColor}30`,
                    }
                  : isNext
                    ? {
                        borderColor: `${brandColor}b8`,
                        backgroundColor: `${brandColor}14`,
                        boxShadow: `0 0 12px ${brandColor}24`,
                      }
                    : isGoal
                      ? {
                          borderColor: `${brandColor}66`,
                          backgroundColor: `${brandColor}0f`,
                        }
                      : undefined
              }
              title={milestone ? `Hito #${stampNum}: ${milestone.reward}` : undefined}
            >
              {/* Bisel perimetral interior de precisión */}
              <div className="absolute inset-0.5 rounded-[10px] border border-white/[0.05] pointer-events-none" />

              {/* Contenido del Sello */}
              {isStamped ? (
                <div className="flex flex-col items-center justify-center relative z-10">
                  <div
                    className="w-5 h-5 sm:w-6 sm:h-6 rounded-full text-white flex items-center justify-center shadow-md border border-white/40 transition-transform duration-200 group-hover:scale-105"
                    style={{
                      background: `linear-gradient(135deg, ${brandColor} 0%, ${brandColor}cc 100%)`,
                    }}
                  >
                    <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5 stroke-[3]" />
                  </div>
                  <span
                    className="text-[8.5px] font-mono tabular-nums mt-0.5 font-bold tracking-tight"
                    style={{ color: brandColor }}
                  >
                    #{stampNum}
                  </span>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center relative z-10 transition-transform duration-200 group-hover:scale-105">
                  {milestone ? (
                    <div style={{ color: brandColor }} className="flex items-center justify-center opacity-90">
                      {renderMilestoneIcon(milestone.icon, 'w-3.5 h-3.5')}
                    </div>
                  ) : isGoal ? (
                    <Star
                      className="w-3.5 h-3.5"
                      style={{ color: brandColor, fill: `${brandColor}30` }}
                    />
                  ) : (
                    <span
                      style={isNext ? { color: brandColor } : undefined}
                      className={cn(!isNext && 'text-zinc-500/80')}
                    >
                      {renderVerticalStampIcon(resolvedStampIcon, 'w-3.5 h-3.5')}
                    </span>
                  )}
                  <span
                    className={cn(
                      'text-[8.5px] font-mono tabular-nums mt-0.5 font-semibold',
                      isNext || isGoal ? 'text-zinc-200' : 'text-zinc-500'
                    )}
                  >
                    #{stampNum}
                  </span>
                </div>
              )}

              {/* Micro-Insignia de Hito de Premio en la Esquina */}
              {milestone && (
                <div
                  className={cn(
                    'absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full flex items-center justify-center shadow-sm z-20 border',
                    isStamped
                      ? 'bg-emerald-500 text-white border-black/50'
                      : 'bg-zinc-900 border-white/25'
                  )}
                  style={!isStamped ? { color: brandColor } : undefined}
                  title={milestone.reward}
                >
                  {isStamped ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : <Gift className="w-2.5 h-2.5" />}
                </div>
              )}

              {/* Estrella de Meta Final si no tiene hito explícito */}
              {!milestone && isGoal && (
                <div
                  className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full flex items-center justify-center shadow-sm z-20 border border-black/60 text-white"
                  style={{ backgroundColor: brandColor }}
                >
                  <Star className="w-2.5 h-2.5 fill-white" />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Lista de Hitos Intermedios (Si Existen) */}
      {milestones && milestones.length > 0 && (
        <div className="mt-2.5 pt-2 border-t border-white/[0.08] flex items-center gap-1.5 flex-wrap">
          <span className="text-[9px] font-mono text-zinc-400 uppercase tracking-wider font-bold">
            Hitos:
          </span>
          {milestones.map((m) => {
            const reached = safeCurrent >= m.stamp_number;
            return (
              <span
                key={m.stamp_number}
                className={cn(
                  'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[8.5px] font-mono border',
                  reached
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 font-bold'
                    : 'bg-black/45 border-white/10 text-zinc-400'
                )}
              >
                <span className="tabular-nums">#{m.stamp_number}:</span>
                <span className="truncate max-w-[110px]">{m.reward}</span>
                {reached && <Check className="w-2.5 h-2.5 text-emerald-400 shrink-0" />}
              </span>
            );
          })}
        </div>
      )}

      {/* Barra Milimétrica de Progreso */}
      <div className="mt-2.5 pt-2 border-t border-white/[0.07]">
        <div className="flex items-center justify-between text-[8.5px] font-mono text-zinc-400 mb-1.5">
          <span className="tabular-nums">{completionPct}% COMPLETADO</span>
          <span className={cn('font-bold', isRewardReady ? 'text-emerald-300' : 'text-zinc-200')}>
            {isRewardReady
              ? 'PREMIO DISPONIBLE PARA CANJEAR'
              : `Faltan ${Math.max(0, safeTotal - safeCurrent)} para reclamar`}
          </span>
        </div>
        <div className="w-full h-1.5 bg-black/70 rounded-full overflow-hidden border border-white/10">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${completionPct}%`,
              background: `linear-gradient(90deg, ${brandColor}bb 0%, ${brandColor} 100%)`,
            }}
          />
        </div>
      </div>
    </div>
  );
}
