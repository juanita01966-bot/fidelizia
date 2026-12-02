'use client';

import React, { useRef } from 'react';
import Link from 'next/link';
import {
  MotionConfig,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'framer-motion';
import {
  ArrowRight,
  BellRing,
  Check,
  MapPin,
  QrCode,
  ShieldCheck,
  Smartphone,
  Star,
  Target,
  X,
  Zap,
} from 'lucide-react';
import { BUSINESS_VERTICAL_LIST } from '@/lib/presets/business-verticals';
import { LandingHeroPass } from './LandingHeroPass';
import { LegacySerialRedirect } from './LegacySerialRedirect';
import {
  AmbientSpotlightGlow,
  EASE_EDITORIAL,
  RevealSection,
} from './MotionPrimitives';
import { VerticalsMasterDetail } from './VerticalsMasterDetail';
import { ArmeniaRoiCalculator } from './ArmeniaRoiCalculator';

const OLD_WAY_PAINS = [
  {
    title: 'Tarjetas de cartón olvidadas o rotas',
    detail: 'El cliente la deja en casa, se frustra en caja y abandona el programa antes del tercer sello.',
  },
  {
    title: 'Cero base de datos propia',
    detail: 'Diciembre llena las mesas, pero cuando llega enero no tienes cómo contactar a quienes ya te compraron.',
  },
  {
    title: 'Sin canal directo de reactivación',
    detail: 'Dependes de pagar pauta otra vez o esperar a que el cliente se acuerde de tu local por azar.',
  },
  {
    title: 'Autosellos y fugas sin control',
    detail: 'Un sello de tinta no registra qué empleado validó la visita ni si ocurrió dentro del negocio.',
  },
];

const OPERATION_STEPS = [
  {
    number: '01',
    icon: QrCode,
    title: 'QR en mostrador',
    metric: '0 descargas',
    description:
      'Tu cliente escanea el QR en caja o mesa, deja nombre y WhatsApp, y guarda su tarjeta en Google Wallet o en su pantalla de inicio.',
  },
  {
    number: '02',
    icon: Zap,
    title: 'Sello en 10s con PIN + GPS antifraude',
    metric: 'Control por turno',
    description:
      'Tu equipo escanea la tarjeta desde el escáner POS usando su PIN personal con verificación por ubicación del local.',
  },
  {
    number: '03',
    icon: BellRing,
    title: 'Push RFM directo a pantalla de bloqueo',
    metric: 'Reactivación en enero',
    description:
      'Cuando baja el tráfico, envías recordatorios y promociones segmentadas directo a la pantalla de bloqueo para traer de vuelta a tus clientes.',
  },
];

const OFFER_INCLUDES = [
  'Montaje llave en mano en 10 minutos con tu logo, colores y premio',
  'Tarjeta digital de sellos lista para Google Wallet y pantalla de inicio',
  'Escáner POS con PIN por empleado y control antifraude por GPS',
  'Campañas Push segmentadas por comportamiento RFM',
  'Review Gate (4–5★ a Google Maps, 1–3★ queja privada al dueño)',
  'Soporte directo en Armenia · Sin contratos ni permanencia',
];

function getWhatsAppHref(): string | null {
  const raw = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER?.replace(/\D/g, '');
  if (!raw || raw.length < 10) return null;
  const text = encodeURIComponent(
    'Hola, quiero activar los 7 días gratis de Fidelizia llave en mano para mi negocio en Armenia.'
  );
  return `https://wa.me/${raw}?text=${text}`;
}

function LandingContent() {
  const prefersReduced = useReducedMotion();
  const heroRef = useRef<HTMLElement | null>(null);
  const whatsappHref = getWhatsAppHref();

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });

  const heroOpacity = useTransform(scrollYProgress, [0, 0.85], [1, 0.32]);
  const heroScale = useTransform(scrollYProgress, [0, 0.85], [1, 0.965]);
  const heroY = useTransform(scrollYProgress, [0, 0.85], [0, 44]);

  return (
    <div className="min-h-screen bg-[#070606] text-[#faf7f2] relative overflow-x-clip flex flex-col">
      <LegacySerialRedirect />
      <AmbientSpotlightGlow />
      <div className="grain-overlay" aria-hidden="true" />

      {/* Fondo atmosférico cálido fijo (cero morado) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      >
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[780px] h-[380px] bg-[#d4a373]/[0.07] blur-[150px] rounded-full" />
        <div className="absolute top-[38%] -right-40 w-[440px] h-[440px] bg-[#10b981]/[0.04] blur-[160px] rounded-full" />
      </div>

      {/* 1. HEADER LIMPIO FLOTANTE */}
      <header className="sticky top-0 z-40 border-b border-[#fff8ee]/[0.08] bg-[#070606]/82 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 group">
            <span className="text-lg sm:text-xl font-bold tracking-[-0.04em] text-[#faf7f2]">
              Fidelizia
              <span className="text-[#d4a373]">.</span>
            </span>
            <span className="hidden sm:inline-block h-3.5 w-px bg-[#fff8ee]/15" />
            <span className="hidden sm:inline-block text-[11px] font-mono-tabular text-zinc-500 uppercase tracking-[0.14em]">
              Armenia
            </span>
          </Link>

          <nav
            aria-label="Secciones principales"
            className="hidden md:flex items-center gap-8 text-xs font-medium text-zinc-400"
          >
            <a
              href="#como-opera"
              className="hover:text-[#faf7f2] transition-colors"
            >
              Cómo opera
            </a>
            <a
              href="#verticales"
              className="hover:text-[#faf7f2] transition-colors"
            >
              Verticales
            </a>
            <a
              href="#oferta"
              className="hover:text-[#faf7f2] transition-colors"
            >
              Oferta Armenia
            </a>
          </nav>

          <Link
            href="/demo"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-[#d4a373] hover:bg-[#e9c49a] text-[#090807] transition-colors active:scale-[0.98]"
          >
            <span>Probar Demo</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex-1">
        {/* 2. HERO CURTAIN-LIFT (SPLIT 7/5) */}
        <section
          ref={heroRef}
          className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-20 sm:pt-16 sm:pb-28"
        >
          <motion.div
            style={
              prefersReduced
                ? undefined
                : { opacity: heroOpacity, scale: heroScale, y: heroY }
            }
            className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center will-change-transform"
          >
            {/* Izquierda (7 cols) */}
            <div className="lg:col-span-7 space-y-6">
              {/* Línea sobria con punto esmeralda (sin píldora/badge) */}
              <motion.p
                initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: EASE_EDITORIAL }}
                className="flex items-center gap-2.5 text-xs font-mono-tabular text-zinc-400 tracking-wide"
              >
                <span className="w-2 h-2 rounded-full bg-[#10b981] shrink-0" />
                <span>Armenia · Quindío — Montaje llave en mano en 10 min</span>
              </motion.p>

              <motion.h1
                initial={prefersReduced ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.06, ease: EASE_EDITORIAL }}
                className="text-4xl sm:text-6xl lg:text-[4.25rem] font-bold text-[#faf7f2] tracking-[-0.03em] leading-[1.03]"
              >
                Convierte las visitas de diciembre en{' '}
                <em className="font-serif-editorial italic font-normal text-[#d4a373]">
                  clientes fijos de enero
                </em>
              </motion.h1>

              <motion.p
                initial={prefersReduced ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.12, ease: EASE_EDITORIAL }}
                className="text-base sm:text-lg text-zinc-400 leading-relaxed max-w-xl"
              >
                Tarjeta digital de sellos en Google Wallet y pantalla de inicio,
                sin que tus clientes descarguen ninguna app ni creen contraseñas.
              </motion.p>

              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.18, ease: EASE_EDITORIAL }}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1"
              >
                <Link
                  href="/demo"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm sm:text-base font-semibold bg-[#d4a373] hover:bg-[#e9c49a] text-[#090807] transition-colors active:scale-[0.98]"
                >
                  <span>Probar Demo en 30 seg</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <a
                  href={whatsappHref ?? '#oferta'}
                  target={whatsappHref ? '_blank' : undefined}
                  rel={whatsappHref ? 'noopener noreferrer' : undefined}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm sm:text-base font-medium bg-transparent hover:bg-[#161311] text-[#faf7f2] border border-[#fff8ee]/[0.14] hover:border-[#d4a373]/45 transition-colors active:scale-[0.98]"
                >
                  <span>Activar 7 días gratis</span>
                </a>
              </motion.div>

              <motion.div
                initial={prefersReduced ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.55, delay: 0.24, ease: EASE_EDITORIAL }}
                className="pt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono-tabular text-zinc-500 border-t border-[#fff8ee]/[0.07]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10b981]" />
                  Google Wallet y pantalla de inicio
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10b981]" />
                  POS con PIN + GPS antifraude
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10b981]" />
                  Sin permanencia
                </span>
              </motion.div>
            </div>

            {/* Derecha (5 cols): Tarjeta interactiva con Tilt 3D + Sello en vivo */}
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.14, ease: EASE_EDITORIAL }}
              className="lg:col-span-5"
            >
              <LandingHeroPass />
            </motion.div>
          </motion.div>
        </section>

        {/* 3. SÁBANA PRINCIPAL (CURTAIN LIFT SHEET) */}
        <div className="relative z-20 -mt-6 rounded-t-[32px] bg-[#0a0908] border-t border-[#fff8ee]/10 shadow-[0_-24px_80px_rgba(0,0,0,0.92)]">
          {/* 4. COMPARATIVA RADICAL + CÓMO OPERA (2 COLS ASIMÉTRICAS 5/7) */}
          <section
            id="como-opera"
            className="max-w-6xl mx-auto px-4 sm:px-6 pt-20 pb-20 sm:pt-28 sm:pb-28"
          >
            <RevealSection className="max-w-2xl mb-12 sm:mb-14">
              <span className="text-xs font-mono-tabular uppercase tracking-[0.18em] text-[#d4a373] block mb-2.5">
                Comparativa y operación diaria
              </span>
              <h2 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] leading-[1.08] text-[#faf7f2]">
                Del cartón que se pierde a un{' '}
                <em className="font-serif-editorial italic font-normal text-[#d4a373]">
                  sistema que opera en 10 segundos
                </em>
              </h2>
            </RevealSection>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
              {/* Lado A: Cartón & enero vacío (5 cols) */}
              <RevealSection className="lg:col-span-5 flex">
                <div className="w-full rounded-2xl bg-[#0e0c0b]/80 border border-[#fff8ee]/[0.07] p-6 sm:p-8 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-3 pb-5 border-b border-[#fff8ee]/[0.07]">
                      <span className="text-xs font-mono-tabular uppercase tracking-[0.16em] text-zinc-500">
                        Sin sistema · Cartón & enero vacío
                      </span>
                      <span className="text-[11px] font-mono-tabular text-zinc-500">
                        Fuga silenciosa
                      </span>
                    </div>

                    <ul className="mt-6 space-y-5">
                      {OLD_WAY_PAINS.map((pain) => (
                        <li key={pain.title} className="flex items-start gap-3">
                          <span className="w-6 h-6 rounded-md bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-zinc-500 shrink-0 mt-0.5">
                            <X className="w-3.5 h-3.5" />
                          </span>
                          <div>
                            <h3 className="text-sm font-semibold text-zinc-300">
                              {pain.title}
                            </h3>
                            <p className="text-xs sm:text-sm text-zinc-500 mt-1 leading-relaxed">
                              {pain.detail}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <p className="mt-8 pt-5 border-t border-[#fff8ee]/[0.07] text-xs font-mono-tabular text-zinc-500">
                    Resultado: cada enero vuelves a empezar desde cero.
                  </p>
                </div>
              </RevealSection>

              {/* Lado B: Operación Fidelizia en 3 pasos integrados (7 cols) */}
              <RevealSection delay={0.06} className="lg:col-span-7 flex">
                <div className="w-full rounded-2xl bg-[#161311] border border-[#d4a373]/28 p-6 sm:p-8 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-3 pb-5 border-b border-[#fff8ee]/[0.09]">
                      <span className="text-xs font-mono-tabular uppercase tracking-[0.16em] text-[#d4a373]">
                        Operación Fidelizia · 3 pasos en mostrador
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-tabular text-[#34d399]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#10b981]" />
                        En vivo en 10 min
                      </span>
                    </div>

                    <div className="divide-y divide-[#fff8ee]/[0.08]">
                      {OPERATION_STEPS.map((step) => {
                        const Icon = step.icon;
                        return (
                          <div
                            key={step.number}
                            className="py-6 first:pt-6 last:pb-0 flex items-start gap-4 sm:gap-5"
                          >
                            <div className="flex flex-col items-center gap-2 shrink-0">
                              <div className="w-11 h-11 rounded-xl bg-[#0e0c0b] border border-[#d4a373]/30 flex items-center justify-center text-[#d4a373]">
                                <Icon className="w-5 h-5" />
                              </div>
                              <span className="text-[11px] font-mono-tabular font-semibold text-zinc-500">
                                {step.number}
                              </span>
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="text-base sm:text-lg font-bold tracking-[-0.02em] text-[#faf7f2]">
                                  {step.title}
                                </h3>
                                <span className="text-[11px] font-mono-tabular text-[#34d399]">
                                  {step.metric}
                                </span>
                              </div>
                              <p className="text-sm text-zinc-300 mt-1.5 leading-relaxed">
                                {step.description}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </RevealSection>
            </div>
          </section>

          {/* 5. SHOWCASE INTERACTIVO DE 9 VERTICALES (MASTER-DETAIL 5/7) */}
          <section
            id="verticales"
            className="border-t border-[#fff8ee]/[0.07] py-20 sm:py-28"
          >
            <div className="max-w-6xl mx-auto px-4 sm:px-6">
              <RevealSection className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
                <div className="max-w-2xl">
                  <span className="text-xs font-mono-tabular uppercase tracking-[0.18em] text-[#d4a373] block mb-2.5">
                    Configurado para tu giro
                  </span>
                  <h2 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] leading-[1.08] text-[#faf7f2]">
                    {BUSINESS_VERTICAL_LIST.length} verticales listas para{' '}
                    <em className="font-serif-editorial italic font-normal text-[#d4a373]">
                      activar hoy mismo
                    </em>
                  </h2>
                  <p className="text-sm sm:text-base text-zinc-400 mt-3 leading-relaxed">
                    Selecciona tu categoría para ver el premio principal, los hitos de
                    sellos y la notificación Push exacta que llega a la pantalla de
                    bloqueo de tus clientes.
                  </p>
                </div>

                <Link
                  href="/demo"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[#d4a373] hover:text-[#e9c49a] transition-colors shrink-0"
                >
                  <span>Abrir creador interactivo</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </RevealSection>

              <RevealSection delay={0.05}>
                <VerticalsMasterDetail />
              </RevealSection>
            </div>
          </section>

          {/* 6. RESPIRO MONOLÍTICO EDITORIAL */}
          <section className="border-t border-[#fff8ee]/[0.07] bg-[#070606] py-24 sm:py-32">
            <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center">
              <RevealSection>
                <p className="text-xs font-mono-tabular uppercase tracking-[0.22em] text-zinc-500 mb-6">
                  Retención local · Eje Cafetero
                </p>
                <blockquote className="text-3xl sm:text-5xl lg:text-[3.4rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#faf7f2]">
                  En Armenia no gana el local que más pauta paga en diciembre, sino el
                  que{' '}
                  <em className="font-serif-editorial italic font-normal text-[#d4a373]">
                    mantiene su mesa llena en enero
                  </em>
                  .
                </blockquote>
                <div className="mt-8 w-16 h-px bg-[#d4a373]/40 mx-auto" />
              </RevealSection>
            </div>
          </section>

          {/* 7. BENTO ASIMÉTRICO DE 4 DIFERENCIALES (7+5 / 5+7) + CALCULADORA ROI */}
          <section
            id="diferenciales"
            className="border-t border-[#fff8ee]/[0.07] py-20 sm:py-28"
          >
            <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-12 sm:space-y-14">
              <RevealSection className="max-w-2xl">
                <span className="text-xs font-mono-tabular uppercase tracking-[0.18em] text-[#d4a373] block mb-2.5">
                  Ingeniería pensada para mostrador
                </span>
                <h2 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] leading-[1.08] text-[#faf7f2]">
                  Cuatro diferenciales para operar en serio
                </h2>
                <p className="text-sm sm:text-base text-zinc-400 mt-3 leading-relaxed">
                  Sin relleno ni promesas infladas: control real sobre caja, adopción
                  inmediata, segmentación automática y reputación protegida.
                </p>
              </RevealSection>

              {/* Bento 12 columnas: 7 + 5 / 5 + 7 */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* 7 cols: POS con PIN + GPS antifraude */}
                <RevealSection className="lg:col-span-7 flex">
                  <div className="w-full rounded-2xl bg-[#0e0c0b] border border-[#fff8ee]/[0.09] hover:border-[#d4a373]/30 transition-colors p-6 sm:p-8 flex flex-col justify-between gap-6">
                    <div className="flex items-start justify-between gap-4">
                      <div className="w-11 h-11 rounded-xl bg-[#161311] border border-[#d4a373]/30 flex items-center justify-center text-[#d4a373]">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-tabular text-[#34d399]">
                        <MapPin className="w-3.5 h-3.5" />
                        GPS verificado en local
                      </span>
                    </div>

                    <div>
                      <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#d4a373] block mb-1.5">
                        Control total del mostrador
                      </span>
                      <h3 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#faf7f2]">
                        Escáner POS con PIN por empleado y antifraude GPS
                      </h3>
                      <p className="text-sm text-zinc-400 mt-2.5 leading-relaxed max-w-xl">
                        Cada colaborador valida sellos y canjes con su PIN individual y
                        verificación por coordenadas del local. Cero autosellos, cero
                        fugas en caja y trazabilidad completa por turno.
                      </p>
                    </div>
                  </div>
                </RevealSection>

                {/* 5 cols: Review Gate */}
                <RevealSection delay={0.05} className="lg:col-span-5 flex">
                  <div className="w-full rounded-2xl bg-[#0e0c0b] border border-[#fff8ee]/[0.09] hover:border-[#d4a373]/30 transition-colors p-6 sm:p-8 flex flex-col justify-between gap-6">
                    <div className="flex items-start justify-between gap-4">
                      <div className="w-11 h-11 rounded-xl bg-[#161311] border border-[#d4a373]/30 flex items-center justify-center text-[#d4a373]">
                        <Star className="w-5 h-5" />
                      </div>
                      <span className="text-[11px] font-mono-tabular text-zinc-400">
                        4–5★ Maps · 1–3★ privado
                      </span>
                    </div>

                    <div>
                      <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#d4a373] block mb-1.5">
                        Reputación protegida
                      </span>
                      <h3 className="text-xl font-bold tracking-[-0.02em] text-[#faf7f2]">
                        Review Gate inteligente
                      </h3>
                      <p className="text-sm text-zinc-400 mt-2.5 leading-relaxed">
                        Si un cliente califica 4 o 5★ lo llevamos directo a Google Maps.
                        Si marca 1 a 3★, su queja llega en privado al dueño para
                        resolverla antes de hacerse pública.
                      </p>
                    </div>
                  </div>
                </RevealSection>

                {/* 5 cols: Cero descargas */}
                <RevealSection delay={0.06} className="lg:col-span-5 flex">
                  <div className="w-full rounded-2xl bg-[#0e0c0b] border border-[#fff8ee]/[0.09] hover:border-[#d4a373]/30 transition-colors p-6 sm:p-8 flex flex-col justify-between gap-6">
                    <div className="flex items-start justify-between gap-4">
                      <div className="w-11 h-11 rounded-xl bg-[#161311] border border-[#d4a373]/30 flex items-center justify-center text-[#d4a373]">
                        <Smartphone className="w-5 h-5" />
                      </div>
                      <span className="text-[11px] font-mono-tabular text-[#34d399]">
                        &lt; 10 segundos
                      </span>
                    </div>

                    <div>
                      <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#d4a373] block mb-1.5">
                        Fricción cero en caja
                      </span>
                      <h3 className="text-xl font-bold tracking-[-0.02em] text-[#faf7f2]">
                        Cero descargas para tus clientes
                      </h3>
                      <p className="text-sm text-zinc-400 mt-2.5 leading-relaxed">
                        Nadie instala aplicaciones pesadas ni recuerda claves. La tarjeta
                        se guarda en Google Wallet y en la pantalla de inicio al instante.
                      </p>
                    </div>
                  </div>
                </RevealSection>

                {/* 7 cols: Push segmentado RFM */}
                <RevealSection delay={0.11} className="lg:col-span-7 flex">
                  <div className="w-full rounded-2xl bg-[#0e0c0b] border border-[#fff8ee]/[0.09] hover:border-[#d4a373]/30 transition-colors p-6 sm:p-8 flex flex-col justify-between gap-6">
                    <div className="flex items-start justify-between gap-4">
                      <div className="w-11 h-11 rounded-xl bg-[#161311] border border-[#d4a373]/30 flex items-center justify-center text-[#d4a373]">
                        <Target className="w-5 h-5" />
                      </div>
                      <span className="text-[11px] font-mono-tabular text-zinc-400">
                        CRM RFM automático
                      </span>
                    </div>

                    <div>
                      <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#d4a373] block mb-1.5">
                        Mensajes precisos, cero spam
                      </span>
                      <h3 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#faf7f2]">
                        Push segmentado RFM directo a pantalla de bloqueo
                      </h3>
                      <p className="text-sm text-zinc-400 mt-2.5 leading-relaxed max-w-xl">
                        Clasificamos automáticamente a tus clientes por recencia y
                        frecuencia de visita para enviar promociones solo a quien
                        importa: clientes fieles, nuevos o en riesgo de enfriarse.
                      </p>
                    </div>
                  </div>
                </RevealSection>
              </div>

              {/* Calculadora ROI Armenia */}
              <RevealSection delay={0.06}>
                <ArmeniaRoiCalculator />
              </RevealSection>
            </div>
          </section>

          {/* 8. OFERTA SIMPLE ARMENIA (MONOLITO DE CIERRE 7/5) */}
          <section
            id="oferta"
            className="border-t border-[#fff8ee]/[0.07] py-20 sm:py-28"
          >
            <div className="max-w-5xl mx-auto px-4 sm:px-6">
              <RevealSection>
                <div className="relative rounded-3xl bg-[#0e0c0b] border border-[#d4a373]/35 p-6 sm:p-10 lg:p-12 overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-28 -right-28 w-80 h-80 bg-[#d4a373]/[0.09] blur-[100px] rounded-full"
                  />

                  <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
                    {/* Izquierda (7 cols) */}
                    <div className="lg:col-span-7 space-y-6">
                      <p className="flex items-center gap-2 text-xs font-mono-tabular uppercase tracking-[0.18em] text-[#d4a373]">
                        <span className="w-2 h-2 rounded-full bg-[#10b981]" />
                        <span>Oferta simple Armenia</span>
                      </p>

                      <div>
                        <h2 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-[-0.03em] leading-[1.06] text-[#faf7f2]">
                          7 días gratis{' '}
                          <em className="font-serif-editorial italic font-normal text-[#d4a373]">
                            llave en mano
                          </em>
                        </h2>
                        <p className="text-sm sm:text-base text-zinc-300 mt-3 leading-relaxed">
                          Te lo dejamos montado en 10 minutos con tu marca, tu premio y el
                          QR listo en mostrador. Pruébalo con tus clientes reales esta
                          misma semana.
                        </p>
                      </div>

                      <ul className="space-y-3 pt-1">
                        {OFFER_INCLUDES.map((feature) => (
                          <li
                            key={feature}
                            className="flex items-start gap-2.5 text-sm text-zinc-300"
                          >
                            <Check className="w-4 h-4 text-[#10b981] shrink-0 mt-0.5" />
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Derecha (5 cols) */}
                    <div className="lg:col-span-5 rounded-2xl bg-[#161311] border border-[#fff8ee]/[0.09] p-6 sm:p-7 flex flex-col justify-between gap-6">
                      <div>
                        <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-zinc-400 block">
                          Después de tus 7 días gratis
                        </span>
                        <div className="mt-2.5 flex items-baseline gap-2">
                          <span className="font-mono-tabular text-3xl sm:text-4xl font-bold text-[#faf7f2] tracking-tight">
                            $150.000
                          </span>
                          <span className="text-xs font-mono-tabular text-zinc-400">
                            COP / mes
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400 mt-2.5 leading-relaxed">
                          Sin permanencia, sin cobros ocultos y sin comisiones por cliente
                          registrado.
                        </p>
                      </div>

                      <div className="space-y-3">
                        <Link
                          href="/demo"
                          className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl text-sm font-semibold bg-[#d4a373] hover:bg-[#e9c49a] text-[#090807] transition-colors active:scale-[0.98]"
                        >
                          <span>Probar Demo en 30 seg</span>
                          <ArrowRight className="w-4 h-4" />
                        </Link>

                        {whatsappHref && (
                          <a
                            href={whatsappHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs sm:text-sm font-medium bg-transparent hover:bg-[#0e0c0b] text-[#faf7f2] border border-[#fff8ee]/[0.14] hover:border-[#d4a373]/45 transition-colors"
                          >
                            <span>Agendar montaje por WhatsApp</span>
                          </a>
                        )}

                        <p className="text-[11px] font-mono-tabular text-zinc-500 text-center">
                          Crea tu tarjeta de prueba ahora y mírala en tu celular.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </RevealSection>
            </div>
          </section>

          {/* FOOTER */}
          <footer className="border-t border-[#fff8ee]/[0.07] bg-[#070606] py-7 px-4 text-xs text-zinc-500 font-mono-tabular">
            <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
              <p>Fidelizia · Tarjetas Digitales de Sellos · Armenia, Colombia</p>
              <div className="flex items-center gap-6">
                <Link href="/demo" className="hover:text-[#faf7f2] transition-colors">
                  Demo en vivo
                </Link>
                <Link href="/terms" className="hover:text-[#faf7f2] transition-colors">
                  Términos
                </Link>
                <Link href="/privacy" className="hover:text-[#faf7f2] transition-colors">
                  Privacidad
                </Link>
              </div>
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}

export function B2BLandingPage() {
  return (
    <MotionConfig reducedMotion="user">
      <LandingContent />
    </MotionConfig>
  );
}
