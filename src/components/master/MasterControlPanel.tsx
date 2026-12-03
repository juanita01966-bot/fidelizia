'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  LogOut,
  RefreshCw,
  Plus,
  Building2,
  CreditCard,
  Clock,
  PauseCircle,
  PlayCircle,
  MessageCircle,
  FlaskConical,
  ScrollText,
  Search,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Copy,
  Check,
  X,
  Loader2,
  Zap,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { BUSINESS_VERTICAL_LIST } from '@/lib/presets/business-verticals';
import type {
  BusinessVerticalId,
  Merchant,
  MerchantAccessState,
  SecurityAuditLog,
} from '@/types/domain';
import { formatCurrency } from '@/lib/utils';

export interface MasterControlPanelProps {
  sessionIdentifier: string;
  billingMode: string;
  simulationEnabled: boolean;
  onLoggedOut: () => void;
}

interface MasterMerchantCard {
  brand: string;
  last4: string;
  exp: string;
}

interface MasterMerchantItem {
  merchant: Merchant;
  card: MasterMerchantCard | null;
  billingAccess: MerchantAccessState;
}

interface MasterKpis {
  total: number;
  active: number;
  trialing: number;
  grace: number;
  suspended: number;
  mrrCop: number;
}

interface CreatedMerchantCredentials {
  merchantName: string;
  merchantSlug: string;
  adminUsername: string;
  adminPassword: string;
  adminPin: string;
  cashierPin: string;
  urls: {
    join?: string;
    scanner?: string;
    dashboard?: string;
    billing?: string;
  };
}

type MasterTab = 'merchants' | 'simulator' | 'audit';
type ManualPaymentMethod = 'nequi' | 'bancolombia' | 'cash';

function normalizeMerchantItem(raw: unknown): MasterMerchantItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawCard = obj.card && typeof obj.card === 'object' ? (obj.card as MasterMerchantCard) : null;
  if (obj.merchant && typeof obj.merchant === 'object' && obj.billingAccess) {
    const m = obj.merchant as Merchant;
    const fallbackCard =
      !rawCard && m.card_last4
        ? { brand: m.card_brand || 'CARD', last4: m.card_last4, exp: m.card_exp || '' }
        : rawCard;
    return {
      merchant: m,
      card: fallbackCard,
      billingAccess: obj.billingAccess as MerchantAccessState,
    };
  }
  if (obj.id && obj.name && obj.billingAccess) {
    const m = obj as unknown as Merchant;
    const fallbackCard =
      !rawCard && m.card_last4
        ? { brand: m.card_brand || 'CARD', last4: m.card_last4, exp: m.card_exp || '' }
        : rawCard;
    return {
      merchant: m,
      card: fallbackCard,
      billingAccess: obj.billingAccess as MerchantAccessState,
    };
  }
  return null;
}

function getTrafficLightBadge(mode: MerchantAccessState['mode']) {
  switch (mode) {
    case 'active':
      return {
        label: '🟢 Activo',
        className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      };
    case 'trialing':
      return {
        label: '🟡 Trial',
        className: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      };
    case 'grace':
      return {
        label: '🟠 Gracia',
        className: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
      };
    default:
      return {
        label: '🔴 Suspendido',
        className: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
      };
  }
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

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-CO', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function MasterControlPanel({
  sessionIdentifier,
  billingMode: initialBillingMode,
  simulationEnabled: initialSimulationEnabled,
  onLoggedOut,
}: MasterControlPanelProps) {
  const [activeTab, setActiveTab] = useState<MasterTab>('merchants');
  const [merchants, setMerchants] = useState<MasterMerchantItem[]>([]);
  const [kpis, setKpis] = useState<MasterKpis>({
    total: 0,
    active: 0,
    trialing: 0,
    grace: 0,
    suspended: 0,
    mrrCop: 0,
  });
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLog[]>([]);
  const [billingMode, setBillingMode] = useState(initialBillingMode);
  const [simulationEnabled, setSimulationEnabled] = useState(initialSimulationEnabled);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [busyMerchantId, setBusyMerchantId] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | MerchantAccessState['mode']>('all');

  // Manual Payment Modal
  const [manualPaymentTarget, setManualPaymentTarget] = useState<MasterMerchantItem | null>(null);
  const [manualMethod, setManualMethod] = useState<ManualPaymentMethod>('nequi');
  const [manualAmountCop, setManualAmountCop] = useState<number>(300000);
  const [manualNotes, setManualNotes] = useState('');
  const [isSubmittingManualPayment, setIsSubmittingManualPayment] = useState(false);

  // New Merchant Modal
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newVertical, setNewVertical] = useState<BusinessVerticalId>('cafe');
  const [newAdminUsername, setNewAdminUsername] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [newCashierPin, setNewCashierPin] = useState('1234');
  const [newPlanPriceCop, setNewPlanPriceCop] = useState<number>(300000);
  const [newTrialDays, setNewTrialDays] = useState<number>(7);
  const [isCreatingMerchant, setIsCreatingMerchant] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<CreatedMerchantCredentials | null>(
    null
  );
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Simulator tab
  const [simMerchantId, setSimMerchantId] = useState<string>('');
  const [isRunningSim, setIsRunningSim] = useState(false);
  const [simFeedback, setSimFeedback] = useState<{
    action: string;
    ok: boolean;
    message: string;
    payload?: unknown;
    at: string;
  } | null>(null);

  const fetchMasterData = useCallback(
    async (silent = false) => {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      try {
        const res = await fetch('/api/v1/master/merchants', {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
        });

        if (res.status === 401) {
          toast.error('Sesión maestra expirada. Inicia sesión nuevamente.');
          onLoggedOut();
          return;
        }

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.message || 'No se pudo cargar el panel maestro');
        }

        const rawList = Array.isArray(data.merchants) ? data.merchants : [];
        const normalized = rawList
          .map(normalizeMerchantItem)
          .filter((item: MasterMerchantItem | null): item is MasterMerchantItem => Boolean(item));

        setMerchants(normalized);
        if (normalized.length > 0) {
          setSimMerchantId((prev) =>
            prev && normalized.some((m: MasterMerchantItem) => m.merchant.id === prev)
              ? prev
              : normalized[0].merchant.id
          );
        }

        if (data.kpis && typeof data.kpis === 'object') {
          setKpis({
            total: Number(data.kpis.total ?? normalized.length),
            active: Number(data.kpis.active ?? 0),
            trialing: Number(data.kpis.trialing ?? 0),
            grace: Number(data.kpis.grace ?? 0),
            suspended: Number(data.kpis.suspended ?? 0),
            mrrCop: Number(data.kpis.mrrCop ?? 0),
          });
        }

        const logs = data.auditLogs ?? data.securityAuditLogs ?? [];
        if (Array.isArray(logs)) {
          setAuditLogs(logs as SecurityAuditLog[]);
        }

        if (typeof data.billingMode === 'string') setBillingMode(data.billingMode);
        if (typeof data.simulationEnabled === 'boolean') {
          setSimulationEnabled(data.simulationEnabled);
        }
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Error sincronizando Control Maestro');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [onLoggedOut]
  );

  useEffect(() => {
    void fetchMasterData(false);
  }, [fetchMasterData]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await fetch('/api/v1/master/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // ignore network error on logout
    } finally {
      setIsLoggingOut(false);
      onLoggedOut();
    }
  };

  const runMerchantAction = async (
    merchantId: string,
    body: Record<string, unknown>,
    successLabel: string
  ) => {
    setBusyMerchantId(merchantId);
    try {
      const res = await fetch(`/api/v1/master/merchants/${encodeURIComponent(merchantId)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      if (res.status === 401) {
        onLoggedOut();
        return false;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || 'No se pudo ejecutar la acción');
      }
      toast.success(successLabel);
      await fetchMasterData(true);
      return true;
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error ejecutando acción');
      return false;
    } finally {
      setBusyMerchantId(null);
    }
  };

  const handleConfirmManualPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualPaymentTarget) return;
    setIsSubmittingManualPayment(true);
    const ok = await runMerchantAction(
      manualPaymentTarget.merchant.id,
      {
        action: 'record_manual_payment',
        paymentMethod: manualMethod,
        amountCop: Number(manualAmountCop) || 300000,
        notes: manualNotes.trim() || undefined,
      },
      `Pago manual registrado (+30 días) para ${manualPaymentTarget.merchant.name}`
    );
    setIsSubmittingManualPayment(false);
    if (ok) {
      setManualPaymentTarget(null);
      setManualNotes('');
    }
  };

  const handleCreateMerchant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newName.trim().length < 2) {
      toast.error('Ingresa el nombre del comercio (mínimo 2 caracteres).');
      return;
    }
    if (!/^\d{4}$/.test(newCashierPin.trim())) {
      toast.error('El PIN de cajero debe tener exactamente 4 dígitos.');
      return;
    }

    setIsCreatingMerchant(true);
    try {
      const res = await fetch('/api/v1/master/merchants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: newName.trim(),
          vertical: newVertical,
          adminUsername: newAdminUsername.trim() || undefined,
          adminPassword: newAdminPassword.trim() || undefined,
          cashierPin: newCashierPin.trim(),
          planPriceCop: Number(newPlanPriceCop) || 300000,
          trialDays: Number(newTrialDays) || 7,
        }),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || 'No se pudo aprovisionar el comercio');
      }

      const creds = data.credentials || data.result?.credentials || {};
      const urls = data.urls || data.result?.urls || {};
      const createdMerchant = data.merchant || data.result?.merchant || {};

      setCreatedCredentials({
        merchantName: createdMerchant.name || newName.trim(),
        merchantSlug: creds.merchantSlug || createdMerchant.slug || '',
        adminUsername: creds.adminUsername || newAdminUsername.trim(),
        adminPassword: creds.adminPassword || newAdminPassword.trim(),
        adminPin: creds.adminPin || '9999',
        cashierPin: creds.cashierPin || newCashierPin.trim(),
        urls,
      });

      toast.success(`Comercio "${createdMerchant.name || newName.trim()}" creado con éxito.`);
      await fetchMasterData(true);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error creando comercio');
    } finally {
      setIsCreatingMerchant(false);
    }
  };

  const buildWhatsappCredentialsText = (creds: CreatedMerchantCredentials): string => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://fidelizia.co';
    const dsbUrl = creds.urls.dashboard || `${origin}/dsb`;
    const joinUrl = creds.urls.join || `${origin}/join/${creds.merchantSlug}`;
    const scannerUrl = creds.urls.scanner || `${origin}/scanner/${creds.merchantSlug}`;
    const billingUrl = creds.urls.billing || `${origin}/admin/billing`;

    return [
      `🎉 ¡Bienvenido a Fidelizia, ${creds.merchantName}!`,
      ``,
      `Tu programa de lealtad ya está activo con 7 días de prueba gratis:`,
      `• Panel Admin (DSB): ${dsbUrl}`,
      `• Comercio (slug): ${creds.merchantSlug}`,
      `• Usuario Admin: ${creds.adminUsername}`,
      `• Contraseña Admin: ${creds.adminPassword}`,
      `• PIN Gerente/Admin: ${creds.adminPin}`,
      `• PIN Cajero POS: ${creds.cashierPin}`,
      ``,
      `📲 Enlace de registro clientes: ${joinUrl}`,
      `📷 Escáner POS: ${scannerUrl}`,
      `💳 Mi Plan y Facturación: ${billingUrl}`,
    ].join('\n');
  };

  const handleCopyCredentials = async () => {
    if (!createdCredentials) return;
    try {
      await navigator.clipboard.writeText(buildWhatsappCredentialsText(createdCredentials));
      setCopiedCreds(true);
      toast.success('Credenciales copiadas listas para WhatsApp');
      setTimeout(() => setCopiedCreds(false), 2500);
    } catch {
      toast.error('No se pudo copiar al portapapeles');
    }
  };

  const handleOpenWhatsAppMerchant = (item: MasterMerchantItem) => {
    const price = formatCurrency(item.merchant.plan_price_cop ?? 300000);
    const msg =
      item.billingAccess.mode === 'suspended' || item.billingAccess.mode === 'grace'
        ? `Hola equipo de ${item.merchant.name}, te escribimos desde Fidelizia. Tu suscripción (${price}/mes) requiere renovación para mantener activo tu programa de lealtad. Puedes pagar con tarjeta en /admin/billing o por Nequi/Bancolombia aquí mismo.`
        : `Hola equipo de ${item.merchant.name}, te saludamos desde el equipo Fidelizia. ¿Cómo va todo con tu programa de fidelidad?`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const handleRunSimulation = async (
    action:
      | 'simulate_approved_payment'
      | 'simulate_declined_payment'
      | 'expire_trial_now'
      | 'run_lifecycle_sweep',
    label: string
  ) => {
    if (action !== 'run_lifecycle_sweep' && !simMerchantId) {
      toast.error('Selecciona un comercio primero.');
      return;
    }

    setIsRunningSim(true);
    try {
      const res = await fetch('/api/v1/master/billing/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action,
          merchantId: simMerchantId || undefined,
        }),
      });
      if (res.status === 401) {
        onLoggedOut();
        return;
      }
      const data = await res.json().catch(() => ({}));
      const ok = res.ok;
      setSimFeedback({
        action: label,
        ok,
        message:
          data.message ||
          (ok ? `${label} ejecutado correctamente.` : data.error || 'Error en simulación'),
        payload: data,
        at: new Date().toLocaleTimeString('es-CO'),
      });
      if (ok) {
        toast.success(label);
        await fetchMasterData(true);
      } else {
        toast.error(data.message || 'Simulación rechazada por el servidor');
      }
    } catch {
      toast.error('Error de conexión al ejecutar el simulador');
    } finally {
      setIsRunningSim(false);
    }
  };

  const filteredMerchants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return merchants.filter((item) => {
      if (statusFilter !== 'all' && item.billingAccess.mode !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.merchant.name.toLowerCase().includes(q) ||
        item.merchant.slug.toLowerCase().includes(q) ||
        (item.merchant.business_vertical || '').toLowerCase().includes(q)
      );
    });
  }, [merchants, searchQuery, statusFilter]);

  return (
    <div
      className="min-h-screen text-zinc-100 flex flex-col"
      style={{ backgroundColor: '#070606' }}
    >
      {/* Top Header */}
      <header
        className="sticky top-0 z-30 border-b border-white/[0.08] backdrop-blur-md"
        style={{ backgroundColor: 'rgba(11, 10, 10, 0.92)' }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center border shrink-0"
              style={{
                backgroundColor: '#161313',
                borderColor: 'rgba(212, 163, 115, 0.35)',
              }}
            >
              <ShieldCheck className="w-5 h-5 text-[#d4a373]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                  Control Maestro <span className="text-[#d4a373]">Fidelizia</span>
                </h1>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono uppercase bg-white/5 border border-white/10 text-zinc-300">
                  modo: {billingMode}
                </span>
              </div>
              <p className="text-[11px] font-mono text-zinc-500 truncate">
                Sesión 3FA: {sessionIdentifier}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchMasterData(true)}
              disabled={isRefreshing}
              title="Actualizar datos"
              className="p-2 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-zinc-300 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                setCreatedCredentials(null);
                setNewName('');
                setNewAdminUsername('');
                setNewAdminPassword('');
                setNewCashierPin('1234');
                setNewPlanPriceCop(300000);
                setNewTrialDays(7);
                setIsCreateModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all active:scale-[0.98]"
              style={{ backgroundColor: '#d4a373', color: '#070606' }}
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Nuevo Comercio</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-mono border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Cerrar Sesión Segura</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Live KPIs */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-xl border border-white/[0.08] bg-[#0f0d0d] p-4">
            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 block">
              Total Comercios
            </span>
            <p className="text-2xl font-bold text-white mt-1 tabular-nums">{kpis.total}</p>
          </div>
          <div className="rounded-xl border border-emerald-500/20 bg-[#0f0d0d] p-4">
            <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400/80 block">
              🟢 Activos
            </span>
            <p className="text-2xl font-bold text-emerald-400 mt-1 tabular-nums">{kpis.active}</p>
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-[#0f0d0d] p-4">
            <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400/80 block">
              🟡 Trial
            </span>
            <p className="text-2xl font-bold text-amber-300 mt-1 tabular-nums">{kpis.trialing}</p>
          </div>
          <div className="rounded-xl border border-orange-500/20 bg-[#0f0d0d] p-4">
            <span className="text-[10px] font-mono uppercase tracking-wider text-orange-400/80 block">
              🟠 En Gracia
            </span>
            <p className="text-2xl font-bold text-orange-300 mt-1 tabular-nums">{kpis.grace}</p>
          </div>
          <div className="rounded-xl border border-rose-500/20 bg-[#0f0d0d] p-4">
            <span className="text-[10px] font-mono uppercase tracking-wider text-rose-400/80 block">
              🔴 Suspendidos
            </span>
            <p className="text-2xl font-bold text-rose-400 mt-1 tabular-nums">{kpis.suspended}</p>
          </div>
          <div className="rounded-xl border border-[#d4a373]/30 bg-gradient-to-br from-[#171310] to-[#0f0d0d] p-4">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#d4a373] block">
              MRR Mensual COP
            </span>
            <p className="text-xl sm:text-2xl font-bold text-white mt-1 tabular-nums truncate">
              {formatCurrency(kpis.mrrCop)}
            </p>
          </div>
        </section>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.08] pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('merchants')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
              activeTab === 'merchants'
                ? 'bg-[#d4a373]/15 text-[#d4a373] border border-[#d4a373]/40 font-semibold'
                : 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
            }`}
          >
            <Building2 className="w-4 h-4" />
            Comercios y Planes
          </button>

          {simulationEnabled && (
            <button
              type="button"
              onClick={() => setActiveTab('simulator')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'simulator'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 font-semibold'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              <FlaskConical className="w-4 h-4" />
              Simulador de Pagos
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
              activeTab === 'audit'
                ? 'bg-[#d4a373]/15 text-[#d4a373] border border-[#d4a373]/40 font-semibold'
                : 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
            }`}
          >
            <ScrollText className="w-4 h-4" />
            Auditoría de Seguridad
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 tabular-nums">
              {auditLogs.length}
            </span>
          </button>
        </div>

        {/* TAB 1: MERCHANTS & PLANS */}
        {activeTab === 'merchants' && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por nombre, slug o vertical..."
                  className="w-full rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-zinc-500 bg-[#0f0d0d] border border-white/10 focus:outline-none focus:border-[#d4a373]/60"
                />
              </div>

              <div className="flex flex-wrap gap-1.5 text-xs font-mono">
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'active', label: '🟢 Activo' },
                    { id: 'trialing', label: '🟡 Trial' },
                    { id: 'grace', label: '🟠 Gracia' },
                    { id: 'suspended', label: '🔴 Suspendido' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-2.5 py-1.5 rounded-lg border transition-colors ${
                      statusFilter === f.id
                        ? 'bg-white/10 border-white/25 text-white font-semibold'
                        : 'bg-[#0f0d0d] border-white/[0.06] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {isLoading ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#0f0d0d] p-12 flex flex-col items-center gap-3 text-xs font-mono text-zinc-400">
                <Loader2 className="w-6 h-6 animate-spin text-[#d4a373]" />
                <span>Cargando comercios y estado de facturación...</span>
              </div>
            ) : filteredMerchants.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#0f0d0d] p-12 text-center space-y-2">
                <p className="text-sm font-medium text-zinc-300">
                  No se encontraron comercios con ese filtro.
                </p>
                <p className="text-xs text-zinc-500">
                  Crea un nuevo comercio o ajusta la búsqueda.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/[0.08] bg-[#0f0d0d] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-[10px] font-mono uppercase tracking-wider text-zinc-500 bg-white/[0.02]">
                        <th className="py-3 px-4">Comercio</th>
                        <th className="py-3 px-4">Estado</th>
                        <th className="py-3 px-4">Días Restantes</th>
                        <th className="py-3 px-4">Tarjeta Vinculada</th>
                        <th className="py-3 px-4 text-right">Acciones 1-Clic</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06] text-xs">
                      {filteredMerchants.map((item) => {
                        const { merchant, billingAccess } = item;
                        const badge = getTrafficLightBadge(billingAccess.mode);
                        const isBusy = busyMerchantId === merchant.id;
                        const isSuspended = billingAccess.mode === 'suspended';
                        const endDate =
                          billingAccess.mode === 'trialing'
                            ? billingAccess.trialEndsAt
                            : billingAccess.mode === 'grace'
                              ? billingAccess.graceEndsAt
                              : billingAccess.currentPeriodEnd;

                        return (
                          <tr
                            key={merchant.id}
                            className="hover:bg-white/[0.02] transition-colors"
                          >
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-white">{merchant.name}</div>
                              <div className="text-[11px] font-mono text-zinc-500 flex items-center gap-2 mt-0.5">
                                <span>/{merchant.slug}</span>
                                <span>·</span>
                                <span className="tabular-nums text-[#d4a373]">
                                  {formatCurrency(merchant.plan_price_cop ?? 300000)}/mes
                                </span>
                              </div>
                            </td>

                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-flex items-center px-2.5 py-1 rounded-md border text-[11px] font-mono font-medium whitespace-nowrap ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            </td>

                            <td className="py-3.5 px-4">
                              <div className="font-mono font-semibold text-zinc-200 tabular-nums">
                                {billingAccess.daysRemaining !== null
                                  ? `${billingAccess.daysRemaining} día(s)`
                                  : '—'}
                              </div>
                              <div className="text-[10px] font-mono text-zinc-500">
                                Hasta {formatShortDate(endDate)}
                              </div>
                            </td>

                            <td className="py-3.5 px-4">
                              {item.card?.last4 ? (
                                <div className="inline-flex items-center gap-1.5 font-mono text-zinc-200 bg-white/[0.04] border border-white/10 px-2.5 py-1 rounded-md">
                                  <CreditCard className="w-3.5 h-3.5 text-[#d4a373]" />
                                  <span>
                                    {(item.card.brand || 'CARD').toUpperCase()} ••••{' '}
                                    {item.card.last4}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-zinc-600 font-mono">Sin tarjeta</span>
                              )}
                            </td>

                            <td className="py-3.5 px-4">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setManualPaymentTarget(item);
                                    setManualAmountCop(merchant.plan_price_cop ?? 300000);
                                    setManualMethod('nequi');
                                    setManualNotes('');
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-mono text-[11px] transition-colors disabled:opacity-50"
                                >
                                  +30d Pago Manual
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void runMerchantAction(
                                      merchant.id,
                                      { action: 'extend_trial', days: 7 },
                                      `Trial extendido +7 días para ${merchant.name}`
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 font-mono text-[11px] transition-colors disabled:opacity-50"
                                >
                                  +7d Trial
                                </button>

                                {isSuspended ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void runMerchantAction(
                                        merchant.id,
                                        { action: 'reactivate', days: 30 },
                                        `${merchant.name} reactivado (+30 días)`
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#d4a373]/15 hover:bg-[#d4a373]/25 border border-[#d4a373]/40 text-[#d4a373] font-mono text-[11px] transition-colors disabled:opacity-50"
                                  >
                                    <PlayCircle className="w-3.5 h-3.5" />
                                    Reactivar
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void runMerchantAction(
                                        merchant.id,
                                        {
                                          action: 'suspend',
                                          reason: 'Suspendido manualmente desde Control Maestro',
                                        },
                                        `${merchant.name} suspendido`
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 font-mono text-[11px] transition-colors disabled:opacity-50"
                                  >
                                    <PauseCircle className="w-3.5 h-3.5" />
                                    Suspender
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleOpenWhatsAppMerchant(item)}
                                  title="Enviar WhatsApp al comercio"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 font-mono text-[11px] transition-colors"
                                >
                                  <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                                  WhatsApp
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 2: PAYMENT SIMULATOR (Only when simulationEnabled) */}
        {activeTab === 'simulator' && simulationEnabled && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-emerald-500/25 bg-[#0f0d0d] p-6 space-y-5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <FlaskConical className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">Simulador de Pagos y Ciclo de Vida</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Prueba aprobaciones, rechazos, vencimiento de trial y el cron de suspensión sin cobrar dinero real.
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="sim-merchant-select"
                  className="block text-[11px] font-mono uppercase tracking-wider text-zinc-400 mb-1.5"
                >
                  Comercio Objetivo
                </label>
                <select
                  id="sim-merchant-select"
                  value={simMerchantId}
                  onChange={(e) => setSimMerchantId(e.target.value)}
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm text-white bg-[#161313] border border-white/10 focus:outline-none focus:border-emerald-500/60"
                >
                  {merchants.map((m) => (
                    <option key={m.merchant.id} value={m.merchant.id}>
                      {m.merchant.name} (/{m.merchant.slug}) — {m.billingAccess.mode.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={isRunningSim || !simMerchantId}
                  onClick={() =>
                    void handleRunSimulation(
                      'simulate_approved_payment',
                      'Simular Pago Aprobado $300k'
                    )
                  }
                  className="p-3.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-left transition-colors disabled:opacity-50"
                >
                  <div className="flex items-center gap-2 text-emerald-300 font-semibold text-xs">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    Simular Pago Aprobado $300k
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    Crea factura simulada pagada y activa +30 días.
                  </p>
                </button>

                <button
                  type="button"
                  disabled={isRunningSim || !simMerchantId}
                  onClick={() =>
                    void handleRunSimulation(
                      'simulate_declined_payment',
                      'Simular Pago Rechazado'
                    )
                  }
                  className="p-3.5 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-left transition-colors disabled:opacity-50"
                >
                  <div className="flex items-center gap-2 text-rose-300 font-semibold text-xs">
                    <XCircle className="w-4 h-4 shrink-0" />
                    Simular Pago Rechazado
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    Registra cobro fallido y pasa a estado past_due (+3d gracia).
                  </p>
                </button>

                <button
                  type="button"
                  disabled={isRunningSim || !simMerchantId}
                  onClick={() =>
                    void handleRunSimulation('expire_trial_now', 'Vencer Trial Ahora')
                  }
                  className="p-3.5 rounded-xl border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-left transition-colors disabled:opacity-50"
                >
                  <div className="flex items-center gap-2 text-amber-300 font-semibold text-xs">
                    <Clock className="w-4 h-4 shrink-0" />
                    Vencer Trial Ahora
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    Mueve trial_ends_at al pasado para probar el bloqueo inmediato.
                  </p>
                </button>

                <button
                  type="button"
                  disabled={isRunningSim}
                  onClick={() =>
                    void handleRunSimulation('run_lifecycle_sweep', 'Correr Cron de Suspensión')
                  }
                  className="p-3.5 rounded-xl border border-[#d4a373]/35 bg-[#d4a373]/10 hover:bg-[#d4a373]/20 text-left transition-colors disabled:opacity-50"
                >
                  <div className="flex items-center gap-2 text-[#d4a373] font-semibold text-xs">
                    <Zap className="w-4 h-4 shrink-0" />
                    Correr Cron de Suspensión
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    Ejecuta el barrido global de trials, periodos y gracias vencidas.
                  </p>
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#0f0d0d] p-6 flex flex-col justify-between">
              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-zinc-400 mb-3">
                  Feedback Inmediato del Simulador
                </h3>
                {simFeedback ? (
                  <div className="space-y-3">
                    <div
                      className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                        simFeedback.ok
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                      }`}
                    >
                      {simFeedback.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-semibold">{simFeedback.action}</p>
                        <p className="opacity-90 mt-0.5">{simFeedback.message}</p>
                        <span className="text-[10px] font-mono opacity-60 block mt-1">
                          Ejecutado a las {simFeedback.at}
                        </span>
                      </div>
                    </div>

                    <pre className="p-3.5 rounded-xl bg-black/60 border border-white/[0.06] text-[11px] font-mono text-zinc-300 overflow-x-auto max-h-64">
                      {JSON.stringify(simFeedback.payload, null, 2)}
                    </pre>
                  </div>
                ) : (
                  <div className="p-8 rounded-xl border border-dashed border-white/10 text-center text-xs text-zinc-500 font-mono">
                    Selecciona un comercio y ejecuta una acción para ver la respuesta del motor de billing.
                  </div>
                )}
              </div>
              <p className="text-[10px] font-mono text-zinc-600 mt-4">
                Protegido por doble candado: sesión 3FA + ALLOW_PAYMENT_SIMULATION=true (deshabilitado en producción).
              </p>
            </div>
          </section>
        )}

        {/* TAB 3: SECURITY AUDIT */}
        {activeTab === 'audit' && (
          <section className="rounded-2xl border border-white/[0.08] bg-[#0f0d0d] overflow-hidden">
            <div className="p-4 border-b border-white/[0.08] flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-white">Auditoría de Seguridad (security_audit_logs)</h2>
                <p className="text-xs text-zinc-500">
                  Registro inmutable de autenticaciones 3FA, bloqueos, acciones de facturación y suspensiones.
                </p>
              </div>
            </div>

            {auditLogs.length === 0 ? (
              <div className="p-10 text-center text-xs font-mono text-zinc-500">
                Aún no hay eventos de auditoría registrados.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[10px] font-mono uppercase tracking-wider text-zinc-500 bg-white/[0.02]">
                      <th className="py-3 px-4">Fecha</th>
                      <th className="py-3 px-4">Acción</th>
                      <th className="py-3 px-4">Severidad</th>
                      <th className="py-3 px-4">Actor</th>
                      <th className="py-3 px-4">Detalles</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {auditLogs.map((log) => {
                      const sevStyle =
                        log.severity === 'critical'
                          ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          : log.severity === 'warn'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25';

                      return (
                        <tr key={log.id} className="hover:bg-white/[0.02]">
                          <td className="py-3 px-4 font-mono text-zinc-400 whitespace-nowrap tabular-nums">
                            {formatDateTime(log.created_at)}
                          </td>
                          <td className="py-3 px-4 font-mono text-white">{log.action}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-mono uppercase ${sevStyle}`}
                            >
                              {log.severity}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-zinc-400">
                            {log.actor_type}
                            {log.actor_id ? ` · ${log.actor_id}` : ''}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-zinc-400 max-w-md truncate">
                            {log.details ? JSON.stringify(log.details) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>

      {/* MODAL: MANUAL PAYMENT (+30d) */}
      {manualPaymentTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121010] p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-white">Registrar Pago Manual (+30 días)</h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Comercio: <strong className="text-[#d4a373]">{manualPaymentTarget.merchant.name}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualPaymentTarget(null)}
                className="p-1 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmManualPayment} className="space-y-4">
              <div>
                <span className="block text-[11px] font-mono uppercase text-zinc-400 mb-1.5">
                  Método de Recaudo
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'nequi', label: 'Nequi' },
                      { id: 'bancolombia', label: 'Bancolombia' },
                      { id: 'cash', label: 'Efectivo' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setManualMethod(m.id)}
                      className={`py-2 px-3 rounded-xl border text-xs font-mono transition-colors ${
                        manualMethod === m.id
                          ? 'bg-[#d4a373]/20 border-[#d4a373] text-[#d4a373] font-bold'
                          : 'bg-[#181515] border-white/10 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-zinc-400 mb-1">
                  Monto Recibido (COP)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  required
                  value={manualAmountCop}
                  onChange={(e) => setManualAmountCop(Number(e.target.value))}
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm font-mono tabular-nums text-white bg-[#181515] border border-white/10 focus:outline-none focus:border-[#d4a373]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-zinc-400 mb-1">
                  Comprobante / Notas (Opcional)
                </label>
                <input
                  type="text"
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  placeholder="Ej: Transferencia Nequi #884920"
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 bg-[#181515] border border-white/10 focus:outline-none focus:border-[#d4a373]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setManualPaymentTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-mono text-zinc-400 hover:text-white bg-white/5"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingManualPayment}
                  className="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
                  style={{ backgroundColor: '#10b981', color: '#04140e' }}
                >
                  {isSubmittingManualPayment && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Confirmar Pago (+30d)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NEW MERCHANT */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#121010] p-6 space-y-5 shadow-2xl my-8">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#d4a373]/15 border border-[#d4a373]/30 flex items-center justify-center">
                  <Sparkles className="w-4 h-4 text-[#d4a373]" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    {createdCredentials ? '¡Comercio Aprovisionado!' : 'Nuevo Comercio Fidelizia'}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {createdCredentials
                      ? 'Copia y envía estas credenciales por WhatsApp al dueño.'
                      : 'Aprovisionamiento 1-paso con sede, admin, cajero y 7 días de trial.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createdCredentials ? (
              <div className="space-y-4">
                <div className="rounded-xl bg-black/60 border border-emerald-500/30 p-4 font-mono text-xs space-y-1.5 text-zinc-200">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Comercio:</span>
                    <span className="font-bold text-white">{createdCredentials.merchantName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Slug:</span>
                    <span className="text-[#d4a373]">{createdCredentials.merchantSlug}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Usuario Admin:</span>
                    <span className="text-emerald-300">{createdCredentials.adminUsername}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Contraseña Admin:</span>
                    <span className="text-emerald-300">{createdCredentials.adminPassword}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">PIN Admin / Gerente:</span>
                    <span className="text-white">{createdCredentials.adminPin}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">PIN Cajero POS:</span>
                    <span className="text-white">{createdCredentials.cashierPin}</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleCopyCredentials}
                    className="py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all"
                    style={{ backgroundColor: '#d4a373', color: '#070606' }}
                  >
                    {copiedCreds ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copiedCreds ? '¡Copiado!' : 'Copiar para WhatsApp'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const text = buildWhatsappCredentialsText(createdCredentials);
                      window.open(
                        `https://wa.me/?text=${encodeURIComponent(text)}`,
                        '_blank',
                        'noopener,noreferrer'
                      );
                    }}
                    className="py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Abrir WhatsApp
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="w-full py-2 text-xs font-mono text-zinc-400 hover:text-white"
                >
                  Cerrar y volver al listado
                </button>
              </div>
            ) : (
              <form onSubmit={handleCreateMerchant} className="space-y-3.5">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-zinc-400 mb-1">
                    Nombre Comercial *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ej: Barbería El Patron"
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 bg-[#181515] border border-white/10 focus:outline-none focus:border-[#d4a373]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-zinc-400 mb-1">
                    Vertical de Negocio
                  </label>
                  <select
                    value={newVertical}
                    onChange={(e) => setNewVertical(e.target.value as BusinessVerticalId)}
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm text-white bg-[#181515] border border-white/10 focus:outline-none focus:border-[#d4a373]"
                  >
                    {BUSINESS_VERTICAL_LIST.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-zinc-400 mb-1">
                      Usuario Admin (Opcional)
                    </label>
                    <input
                      type="text"
                      value={newAdminUsername}
                      onChange={(e) => setNewAdminUsername(e.target.value)}
                      placeholder="Auto: admin-slug"
                      className="w-full rounded-xl px-3 py-2 text-sm text-white placeholder-zinc-600 bg-[#181515] border border-white/10 focus:outline-none focus:border-[#d4a373]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-zinc-400 mb-1">
                      Clave Admin (Opcional)
                    </label>
                    <input
                      type="text"
                      value={newAdminPassword}
                      onChange={(e) => setNewAdminPassword(e.target.value)}
                      placeholder="Auto-generada segura"
                      className="w-full rounded-xl px-3 py-2 text-sm text-white placeholder-zinc-600 bg-[#181515] border border-white/10 focus:outline-none focus:border-[#d4a373]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-zinc-400 mb-1">
                      PIN Cajero (4d)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      required
                      value={newCashierPin}
                      onChange={(e) => setNewCashierPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      className="w-full rounded-xl px-3 py-2 text-sm font-mono text-white bg-[#181515] border border-white/10 focus:outline-none focus:border-[#d4a373]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-zinc-400 mb-1">
                      Plan COP/mes
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={10000}
                      required
                      value={newPlanPriceCop}
                      onChange={(e) => setNewPlanPriceCop(Number(e.target.value))}
                      className="w-full rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-white bg-[#181515] border border-white/10 focus:outline-none focus:border-[#d4a373]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-zinc-400 mb-1">
                      Días Trial
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      required
                      value={newTrialDays}
                      onChange={(e) => setNewTrialDays(Number(e.target.value))}
                      className="w-full rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-white bg-[#181515] border border-white/10 focus:outline-none focus:border-[#d4a373]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setIsCreateModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-mono text-zinc-400 hover:text-white bg-white/5"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isCreatingMerchant}
                    className="px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
                    style={{ backgroundColor: '#d4a373', color: '#070606' }}
                  >
                    {isCreatingMerchant && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Crear Comercio y Generar Credenciales
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
