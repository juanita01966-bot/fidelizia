'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { MasterLogin3FA } from '@/components/master/MasterLogin3FA';
import { MasterControlPanel } from '@/components/master/MasterControlPanel';

interface MasterSessionInfo {
  identifier: string;
  role: string;
  expiresAt?: string;
}

export default function ControlMaestroPage() {
  const [isChecking, setIsChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [session, setSession] = useState<MasterSessionInfo | null>(null);
  const [billingMode, setBillingMode] = useState<string>('manual');
  const [simulationEnabled, setSimulationEnabled] = useState<boolean>(false);

  const checkSession = useCallback(async () => {
    setIsChecking(true);
    try {
      const res = await fetch('/api/v1/master/auth/session', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) {
        setAuthenticated(false);
        setSession(null);
        return;
      }
      const data = await res.json();
      if (data?.authenticated) {
        setAuthenticated(true);
        setSession(data.session || null);
        setBillingMode(data.billingMode || 'manual');
        setSimulationEnabled(Boolean(data.simulationEnabled));
      } else {
        setAuthenticated(false);
        setSession(null);
      }
    } catch {
      setAuthenticated(false);
      setSession(null);
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  if (isChecking) {
    return (
      <div
        className="min-h-screen w-full flex flex-col items-center justify-center gap-3 p-6"
        style={{ backgroundColor: '#070606' }}
      >
        <div className="w-12 h-12 rounded-2xl border border-[#d4a373]/30 bg-[#121010] flex items-center justify-center">
          <ShieldCheck className="w-6 h-6 text-[#d4a373]" />
        </div>
        <div className="flex items-center gap-2 text-xs font-mono text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-[#d4a373]" />
          <span>Verificando bóveda de Control Maestro...</span>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return <MasterLogin3FA onAuthenticated={() => void checkSession()} />;
  }

  return (
    <MasterControlPanel
      sessionIdentifier={session?.identifier || 'master'}
      billingMode={billingMode}
      simulationEnabled={simulationEnabled}
      onLoggedOut={() => {
        setAuthenticated(false);
        setSession(null);
      }}
    />
  );
}
