'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CreditCard,
  ShieldCheck,
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  MessageCircle,
  Loader2,
  Sparkles,
  Receipt,
  RefreshCw,
  FlaskConical,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { formatCurrency } from '@/lib/utils';
import type { BillingInvoice, Merchant, MerchantAccessState } from '@/types/domain';

interface BillingCardSummary {
  brand: string | null;
  last4: string | null;
  exp: string | null;
}

interface BillingStatusResponse {
  merchant: Merchant;
  billingAccess: MerchantAccessState;
  billingMode: string;
  simulationEnabled: boolean;
  card: BillingCardSummary | null;
  invoices: BillingInvoice[];
}

function formatCardNumberDisplay(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getInvoiceStatusBadge(status: BillingInvoice['status']) {
  switch (status) {
    case 'paid':
      return { label: 'Pagada', variant: 'success' as const };
    case 'pending':
      return { label: 'Pendiente', variant: 'warning' as const };
    case 'failed':
      return { label: 'Rechazada', variant: 'danger' as const };
    default:
      return { label: 'Anulada', variant: 'default' as const };
  }
}

export default function AdminBillingPage() {
  const [statusData, setStatusData] = useState<BillingStatusResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Payment source form
  const [cardNumber, setCardNumber] = useState('');
  const [expMonth, setExpMonth] = useState('12');
  const [expYear, setExpYear] = useState('28');
  const [holderName, setHolderName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [isSavingCard, setIsSavingCard] = useState(false);
  const [showCardForm, setShowCardForm] = useState(false);

  // Checkout state
  const [isPaying, setIsPaying] = useState(false);

  const loadBillingStatus = useCallback(async (silent = false) => {
    if (silent) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    try {
      const res = await fetch('/api/v1/billing/status', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'No se pudo cargar el estado de facturación.');
      }
      setStatusData(data as BillingStatusResponse);
      const savedEmail = data.card?.customerEmail || data.merchant?.wompi_customer_email;
      if (savedEmail) {
        setCustomerEmail((prev) => prev || savedEmail);
      }
      if (!data.card?.last4) {
        setShowCardForm(true);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error cargando facturación');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadBillingStatus(false);
  }, [loadBillingStatus]);

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = cardNumber.replace(/\D/g, '');
    if (digits.length < 13) {
      toast.error('Ingresa un número de tarjeta válido.');
      return;
    }

    setIsSavingCard(true);
    try {
      const res = await fetch('/api/v1/billing/payment-source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          cardNumber: digits,
          expMonth: expMonth.trim(),
          expYear: expYear.trim(),
          holderName: holderName.trim() || undefined,
          customerEmail: customerEmail.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || 'No se pudo vincular la tarjeta.');
      }
      toast.success('Tarjeta guardada correctamente para renovación.');
      setCardNumber('');
      setShowCardForm(false);
      await loadBillingStatus(true);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error guardando tarjeta');
    } finally {
      setIsSavingCard(false);
    }
  };

  const handlePayNow = async () => {
    setIsPaying(true);
    try {
      const res = await fetch('/api/v1/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || 'No se pudo procesar el pago.');
      }
      if (data.success === false || data.status === 'DECLINED') {
        toast.error(
          data.message ||
            'El pago fue rechazado. Verifica tu tarjeta o intenta pagar por Nequi / Bancolombia.'
        );
        await loadBillingStatus(true);
        return;
      }
      if (data.checkoutUrl && typeof data.checkoutUrl === 'string') {
        window.location.href = data.checkoutUrl;
        return;
      }
      if (data.status === 'PENDING' && data.checkout) {
        toast.info(
          `Orden de pago ${data.checkout.reference} creada. Completa el cobro o vincula una tarjeta.`
        );
        await loadBillingStatus(true);
        return;
      }
      toast.success(
        data.message || '¡Pago procesado con éxito! Tu suscripción fue renovada por 30 días.'
      );
      await loadBillingStatus(true);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error procesando pago');
    } finally {
      setIsPaying(false);
    }
  };

  const handlePayManualWhatsApp = () => {
    const merchantName = statusData?.merchant?.name || 'mi comercio';
    const merchantSlug = statusData?.merchant?.slug || '';
    const price = formatCurrency(statusData?.merchant?.plan_price_cop ?? 300000);
    const text = `Hola equipo Fidelizia 👋 Quiero pagar mi mensualidad (${price} COP) por Nequi o Bancolombia para el comercio ${merchantName} (${merchantSlug}).`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  if (isLoading) {
    return (
      <div className="py-20 flex flex-col items-center justify-center gap-3 text-xs font-mono text-zinc-400">
        <Loader2 className="w-6 h-6 animate-spin text-brand-400" />
        <span>Cargando estado de suscripción y facturas...</span>
      </div>
    );
  }

  if (!statusData) {
    return (
      <Card className="max-w-lg mx-auto mt-10 border-rose-500/30">
        <CardContent className="p-6 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto" />
          <h2 className="text-base font-bold text-white">No pudimos cargar tu facturación</h2>
          <p className="text-xs text-zinc-400">
            Verifica tu conexión o vuelve a intentarlo en unos segundos.
          </p>
          <Button variant="secondary" size="sm" onClick={() => void loadBillingStatus(false)}>
            Reintentar
          </Button>
        </CardContent>
      </Card>
    );
  }

  const { merchant, billingAccess, billingMode, simulationEnabled, card, invoices } = statusData;
  const planPriceCop = merchant.plan_price_cop ?? 300000;
  const formattedPrice = formatCurrency(planPriceCop);
  const isSimulator = billingMode === 'simulator' || simulationEnabled;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-white tracking-tight">Mi Plan y Facturación</h1>
            {isSimulator && (
              <Badge variant="gold" className="font-mono text-[10px] gap-1">
                <FlaskConical className="w-3 h-3" />
                Modo Simulador
              </Badge>
            )}
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Gestiona la suscripción mensual de <strong className="text-zinc-200">{merchant.name}</strong>, tu tarjeta de pago y tus facturas.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => void loadBillingStatus(true)}
          disabled={isRefreshing}
          className="text-xs font-mono self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          Actualizar estado
        </Button>
      </div>

      {/* Prominent Alert Banner if Grace or Suspended */}
      {billingAccess.mode === 'suspended' && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <XCircle className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-rose-200">
                Servicio suspendido por renovación pendiente
              </h2>
              <p className="text-xs text-rose-200/80 mt-1">
                El escáner POS, el registro de nuevos clientes y las notificaciones push están pausados. Renueva ahora para reactivar tu operación al instante.
              </p>
            </div>
          </div>
          <Button
            variant="champagne"
            size="sm"
            onClick={handlePayNow}
            isLoading={isPaying}
            className="shrink-0"
          >
            Reactivar {formattedPrice} COP
          </Button>
        </div>
      )}

      {billingAccess.mode === 'grace' && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-amber-200">
                Tu plan está en período de gracia
              </h2>
              <p className="text-xs text-amber-200/80 mt-1">
                Te quedan{' '}
                <strong className="font-mono tabular-nums text-white">
                  {billingAccess.daysRemaining ?? 0} día(s)
                </strong>{' '}
                antes de la suspensión automática (límite: {formatShortDate(billingAccess.graceEndsAt)}).
              </p>
            </div>
          </div>
          <Button
            variant="champagne"
            size="sm"
            onClick={handlePayNow}
            isLoading={isPaying}
            className="shrink-0"
          >
            Renovar ahora
          </Button>
        </div>
      )}

      {/* Main Grid: Plan Status + Payment Method */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Current Plan Card */}
        <Card className="border-white/10">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-champagne" />
                Plan Fidelizia Suite
              </CardTitle>
              <Badge
                variant={
                  billingAccess.mode === 'active'
                    ? 'success'
                    : billingAccess.mode === 'trialing'
                      ? 'gold'
                      : billingAccess.mode === 'grace'
                        ? 'warning'
                        : 'danger'
                }
              >
                {billingAccess.mode === 'active'
                  ? 'Activo'
                  : billingAccess.mode === 'trialing'
                    ? 'Prueba Gratis (7 días)'
                    : billingAccess.mode === 'grace'
                      ? 'En Gracia'
                      : 'Suspendido'}
              </Badge>
            </div>
            <CardDescription>
              Todo incluido: Apple & Google Wallet, Escáner POS antifraude, CRM RFM y Push ilimitados.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            <div className="p-4 rounded-xl bg-surface-100 border border-white/[0.06] flex items-end justify-between gap-3">
              <div>
                <span className="text-[11px] font-mono uppercase text-zinc-500 block">
                  Tarifa Mensual
                </span>
                <p className="text-3xl font-extrabold text-white tabular-nums mt-1">
                  {formattedPrice} <span className="text-xs font-mono text-zinc-400">COP / mes</span>
                </p>
              </div>
              <div className="text-right">
                <span className="text-[11px] font-mono text-zinc-400 flex items-center justify-end gap-1">
                  <Clock className="w-3.5 h-3.5 text-champagne" />
                  {billingAccess.mode === 'trialing'
                    ? 'Prueba gratis restante'
                    : billingAccess.mode === 'active'
                      ? 'Próxima renovación'
                      : billingAccess.mode === 'grace'
                        ? 'Gracia restante'
                        : 'Estado'}
                </span>
                <p className="text-sm font-mono font-bold text-white tabular-nums mt-0.5">
                  {billingAccess.mode === 'suspended'
                    ? 'Vencido'
                    : billingAccess.daysRemaining !== null
                      ? `${billingAccess.daysRemaining} día(s)`
                      : '—'}
                </p>
                <span className="text-[10px] font-mono text-zinc-500 block">
                  {billingAccess.mode === 'trialing'
                    ? `Vence: ${formatShortDate(billingAccess.trialEndsAt)}`
                    : billingAccess.mode === 'grace'
                      ? `Hasta: ${formatShortDate(billingAccess.graceEndsAt)}`
                      : `Hasta: ${formatShortDate(billingAccess.currentPeriodEnd)}`}
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              <Button
                variant="champagne"
                size="lg"
                onClick={handlePayNow}
                isLoading={isPaying}
                className="w-full"
              >
                <CreditCard className="w-4 h-4" />
                Pagar / Renovar {formattedPrice} COP ahora
              </Button>

              <Button
                variant="secondary"
                size="md"
                onClick={handlePayManualWhatsApp}
                className="w-full text-xs font-mono"
              >
                <MessageCircle className="w-4 h-4 text-emerald-400" />
                Pagar por Nequi / Bancolombia (WhatsApp)
              </Button>
            </div>

            <p className="text-[11px] text-zinc-500 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              Pagos procesados de forma cifrada. Renovación automática inmediata al aprobarse el cobro.
            </p>
          </CardContent>
        </Card>

        {/* Payment Method (Card) Section */}
        <Card className="border-white/10">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-brand-400" />
                Método de Pago (Tarjeta)
              </CardTitle>
              {card?.last4 && !showCardForm && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowCardForm(true)}
                  className="text-xs font-mono text-champagne"
                >
                  Cambiar tarjeta
                </Button>
              )}
            </div>
            <CardDescription>
              Vincula tu tarjeta débito o crédito para renovar en 1 clic sin interrupciones.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Current Saved Card */}
            {card?.last4 ? (
              <div className="p-4 rounded-xl bg-gradient-to-br from-surface-100 to-black/60 border border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-brand-500/15 border border-brand-500/30 flex items-center justify-center">
                    <CreditCard className="w-5 h-5 text-champagne" />
                  </div>
                  <div>
                    <p className="text-sm font-mono font-bold text-white">
                      {(card.brand || 'TARJETA').toUpperCase()} •••• {card.last4}
                    </p>
                    <p className="text-xs font-mono text-zinc-400">
                      Expira: {card.exp || '—'} · Lista para cobro
                    </p>
                  </div>
                </div>
                <Badge variant="success">Vinculada</Badge>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-surface-100 border border-dashed border-white/10 text-xs text-zinc-400">
                Aún no tienes una tarjeta registrada. Agrega una abajo para pagos rápidos con tarjeta.
              </div>
            )}

            {/* Simulator notice */}
            {isSimulator && showCardForm && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200 flex items-center justify-between gap-2">
                <div>
                  <span className="font-semibold block">Modo pruebas activo</span>
                  <span className="text-emerald-200/80 text-[11px]">
                    Acepta la tarjeta de prueba{' '}
                    <code className="font-mono text-white">4242 4242 4242 4242</code>.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCardNumber('4242 4242 4242 4242');
                    setExpMonth('12');
                    setExpYear('28');
                    setHolderName(merchant.name || 'Titular Prueba');
                  }}
                  className="px-2.5 py-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-[11px] font-mono text-white shrink-0"
                >
                  Usar 4242
                </button>
              </div>
            )}

            {/* Add / Update Card Form */}
            {showCardForm && (
              <form onSubmit={handleSaveCard} className="space-y-3 pt-1">
                <div>
                  <label
                    htmlFor="billing-card-number"
                    className="block text-[11px] font-mono uppercase text-zinc-400 mb-1"
                  >
                    Número de Tarjeta
                  </label>
                  <input
                    id="billing-card-number"
                    type="text"
                    inputMode="numeric"
                    required
                    value={cardNumber}
                    onChange={(e) => setCardNumber(formatCardNumberDisplay(e.target.value))}
                    placeholder={isSimulator ? '4242 4242 4242 4242' : '•••• •••• •••• ••••'}
                    className="w-full rounded-lg bg-surface-100 border border-white/10 px-3.5 py-2.5 text-sm font-mono text-white placeholder-zinc-600 focus:outline-none focus:border-brand-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="billing-exp-month"
                      className="block text-[11px] font-mono uppercase text-zinc-400 mb-1"
                    >
                      Mes (MM)
                    </label>
                    <input
                      id="billing-exp-month"
                      type="text"
                      inputMode="numeric"
                      maxLength={2}
                      required
                      value={expMonth}
                      onChange={(e) => setExpMonth(e.target.value.replace(/\D/g, '').slice(0, 2))}
                      placeholder="12"
                      className="w-full rounded-lg bg-surface-100 border border-white/10 px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-brand-500"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="billing-exp-year"
                      className="block text-[11px] font-mono uppercase text-zinc-400 mb-1"
                    >
                      Año (AA)
                    </label>
                    <input
                      id="billing-exp-year"
                      type="text"
                      inputMode="numeric"
                      maxLength={2}
                      required
                      value={expYear}
                      onChange={(e) => setExpYear(e.target.value.replace(/\D/g, '').slice(0, 2))}
                      placeholder="28"
                      className="w-full rounded-lg bg-surface-100 border border-white/10 px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-brand-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="billing-holder"
                      className="block text-[11px] font-mono uppercase text-zinc-400 mb-1"
                    >
                      Nombre en la Tarjeta
                    </label>
                    <input
                      id="billing-holder"
                      type="text"
                      value={holderName}
                      onChange={(e) => setHolderName(e.target.value)}
                      placeholder="Como aparece en el plástico"
                      className="w-full rounded-lg bg-surface-100 border border-white/10 px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-brand-500"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="billing-email"
                      className="block text-[11px] font-mono uppercase text-zinc-400 mb-1"
                    >
                      Correo de Recibo
                    </label>
                    <input
                      id="billing-email"
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="facturacion@tunegocio.com"
                      className="w-full rounded-lg bg-surface-100 border border-white/10 px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-brand-500"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  {card?.last4 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowCardForm(false)}
                    >
                      Cancelar
                    </Button>
                  )}
                  <Button type="submit" variant="primary" size="sm" isLoading={isSavingCard}>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Guardar Tarjeta
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Invoices History */}
      <Card className="border-white/10">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Receipt className="w-4 h-4 text-champagne" />
            Historial de Facturas
          </CardTitle>
          <CardDescription>
            Registro completo de tus renovaciones, pagos con tarjeta y pagos manuales.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {invoices.length === 0 ? (
            <div className="py-10 text-center text-xs font-mono text-zinc-500 border border-dashed border-white/10 rounded-xl">
              Aún no hay facturas generadas para este comercio.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                    <th className="py-2.5 px-3">Referencia</th>
                    <th className="py-2.5 px-3">Fecha</th>
                    <th className="py-2.5 px-3">Monto COP</th>
                    <th className="py-2.5 px-3">Método</th>
                    <th className="py-2.5 px-3">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {invoices.map((inv) => {
                    const st = getInvoiceStatusBadge(inv.status);
                    return (
                      <tr key={inv.id} className="hover:bg-white/[0.02]">
                        <td className="py-3 px-3 font-mono text-zinc-200">
                          <div className="flex items-center gap-2">
                            <span>{inv.reference}</span>
                            {inv.is_simulated && (
                              <Badge variant="gold" className="text-[10px] font-mono">
                                Simulado
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-zinc-400 tabular-nums whitespace-nowrap">
                          {formatShortDate(inv.paid_at || inv.created_at)}
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-white tabular-nums">
                          {formatCurrency(inv.amount_cop)}
                        </td>
                        <td className="py-3 px-3 font-mono text-zinc-400 uppercase">
                          {inv.payment_method || inv.provider}
                        </td>
                        <td className="py-3 px-3">
                          <Badge variant={st.variant}>{st.label}</Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
