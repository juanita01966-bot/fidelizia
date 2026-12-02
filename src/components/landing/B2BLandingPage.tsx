import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BellRing,
  Check,
  MapPin,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Target,
  Zap,
} from 'lucide-react';
import { BUSINESS_VERTICAL_LIST } from '@/lib/presets/business-verticals';
import { LandingHeroPass } from './LandingHeroPass';
import { LegacySerialRedirect } from './LegacySerialRedirect';
import { VerticalIcon } from './VerticalIcon';

const STEPS = [
  {
    number: '01',
    icon: QrCode,
    title: 'QR en mostrador',
    description:
      'Ponemos tu código QR listo en caja o mesa. El cliente lo escanea, deja su nombre y WhatsApp, y guarda su tarjeta en Google Wallet o en su pantalla de inicio.',
  },
  {
    number: '02',
    icon: Zap,
    title: 'Sello en 10 segundos sin app',
    description:
      'En cada compra, tu equipo escanea la tarjeta desde el escáner POS con su PIN personal. El sello aparece al instante en el celular del cliente.',
  },
  {
    number: '03',
    icon: BellRing,
    title: 'Push directo a pantalla de bloqueo',
    description:
      'Cuando llegue enero y baje el tráfico, envías recordatorios y promociones directo a la pantalla de bloqueo para traer de vuelta a quienes ya te compraron.',
  },
];

const DIFFERENTIALS = [
  {
    icon: Smartphone,
    eyebrow: 'Fricción cero en caja',
    title: 'Cero descargas',
    description:
      'Tus clientes no instalan ninguna app ni crean contraseñas. La tarjeta vive en Google Wallet y como acceso directo en la pantalla de inicio en menos de 10 segundos.',
  },
  {
    icon: ShieldCheck,
    eyebrow: 'Control total del mostrador',
    title: 'Escáner POS con PIN y antifraude GPS',
    description:
      'Cada empleado valida sellos y canjes con su PIN individual y verificación por ubicación del local. Evita autosellos, fugas y errores de caja.',
  },
  {
    icon: Target,
    eyebrow: 'CRM automático incluido',
    title: 'Push segmentado RFM',
    description:
      'Agrupamos a tus clientes por recencia y frecuencia real de visita para que escribas solo a quien importa: clientes frecuentes, nuevos o en riesgo de enfriarse.',
  },
  {
    icon: Star,
    eyebrow: 'Reputación protegida',
    title: 'Review Gate inteligente',
    description:
      'Si un cliente califica con 4 o 5★ lo llevamos directo a dejar reseña en Google Maps. Si califica 1 a 3★, recibes su queja en privado para resolverla antes de que se publique.',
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

export function B2BLandingPage() {
  const whatsappHref = getWhatsAppHref();

  return (
    <div className="min-h-screen bg-background text-foreground relative overflow-x-clip flex flex-col">
      <LegacySerialRedirect />
      {/* Subtle atmospheric glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      >
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[820px] h-[420px] bg-brand-600/15 blur-[140px] rounded-full" />
        <div className="absolute top-[42%] -right-40 w-[460px] h-[460px] bg-champagne/8 blur-[150px] rounded-full" />
      </div>

      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-surface-200/80 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center shadow-glow-purple border border-brand-400/30">
              <Sparkles className="w-4 h-4 text-champagne" />
            </div>
            <div className="leading-tight">
              <span className="text-base font-bold tracking-tight text-white block">
                Fidelizia
              </span>
              <span className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider block">
                Lealtad Digital · Armenia
              </span>
            </div>
          </Link>

          <nav
            aria-label="Secciones principales"
            className="hidden md:flex items-center gap-7 text-xs font-medium text-zinc-400"
          >
            <a href="#como-funciona" className="hover:text-white transition-colors">
              Cómo funciona
            </a>
            <a href="#verticales" className="hover:text-white transition-colors">
              9 Verticales
            </a>
            <a href="#diferenciales" className="hover:text-white transition-colors">
              Diferenciales
            </a>
            <a href="#oferta" className="hover:text-white transition-colors">
              Oferta Armenia
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/demo"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md text-xs sm:text-sm font-semibold bg-brand-500 hover:bg-brand-600 text-white border border-brand-400/30 shadow-glow-purple transition-all active:scale-[0.98]"
            >
              <span>Probar Demo</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1">
        {/* BLOCK 1: HERO */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-16 sm:pt-16 sm:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-brand-500/10 border border-brand-400/30 text-xs font-mono text-brand-200">
                <MapPin className="w-3.5 h-3.5 text-champagne shrink-0" />
                <span>Fidelizia para negocios locales en Armenia y el Quindío</span>
              </div>

              <h1 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-extrabold text-white tracking-tight leading-[1.08]">
                Convierte las visitas de diciembre en{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-champagne-light via-champagne to-brand-300">
                  clientes fijos de enero
                </span>
              </h1>

              <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-xl">
                Tarjeta digital de sellos en Google Wallet y pantalla de inicio, sin que tus
                clientes descarguen ninguna app.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <Link
                  href="/demo"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg text-sm sm:text-base font-semibold bg-brand-500 hover:bg-brand-600 text-white border border-brand-400/40 shadow-glow-purple transition-all active:scale-[0.98]"
                >
                  <Sparkles className="w-4 h-4 text-champagne" />
                  <span>Probar Demo en 30 seg</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <a
                  href={whatsappHref ?? '#oferta'}
                  target={whatsappHref ? '_blank' : undefined}
                  rel={whatsappHref ? 'noopener noreferrer' : undefined}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg text-sm sm:text-base font-semibold bg-surface-100 hover:bg-surface-50 text-champagne-light border border-champagne/35 hover:border-champagne/60 shadow-doppelrand transition-all active:scale-[0.98]"
                >
                  <span>Activar 7 días gratis</span>
                </a>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-botanical-light" />
                  Montaje llave en mano en 10 min
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-botanical-light" />
                  Sin descargas para tus clientes
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-botanical-light" />
                  Sin permanencia
                </span>
              </div>
            </div>

            <div className="lg:col-span-5">
              <LandingHeroPass />
            </div>
          </div>
        </section>

        {/* BLOCK 2: CÓMO FUNCIONA EN 3 PASOS */}
        <section
          id="como-funciona"
          className="border-t border-white/[0.06] bg-surface-200/45 py-16 sm:py-24"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="max-w-2xl mb-12">
              <span className="text-xs font-mono uppercase tracking-[0.18em] text-champagne block mb-2">
                Cómo funciona
              </span>
              <h2 className="text-2xl sm:text-4xl font-bold text-white tracking-tight">
                Tres pasos simples en tu mostrador
              </h2>
              <p className="text-sm sm:text-base text-zinc-400 mt-3 leading-relaxed">
                Diseñado para que tu equipo no pierda tiempo en horas pico y tus clientes acumulen
                sellos desde la primera compra.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.number}
                    className="relative bg-surface-200/90 border border-white/10 rounded-xl p-6 sm:p-7 shadow-doppelrand flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-6">
                        <div className="w-11 h-11 rounded-lg bg-brand-500/15 border border-brand-400/30 flex items-center justify-center text-brand-300">
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="text-xs font-mono font-bold text-zinc-500 tracking-widest">
                          PASO {step.number}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-white mb-2.5">{step.title}</h3>
                      <p className="text-sm text-zinc-400 leading-relaxed">{step.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* BLOCK 3: 9 VERTICALES LISTAS */}
        <section id="verticales" className="border-t border-white/[0.06] py-16 sm:py-24">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
              <div className="max-w-2xl">
                <span className="text-xs font-mono uppercase tracking-[0.18em] text-champagne block mb-2">
                  Listo para tu giro
                </span>
                <h2 className="text-2xl sm:text-4xl font-bold text-white tracking-tight">
                  {BUSINESS_VERTICAL_LIST.length} verticales listas para activar hoy
                </h2>
                <p className="text-sm sm:text-base text-zinc-400 mt-3 leading-relaxed">
                  Cada categoría incluye diseño de tarjeta, ícono de sello, hitos de recompensa y
                  plantillas de mensajes push adaptadas a tu negocio.
                </p>
              </div>
              <Link
                href="/demo"
                className="inline-flex items-center gap-2 text-sm font-semibold text-champagne-light hover:text-white transition-colors shrink-0"
              >
                <span>Ver todas en el Demo interactivo</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {BUSINESS_VERTICAL_LIST.map((vertical) => (
                <div
                  key={vertical.id}
                  className="group bg-surface-200/80 hover:bg-surface-100/90 border border-white/[0.08] hover:border-white/20 rounded-xl p-5 shadow-doppelrand transition-all flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-3 mb-3">
                      <div
                        className="w-10 h-10 rounded-lg flex items-center justify-center border shrink-0"
                        style={{
                          backgroundColor: `${vertical.defaultBrandColor}18`,
                          borderColor: `${vertical.defaultBrandColor}45`,
                          color: vertical.defaultBrandColor,
                        }}
                      >
                        <VerticalIcon iconId={vertical.stampIcon} className="w-5 h-5" />
                      </div>
                      <h3 className="text-base font-bold text-white leading-snug">
                        {vertical.label}
                      </h3>
                    </div>

                    <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                      {vertical.shortDesc}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                    <span className="text-[11px] font-mono text-zinc-400 truncate">
                      Premio: {vertical.defaultReward}
                    </span>
                    <Link
                      href="/demo"
                      className="text-xs font-semibold text-brand-300 group-hover:text-white inline-flex items-center gap-1 shrink-0 transition-colors"
                    >
                      <span>Probar</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* BLOCK 4: 4 DIFERENCIALES REALES */}
        <section
          id="diferenciales"
          className="border-t border-white/[0.06] bg-surface-200/45 py-16 sm:py-24"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="max-w-2xl mb-12">
              <span className="text-xs font-mono uppercase tracking-[0.18em] text-champagne block mb-2">
                Tecnología sin complicaciones
              </span>
              <h2 className="text-2xl sm:text-4xl font-bold text-white tracking-tight">
                4 diferenciales pensados para operar en serio
              </h2>
              <p className="text-sm sm:text-base text-zinc-400 mt-3 leading-relaxed">
                Herramientas reales que resuelven los problemas diarios de un negocio físico:
                adopción rápida, control del equipo, recompra y reputación online.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {DIFFERENTIALS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="bg-surface-200/90 border border-white/10 rounded-xl p-6 sm:p-7 shadow-doppelrand flex gap-4 sm:gap-5 items-start"
                  >
                    <div className="w-11 h-11 rounded-lg bg-brand-500/15 border border-brand-400/30 flex items-center justify-center text-champagne shrink-0 mt-0.5">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[11px] font-mono uppercase tracking-wider text-brand-300 block mb-1">
                        {item.eyebrow}
                      </span>
                      <h3 className="text-lg font-bold text-white mb-2">{item.title}</h3>
                      <p className="text-sm text-zinc-400 leading-relaxed">{item.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* BLOCK 5: OFERTA SIMPLE ARMENIA */}
        <section id="oferta" className="border-t border-white/[0.06] py-16 sm:py-24">
          <div className="max-w-4xl mx-auto px-4 sm:px-6">
            <div className="relative rounded-2xl bg-surface-200/95 border border-brand-400/35 shadow-glow-purple p-6 sm:p-10 lg:p-12 overflow-hidden">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 bg-champagne/10 blur-[90px] rounded-full"
              />

              <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-7 space-y-5">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-champagne/10 border border-champagne/35 text-xs font-mono text-champagne-light">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Oferta simple Armenia</span>
                  </div>

                  <div>
                    <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
                      7 días gratis llave en mano
                    </h2>
                    <p className="text-sm sm:text-base text-zinc-300 mt-2.5 leading-relaxed">
                      Te lo dejamos montado en 10 minutos con tu marca, tu premio y el QR listo en
                      mostrador. Pruébalo con tus clientes reales esta misma semana.
                    </p>
                  </div>

                  <ul className="space-y-2.5 pt-1">
                    {OFFER_INCLUDES.map((feature) => (
                      <li
                        key={feature}
                        className="flex items-start gap-2.5 text-sm text-zinc-300"
                      >
                        <Check className="w-4 h-4 text-botanical-light shrink-0 mt-0.5" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="lg:col-span-5 bg-surface-100/90 border border-white/10 rounded-xl p-6 shadow-doppelrand flex flex-col justify-between gap-6">
                  <div>
                    <span className="text-xs font-mono uppercase tracking-wider text-zinc-400 block">
                      Después de tus 7 días gratis
                    </span>
                    <div className="mt-2 flex items-baseline gap-1.5">
                      <span className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight tabular-nums">
                        $150.000
                      </span>
                      <span className="text-sm font-mono text-zinc-400">COP / mes</span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-2 leading-relaxed">
                      Sin permanencia, sin cobros ocultos y sin comisiones por cliente registrado.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <Link
                      href="/demo"
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-lg text-sm font-semibold bg-champagne hover:bg-champagne-dark text-zinc-950 shadow-glow-gold border border-champagne-light/50 transition-all active:scale-[0.98]"
                    >
                      <span>Probar Demo en 30 seg</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>

                    {whatsappHref && (
                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold bg-surface-50 hover:bg-white/10 text-white border border-white/10 transition-colors"
                      >
                        <span>Agendar montaje por WhatsApp</span>
                      </a>
                    )}

                    <p className="text-[11px] font-mono text-zinc-500 text-center">
                      Crea tu tarjeta de prueba ahora y mírala funcionar en tu celular.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-white/[0.06] bg-black/40 py-6 px-4 text-xs text-zinc-500 font-mono">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>Fidelizia · Tarjetas Digitales de Sellos · Armenia, Colombia</p>
          <div className="flex items-center gap-5">
            <Link href="/demo" className="hover:text-zinc-200 transition-colors">
              Demo en vivo
            </Link>
            <Link href="/terms" className="hover:text-zinc-200 transition-colors">
              Términos
            </Link>
            <Link href="/privacy" className="hover:text-zinc-200 transition-colors">
              Privacidad
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
