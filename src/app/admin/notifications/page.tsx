'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { BellRing, Send, Sparkles, MapPin, CheckCircle2, AlertTriangle, ShieldAlert } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { soundEngine } from '@/lib/audio/sound-effects';
import { getVerticalPreset, inferMerchantVertical } from '@/lib/presets/business-verticals';
import type { Customer, Location, Merchant } from '@/types/domain';
import confetti from 'canvas-confetti';
import { toast } from 'sonner';

interface WalletDiagnosticsResponse {
  googleWallet?: {
    configured: boolean;
    hasIssuerId?: boolean;
    hasServiceAccountEmail?: boolean;
    hasPrivateKey?: boolean;
    privateKeyValidFormat?: boolean;
  };
  appleWallet?: {
    configured: boolean;
    hasPassTypeId?: boolean;
    hasTeamId?: boolean;
    hasWwdrCert?: boolean;
    hasSignerCert?: boolean;
    hasSignerKey?: boolean;
    hasWebServiceUrl?: boolean;
    isHttpsWebService?: boolean;
    registeredDevicesCount?: number;
  };
  registeredAppleDevices?: number;
  warnings?: string[];
}

export default function NotificationsPage() {
  const [merchant, setMerchant] = useState<Merchant | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [applePassesCount, setApplePassesCount] = useState<number>(0);

  const [segment, setSegment] = useState<string>('all');
  const [title, setTitle] = useState('Hoy 2x1 para miembros VIP');
  const [body, setBody] = useState('Presenta tu tarjeta en caja hoy y recibe beneficio especial.');
  const [isSending, setIsSending] = useState(false);
  const [diagnostics, setDiagnostics] = useState<WalletDiagnosticsResponse | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);

  const verticalPreset = useMemo(
    () => getVerticalPreset(inferMerchantVertical(merchant)),
    [merchant]
  );

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch('/api/v1/admin/overview', {
        cache: 'no-store',
        credentials: 'include',
        signal: controller.signal,
      }).then((res) => (res.ok ? res.json() : null)),
      fetch('/api/v1/notifications/push', {
        cache: 'no-store',
        credentials: 'include',
        signal: controller.signal,
      }).then((res) => (res.ok ? res.json() : null)),
    ])
      .then(([overview, diag]) => {
        if (overview) {
          if (overview.merchant) setMerchant(overview.merchant);
          if (overview.locations) setLocations(overview.locations);
          if (overview.customers) setCustomers(overview.customers);
          if (Array.isArray(overview.passes)) {
            setApplePassesCount(
              overview.passes.filter((p: { pass_type?: string }) => p.pass_type === 'apple').length
            );
          }
        }
        if (diag) {
          setDiagnostics(diag);
        }
      })
      .catch(() => {
        // Ignore abort
      });
    return () => controller.abort();
  }, []);

  const handleSendPush = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;

    setIsSending(true);
    setPushError(null);
    try {
      const response = await fetch('/api/v1/notifications/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          segment,
          title: title.trim(),
          body: body.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        let actionableMsg = data.message || data.error || 'Error al emitir campaña push';
        if (response.status === 404) {
          actionableMsg =
            '404 · No hay pases activos en este segmento o el cliente aún no ha guardado su tarjeta en Wallet.';
        } else if (response.status === 429) {
          actionableMsg =
            '429 · Límite de envíos alcanzado (rate limit o cuota diaria de 3 alertas/24h de Google Wallet).';
        }
        setPushError(actionableMsg);
        throw new Error(actionableMsg);
      }

      soundEngine.playRedeemCelebration();
      confetti({
        particleCount: 60,
        spread: 60,
        origin: { y: 0.6 },
      });

      toast.success('¡Notificación Push Emitida con Éxito!', {
        description: `Google Wallet: ${data.googleWalletDelivered || 0} · Apple Wallet: ${data.appleWalletDelivered || 0} (${data.recipientsCount || 0} pases).`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al emitir campaña push';
      toast.error(msg);
    } finally {
      setIsSending(false);
    }
  };

  const countBySegment = (seg: string) =>
    customers.filter((c) => c.rfm_segment === seg).length;

  const registeredAppleDevices =
    diagnostics?.appleWallet?.registeredDevicesCount ?? diagnostics?.registeredAppleDevices;

  const diagnosticWarnings = useMemo(() => {
    const warnings: string[] = [];
    if (Array.isArray(diagnostics?.warnings)) {
      warnings.push(...diagnostics.warnings);
    }

    if (diagnostics?.appleWallet) {
      if (!diagnostics.appleWallet.isHttpsWebService) {
        warnings.push(
          'Apple Wallet (HTTPS requerido): El servidor actual no usa un dominio HTTPS público (ej. localhost/HTTP). iOS bloquea el registro de dispositivos para push APNs hasta desplegar en HTTPS.'
        );
      }
      if (!diagnostics.appleWallet.configured) {
        const missingApple: string[] = [];
        if (!diagnostics.appleWallet.hasPassTypeId) missingApple.push('APPLE_PASS_TYPE_ID');
        if (!diagnostics.appleWallet.hasTeamId) missingApple.push('APPLE_TEAM_ID');
        if (!diagnostics.appleWallet.hasWwdrCert) missingApple.push('APPLE_WWDR_CERT_BASE64');
        if (!diagnostics.appleWallet.hasSignerCert) missingApple.push('APPLE_SIGNER_CERT_BASE64');
        if (!diagnostics.appleWallet.hasSignerKey) missingApple.push('APPLE_SIGNER_KEY_BASE64');
        warnings.push(
          `Certificados Apple Wallet pendientes: configura ${missingApple.join(', ') || 'los certificados .p12/WWDR'} para firmar .pkpass y enviar APNs.`
        );
      } else if (registeredAppleDevices === 0) {
        warnings.push(
          'Apple Wallet: Hay 0 dispositivos iOS registrados vía WebService. Instala primero un archivo .pkpass en un iPhone para recibir push APNs.'
        );
      }
    }

    if (diagnostics?.googleWallet && !diagnostics.googleWallet.configured) {
      const missingGoogle: string[] = [];
      if (!diagnostics.googleWallet.hasIssuerId) missingGoogle.push('GOOGLE_ISSUER_ID');
      if (!diagnostics.googleWallet.hasServiceAccountEmail) missingGoogle.push('GOOGLE_SERVICE_ACCOUNT_EMAIL');
      if (!diagnostics.googleWallet.hasPrivateKey || !diagnostics.googleWallet.privateKeyValidFormat) {
        missingGoogle.push('GOOGLE_PRIVATE_KEY (PEM válido)');
      }
      warnings.push(
        `Google Wallet incompleto: falta configurar ${missingGoogle.join(', ')}.`
      );
    }

    return [...new Set(warnings)];
  }, [diagnostics, registeredAppleDevices]);

  return (
    <div className="space-y-6 text-left">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
          <BellRing className="w-6 h-6 text-brand-400" />
          Centro de Notificaciones &amp; Geofencing Pasivo
        </h1>
        <p className="text-xs text-zinc-400 mt-1">
          Envía mensajes directos a la pantalla de bloqueo de tus clientes mediante APNs (Apple) y Google Wallet REST API.
        </p>
      </div>

      {/* Estado Real de Notificaciones Wallet */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex items-start gap-3">
            {diagnostics?.googleWallet?.configured ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="text-xs space-y-1">
              <p className="font-semibold text-white">
                Estado Real · Google Wallet:{' '}
                <span className={diagnostics?.googleWallet?.configured ? 'text-emerald-400' : 'text-amber-300'}>
                  {diagnostics?.googleWallet?.configured ? 'Configurado' : 'Credenciales Incompletas'}
                </span>
              </p>
              <p className="text-zinc-400">
                Issuer ID: {diagnostics?.googleWallet?.hasIssuerId ? 'OK' : 'Falta'} · Service Account:{' '}
                {diagnostics?.googleWallet?.hasServiceAccountEmail ? 'OK' : 'Falta'} · Llave PEM:{' '}
                {diagnostics?.googleWallet?.privateKeyValidFormat ? 'Válida' : 'Revisar'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            {diagnostics?.appleWallet?.configured ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="text-xs space-y-1">
              <p className="font-semibold text-white">
                Estado Real · Apple Wallet APNs:{' '}
                <span className={diagnostics?.appleWallet?.configured ? 'text-emerald-400' : 'text-amber-300'}>
                  {diagnostics?.appleWallet?.configured ? 'Configurado' : 'Certificados Pendientes'}
                </span>
              </p>
              <p className="text-zinc-400">
                HTTPS WebService: {diagnostics?.appleWallet?.isHttpsWebService ? 'Activo' : 'Inactivo/HTTP'} · Certificados:{' '}
                {diagnostics?.appleWallet?.hasSignerCert && diagnostics?.appleWallet?.hasWwdrCert ? 'OK' : 'Faltan'} · Dispositivos iOS registrados:{' '}
                {typeof registeredAppleDevices === 'number' ? registeredAppleDevices : `${applePassesCount} pases`}
              </p>
            </div>
          </div>
        </div>

        {diagnosticWarnings.length > 0 && (
          <div className="space-y-2 border-t border-white/10 pt-3">
            {diagnosticWarnings.map((warning, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>{warning}</span>
              </div>
            ))}
          </div>
        )}

        <div className="rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-[11px] text-zinc-400 space-y-1">
          <p className="font-semibold text-zinc-200">Guía rápida de códigos Google Wallet (404 / 429):</p>
          <p>
            <strong className="text-zinc-200">HTTP 404:</strong> El cliente generó su pase pero aún no presionó &ldquo;Guardar en Google Wallet&rdquo;. Pídele abrir su enlace de registro y guardarlo primero.
          </p>
          <p>
            <strong className="text-zinc-200">HTTP 429:</strong> Google limita a <strong>3 notificaciones push cada 24h</strong> por tarjeta; al superarlo, el sistema aplica actualización silenciosa del mensaje en el reverso del pase.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        <Card>
          <CardHeader>
            <CardTitle>Componer Mensaje Masivo</CardTitle>
            <CardDescription>
              El mensaje se proyectará de forma nativa en la tarjeta y en la pantalla de bloqueo.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSendPush} className="space-y-4">
              <div>
                <label htmlFor="push-segment" className="text-xs font-mono text-zinc-300 block mb-1">
                  Segmento Destino
                </label>
                <select
                  id="push-segment"
                  value={segment}
                  onChange={(e) => setSegment(e.target.value)}
                  className="w-full bg-surface-100 border border-white/10 rounded px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-brand-500"
                >
                  <option value="all">Todos los Miembros ({customers.length} clientes)</option>
                  <option value="champion">Champions / VIPs ({countBySegment('champion')} clientes)</option>
                  <option value="loyal">Clientes Leales ({countBySegment('loyal')} clientes)</option>
                  <option value="at_risk">Clientes En Riesgo ({countBySegment('at_risk')} clientes)</option>
                  <option value="birthday_month">Cumpleañeros del Mes</option>
                </select>
              </div>

              <div>
                <label htmlFor="push-title" className="text-xs font-mono text-zinc-300 block mb-1">
                  Título de la Notificación *
                </label>
                <input
                  id="push-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej: ¡2x1 en cócteles para miembros hoy!"
                  className="w-full bg-surface-100 border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label htmlFor="push-body" className="text-xs font-mono text-zinc-300 block mb-1">
                  Cuerpo del Mensaje *
                </label>
                <textarea
                  id="push-body"
                  required
                  rows={3}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Redacta la oferta o beneficio..."
                  className="w-full bg-surface-100 border border-white/10 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-brand-500 resize-none"
                />
              </div>

              <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-lg text-xs text-purple-200 flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-champagne shrink-0 mt-0.5" />
                <span>
                  <strong>Entrega Nativa:</strong> Google Wallet utiliza <code>addMessage (TEXT_AND_NOTIFY)</code> respetando la cuota de 3 alertas/24h, y Apple Wallet envía APNs HTTP/2 con actualización del campo <code>changeMessage</code>.
                </span>
              </div>

              <div>
                <span className="text-xs font-mono text-zinc-400 block mb-1.5">
                  Plantillas 1-Click ({verticalPreset.label})
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {verticalPreset.pushTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setTitle(tpl.title);
                        setBody(tpl.message);
                      }}
                      className="text-left rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 hover:border-brand-400/50 hover:bg-brand-500/10 transition-colors"
                    >
                      <p className="text-[11px] font-semibold text-white truncate">{tpl.title}</p>
                      <p className="text-[10px] text-zinc-400 line-clamp-1">{tpl.message}</p>
                    </button>
                  ))}
                </div>
              </div>

              {pushError && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-200 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{pushError}</span>
                </div>
              )}

              <Button type="submit" variant="primary" size="md" isLoading={isSending} className="w-full">
                <Send className="w-4 h-4 mr-2" />
                Enviar Notificación Push a la Wallet
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="flex flex-col items-center">
          <span className="text-xs font-mono text-zinc-400 uppercase tracking-wider mb-3">
            Simulador en Pantalla de Bloqueo
          </span>

          <div className="w-full max-w-xs rounded-[38px] border-4 border-zinc-700 bg-black p-4 shadow-2xl relative overflow-hidden text-left">
            <div className="w-24 h-4 bg-zinc-900 rounded-full mx-auto mb-6" />

            <div className="text-center mb-6">
              <span className="text-3xl font-light text-white font-sans">09:41</span>
              <span className="text-[10px] text-zinc-400 block mt-0.5">Vista previa Lockscreen</span>
            </div>

            <div className="bg-zinc-900/90 backdrop-blur-md rounded-2xl p-3.5 border border-white/10 shadow-lg text-xs space-y-1 animate-in fade-in duration-300">
              <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-1">
                <div className="flex items-center gap-1.5">
                  <div className="w-4 h-4 rounded bg-brand-500 text-white flex items-center justify-center text-[9px] font-bold">
                    W
                  </div>
                  <span className="font-semibold text-zinc-200">
                    WALLET · {merchant?.name || 'Fidelizia'}
                  </span>
                </div>
                <span>ahora</span>
              </div>
              <p className="font-bold text-white text-xs leading-snug">{title}</p>
              <p className="text-[11px] text-zinc-300 leading-snug">{body}</p>
            </div>

            <div className="mt-4 bg-white/5 rounded-xl p-3 border border-white/5 text-[10px] text-zinc-400 flex items-start gap-2">
              <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
              <span>
                <strong>Geocerca activa:</strong>{' '}
                {locations[0]?.address || 'Sede Principal autorizada'}
              </span>
            </div>

            <div className="w-28 h-1 bg-white/40 rounded-full mx-auto mt-8" />
          </div>
        </div>
      </div>
    </div>
  );
}
