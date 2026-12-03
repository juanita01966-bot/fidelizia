'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertTriangle, CreditCard, Loader2, ShieldAlert } from 'lucide-react';
import { AdminNavbar } from '@/components/navigation/AdminNavbar';
import { AdminLogin } from '@/components/dashboard/AdminLogin';
import { Button } from '@/components/ui/Button';
import { getSessionManager } from '@/lib/store/auth-session';
import type { MerchantAccessState } from '@/types/domain';

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const sessionManager = getSessionManager();
  const [session, setSession] = useState(sessionManager.getSession());
  const [isChecking, setIsChecking] = useState(true);
  const [billingAccess, setBillingAccess] = useState<MerchantAccessState | null>(null);

  useEffect(() => {
    let mounted = true;
    const unsub = sessionManager.subscribe(() => {
      if (mounted) {
        setSession(sessionManager.getSession());
      }
    });

    sessionManager.refreshSession().finally(() => {
      if (mounted) {
        setSession(sessionManager.getSession());
        setIsChecking(false);
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, [sessionManager]);

  useEffect(() => {
    if (!session.isAuthenticated) {
      setBillingAccess(null);
      return;
    }

    const controller = new AbortController();
    fetch('/api/v1/admin/overview', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.billingAccess) {
          setBillingAccess(data.billingAccess as MerchantAccessState);
        }
      })
      .catch(() => {
        // Ignore abort or transient fetch errors
      });

    return () => controller.abort();
  }, [session.isAuthenticated, pathname]);

  if (isChecking) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-zinc-400 text-xs font-mono">
          <Loader2 className="w-6 h-6 animate-spin text-brand-400" />
          <span>Verificando sesión segura...</span>
        </div>
      </div>
    );
  }

  if (!session.isAuthenticated) {
    return (
      <AdminLogin
        onLoginSuccess={() => {
          setSession(sessionManager.getSession());
        }}
      />
    );
  }

  const isBillingRoute = pathname === '/admin/billing' || pathname?.startsWith('/admin/billing/');
  const isSuspendedBlocked = Boolean(billingAccess && !billingAccess.allowed && !isBillingRoute);
  const isGraceWarning = Boolean(
    billingAccess && billingAccess.allowed && billingAccess.mode === 'grace' && !isBillingRoute
  );

  return (
    <div className="min-h-screen bg-background flex flex-col justify-between overflow-x-hidden">
      <AdminNavbar />

      {isGraceWarning && billingAccess && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Tu plan está en período de gracia ({billingAccess.daysRemaining ?? 0} día(s) restantes). Renueva para evitar la suspensión del POS y Wallet.
              </span>
            </div>
            <Link
              href="/admin/billing"
              className="font-mono font-semibold text-champagne hover:underline shrink-0"
            >
              Ir a Mi Plan →
            </Link>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        {isSuspendedBlocked ? (
          <div className="max-w-lg mx-auto my-12 rounded-2xl border border-rose-500/35 bg-surface-200 p-8 text-center space-y-5 shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-7 h-7 text-rose-400" />
            </div>
            <div className="space-y-2">
              <h1 className="text-xl font-bold text-white">Suscripción Suspendida</h1>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Tu período de prueba o mensualidad ha vencido. Para reactivar el escáner POS, el registro de clientes y el panel administrativo, renueva tu plan ahora.
              </p>
            </div>
            <Link href="/admin/billing" className="inline-block w-full">
              <Button variant="champagne" size="lg" className="w-full">
                <CreditCard className="w-4 h-4" />
                Ir a Mi Plan y Renovar Ahora
              </Button>
            </Link>
          </div>
        ) : (
          children
        )}
      </main>

      <footer className="border-t border-white/[0.06] bg-black/40 py-4 text-center text-xs text-zinc-500 font-mono">
        Fidelizia CRM Suite · Sesión Cifrada HTTP-Only · Multi-Tenant
      </footer>
    </div>
  );
}
