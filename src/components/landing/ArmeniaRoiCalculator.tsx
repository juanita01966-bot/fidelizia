'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Calculator, TrendingUp } from 'lucide-react';

const MONTHLY_PLAN_COP = 150_000;
const CONSERVATIVE_RETURN_RATE = 0.18; // 18% conservador de clientes reactivados en enero

function formatCop(value: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(value);
}

export function ArmeniaRoiCalculator() {
  const [monthlyClients, setMonthlyClients] = useState(180);
  const [avgTicketCop, setAvgTicketCop] = useState(35_000);

  const breakEvenVisits = Math.max(1, Math.ceil(MONTHLY_PLAN_COP / avgTicketCop));
  const recoveredVisits = Math.max(
    1,
    Math.round(monthlyClients * CONSERVATIVE_RETURN_RATE)
  );
  const recoveredRevenue = recoveredVisits * avgTicketCop;
  const roiMultiplier = (recoveredRevenue / MONTHLY_PLAN_COP).toFixed(1);

  return (
    <div className="rounded-2xl bg-[#0e0c0b] border border-[#fff8ee]/[0.09] p-6 sm:p-8 lg:p-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Controles táctiles (7 cols) */}
        <div className="lg:col-span-7 space-y-7">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-mono-tabular uppercase tracking-[0.16em] text-[#d4a373] mb-2">
              <Calculator className="w-3.5 h-3.5" />
              <span>Calculadora ROI Armenia</span>
            </div>
            <h3 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#faf7f2]">
              ¿Cuántas visitas pagan tu mensualidad de{' '}
              <span className="font-mono-tabular text-[#d4a373]">$150.000</span>?
            </h3>
            <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
              Ajusta el tráfico mensual de tu negocio y tu ticket promedio en COP.
              Calculamos un escenario conservador de reactivación (18%) con sellos + Push RFM.
            </p>
          </div>

          <div className="space-y-6">
            {/* Slider 1: Clientes / mes */}
            <div>
              <div className="flex items-baseline justify-between gap-4 mb-2.5">
                <label
                  htmlFor="roi-clients-slider"
                  className="text-xs sm:text-sm font-medium text-zinc-300"
                >
                  Clientes atendidos al mes
                </label>
                <span className="font-mono-tabular text-base sm:text-lg font-bold text-[#faf7f2]">
                  {monthlyClients}{' '}
                  <span className="text-xs font-normal text-zinc-500">clientes</span>
                </span>
              </div>
              <input
                id="roi-clients-slider"
                type="range"
                min={50}
                max={600}
                step={10}
                value={monthlyClients}
                onChange={(e) => setMonthlyClients(Number(e.target.value))}
                className="fidelizia-slider"
              />
              <div className="flex justify-between text-[11px] font-mono-tabular text-zinc-500 mt-1.5">
                <span>50</span>
                <span>300</span>
                <span>600</span>
              </div>
            </div>

            {/* Slider 2: Ticket promedio COP */}
            <div>
              <div className="flex items-baseline justify-between gap-4 mb-2.5">
                <label
                  htmlFor="roi-ticket-slider"
                  className="text-xs sm:text-sm font-medium text-zinc-300"
                >
                  Ticket promedio por visita (COP)
                </label>
                <span className="font-mono-tabular text-base sm:text-lg font-bold text-[#d4a373]">
                  {formatCop(avgTicketCop)}
                </span>
              </div>
              <input
                id="roi-ticket-slider"
                type="range"
                min={15_000}
                max={120_000}
                step={5_000}
                value={avgTicketCop}
                onChange={(e) => setAvgTicketCop(Number(e.target.value))}
                className="fidelizia-slider"
              />
              <div className="flex justify-between text-[11px] font-mono-tabular text-zinc-500 mt-1.5">
                <span>$15.000</span>
                <span>$65.000</span>
                <span>$120.000</span>
              </div>
            </div>
          </div>
        </div>

        {/* Resultados en vivo tabular-nums (5 cols) */}
        <div className="lg:col-span-5 rounded-2xl bg-[#161311] border border-[#d4a373]/25 p-6 space-y-5">
          <div className="border-b border-[#fff8ee]/[0.08] pb-4">
            <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-zinc-400 block">
              Punto de equilibrio mensual
            </span>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono-tabular text-3xl sm:text-4xl font-bold text-[#faf7f2]">
                {breakEvenVisits}
              </span>
              <span className="text-sm text-zinc-300">
                {breakEvenVisits === 1 ? 'visita recuperada' : 'visitas recuperadas'}
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-1">
              Con solo {breakEvenVisits}{' '}
              {breakEvenVisits === 1 ? 'cliente que regrese' : 'clientes que regresen'} en el
              mes cubres el 100% de Fidelizia ($150.000 COP).
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Visitas recuperadas en enero (18%)</span>
              <span className="font-mono-tabular font-semibold text-[#faf7f2]">
                ~{recoveredVisits} visitas
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2 pt-1">
              <span className="text-xs font-mono-tabular uppercase tracking-wider text-[#34d399] inline-flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Facturación recuperada</span>
              </span>
              <span className="font-mono-tabular text-xl sm:text-2xl font-bold text-[#34d399]">
                {formatCop(recoveredRevenue)}
              </span>
            </div>
            <p className="text-[11px] font-mono-tabular text-zinc-500">
              Retorno estimado de {roiMultiplier}x sobre la mensualidad de $150.000 COP
            </p>
          </div>

          <Link
            href="/demo"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold bg-[#d4a373] hover:bg-[#e9c49a] text-[#090807] transition-colors"
          >
            <span>Probar mi tarjeta en /demo</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
