'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck,
  KeyRound,
  Lock,
  HelpCircle,
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  Clock,
  AlertTriangle,
  RefreshCw,
  Loader2,
  Fingerprint,
} from 'lucide-react';

export interface MasterLogin3FAProps {
  onAuthenticated: () => void;
}

interface ChallengeState {
  challengeId: string;
  nonce: string;
  challengeToken: string;
  questionId?: string;
  questionPrompt: string;
  expiresAt: string;
  ttlSeconds: number;
}

function formatSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MasterLogin3FA({ onAuthenticated }: MasterLogin3FAProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [identifier, setIdentifier] = useState('');
  const [challenge, setChallenge] = useState<ChallengeState | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);

  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [answer, setAnswer] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showPin, setShowPin] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(0);

  // Countdown for 120s challenge TTL
  useEffect(() => {
    if (step !== 2 || !challenge) return;
    const targetMs = challenge.expiresAt
      ? Date.parse(challenge.expiresAt)
      : Date.now() + (challenge.ttlSeconds || 120) * 1000;

    const tick = () => {
      const diff = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
      setRemainingSeconds(diff);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [step, challenge]);

  // Countdown for 429 lockout
  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = setInterval(() => {
      setLockoutSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSeconds]);

  const requestChallenge = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const trimmedId = identifier.trim();
      if (!trimmedId) {
        setErrorMsg('Ingresa tu Identificador Maestro para iniciar el reto criptográfico.');
        return;
      }

      setIsLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch('/api/v1/master/auth/challenge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ identifier: trimmedId }),
        });

        const data = await res.json().catch(() => ({}));

        if (res.status === 429) {
          const retryAfter = Number(data.retryAfterSeconds) || 900;
          setLockoutSeconds(retryAfter);
          setErrorMsg(
            data.message ||
              'Acceso bloqueado temporalmente por múltiples intentos fallidos.'
          );
          return;
        }

        if (!res.ok || !data.challengeId || !data.questionPrompt) {
          setErrorMsg(
            data.message ||
              'No fue posible generar el reto de verificación. Intenta nuevamente.'
          );
          return;
        }

        const ttl = Number(data.ttlSeconds) || 120;
        setChallenge({
          challengeId: data.challengeId,
          nonce: data.nonce,
          challengeToken: data.challengeToken,
          questionId: data.questionId,
          questionPrompt: data.questionPrompt,
          expiresAt: data.expiresAt || new Date(Date.now() + ttl * 1000).toISOString(),
          ttlSeconds: ttl,
        });
        setRemainingSeconds(ttl);
        setPassword('');
        setPin('');
        setAnswer('');
        setStep(2);
      } catch {
        setErrorMsg('Error de conexión con el servidor de autenticación.');
      } finally {
        setIsLoading(false);
      }
    },
    [identifier]
  );

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challenge) return;

    if (remainingSeconds <= 0) {
      setErrorMsg('El reto de 120 segundos expiró. Genera un nuevo reto para continuar.');
      return;
    }

    if (!password || !pin.trim() || !answer.trim()) {
      setErrorMsg('Debes completar los 3 factores: Contraseña, PIN Maestro y Respuesta Secreta.');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/master/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({
          challengeId: challenge.challengeId,
          nonce: challenge.nonce,
          challengeToken: challenge.challengeToken,
          identifier: identifier.trim(),
          password,
          pin: pin.trim(),
          answer: answer.trim(),
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 429) {
        const retryAfter = Number(data.retryAfterSeconds) || 900;
        setLockoutSeconds(retryAfter);
        setErrorMsg(
          data.message ||
            'Acceso bloqueado temporalmente por múltiples intentos fallidos.'
        );
        setChallenge(null);
        setStep(1);
        return;
      }

      if (!res.ok || !data.authenticated) {
        // Challenge is single-use: clear it so user requests a fresh one
        setErrorMsg(
          data.message || 'Credenciales inválidas o reto expirado. Solicita un nuevo reto.'
        );
        setPassword('');
        setPin('');
        setAnswer('');
        setRemainingSeconds(0);
        return;
      }

      onAuthenticated();
    } catch {
      setErrorMsg('Error de red al verificar los factores de seguridad.');
    } finally {
      setIsLoading(false);
    }
  };

  const isChallengeExpired = step === 2 && remainingSeconds <= 0;
  const ttlBase = challenge?.ttlSeconds || 120;
  const progressPct = Math.min(100, Math.max(0, (remainingSeconds / ttlBase) * 100));

  return (
    <div
      className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6 relative overflow-hidden"
      style={{ backgroundColor: '#070606' }}
    >
      {/* Subtle obsidian & champagne ambient glow */}
      <div
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[680px] h-[360px] rounded-full blur-[160px] opacity-20"
        style={{ background: 'radial-gradient(circle, #d4a373 0%, transparent 70%)' }}
      />
      <div
        className="pointer-events-none absolute -bottom-32 right-1/4 w-[420px] h-[280px] rounded-full blur-[140px] opacity-10"
        style={{ background: 'radial-gradient(circle, #10b981 0%, transparent 70%)' }}
      />

      <div className="w-full max-w-md relative z-10">
        {/* Top Crest */}
        <div className="flex flex-col items-center text-center mb-6">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center border mb-4 shadow-2xl"
            style={{
              backgroundColor: '#121010',
              borderColor: 'rgba(212, 163, 115, 0.35)',
              boxShadow: '0 0 36px rgba(212, 163, 115, 0.14)',
            }}
          >
            <ShieldCheck className="w-7 h-7" style={{ color: '#d4a373' }} />
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-white/10 bg-white/[0.03] text-[10px] font-mono uppercase tracking-[0.2em] text-zinc-400 mb-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Bóveda Zero-Trust · 3FA
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Control Maestro <span style={{ color: '#d4a373' }}>Fidelizia</span>
          </h1>
          <p className="text-xs text-zinc-400 mt-1 max-w-xs">
            Acceso exclusivo de administración global. Verificación criptográfica de 3 factores.
          </p>
        </div>

        {/* Main Card */}
        <div
          className="rounded-2xl border p-6 sm:p-7 shadow-2xl"
          style={{
            backgroundColor: '#0f0d0d',
            borderColor: 'rgba(255, 255, 255, 0.08)',
          }}
        >
          {/* Step indicator */}
          <div className="flex items-center justify-between mb-6 pb-4 border-b border-white/[0.06]">
            <div className="flex items-center gap-2">
              <span
                className="w-6 h-6 rounded-full text-[11px] font-mono font-bold flex items-center justify-center"
                style={{
                  backgroundColor: step === 1 ? '#d4a373' : 'rgba(16, 185, 129, 0.18)',
                  color: step === 1 ? '#070606' : '#10b981',
                }}
              >
                1
              </span>
              <span className={`text-xs font-mono ${step === 1 ? 'text-white font-semibold' : 'text-zinc-400'}`}>
                Identidad
              </span>
            </div>
            <div className="flex-1 h-px mx-3 bg-white/10" />
            <div className="flex items-center gap-2">
              <span
                className="w-6 h-6 rounded-full text-[11px] font-mono font-bold flex items-center justify-center border"
                style={{
                  backgroundColor: step === 2 ? '#d4a373' : 'transparent',
                  borderColor: step === 2 ? '#d4a373' : 'rgba(255,255,255,0.15)',
                  color: step === 2 ? '#070606' : '#71717a',
                }}
              >
                2
              </span>
              <span className={`text-xs font-mono ${step === 2 ? 'text-white font-semibold' : 'text-zinc-500'}`}>
                Reto 3FA
              </span>
            </div>
          </div>

          {/* Lockout alert */}
          {lockoutSeconds > 0 && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-semibold text-rose-200">Bloqueo de seguridad activo (429)</p>
                <p className="text-rose-300/80 mt-0.5">
                  Reintenta en{' '}
                  <span className="font-mono font-bold tabular-nums text-white">
                    {formatSeconds(lockoutSeconds)}
                  </span>
                  .
                </p>
              </div>
            </div>
          )}

          {/* Error alert */}
          {errorMsg && lockoutSeconds === 0 && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-2.5 text-xs text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {step === 1 ? (
            <form onSubmit={requestChallenge} className="space-y-4">
              <div>
                <label
                  htmlFor="master-identifier"
                  className="block text-[11px] font-mono uppercase tracking-wider text-zinc-400 mb-1.5"
                >
                  Identificador Maestro
                </label>
                <div className="relative">
                  <Fingerprint className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="master-identifier"
                    type="text"
                    autoComplete="username"
                    required
                    disabled={isLoading || lockoutSeconds > 0}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="ej. fundador@fidelizia.co"
                    className="w-full rounded-xl pl-10 pr-4 py-3 text-sm text-white placeholder-zinc-600 border border-white/10 focus:outline-none focus:border-[#d4a373]/70 transition-colors disabled:opacity-50"
                    style={{ backgroundColor: '#161313' }}
                  />
                </div>
                <p className="text-[11px] text-zinc-500 mt-1.5">
                  El servidor emitirá un reto único de 120 segundos con una pregunta aleatoria.
                </p>
              </div>

              <button
                type="submit"
                disabled={isLoading || lockoutSeconds > 0 || !identifier.trim()}
                className="w-full py-3 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none"
                style={{
                  backgroundColor: '#d4a373',
                  color: '#070606',
                }}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Generando reto seguro...</span>
                  </>
                ) : (
                  <>
                    <span>Solicitar Reto 3FA</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerify} className="space-y-4">
              {/* Countdown & Challenge Banner */}
              <div
                className="rounded-xl p-4 border space-y-2.5"
                style={{
                  backgroundColor: '#151210',
                  borderColor: isChallengeExpired
                    ? 'rgba(244, 63, 94, 0.35)'
                    : 'rgba(212, 163, 115, 0.3)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#d4a373]">
                    <HelpCircle className="w-3.5 h-3.5" />
                    Pregunta de Seguridad Aleatoria
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded-md ${
                      isChallengeExpired
                        ? 'bg-rose-500/20 text-rose-300'
                        : remainingSeconds <= 25
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-400'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    {formatSeconds(remainingSeconds)}
                  </span>
                </div>

                <p className="text-sm font-medium text-white leading-snug">
                  {challenge?.questionPrompt}
                </p>

                <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full transition-all duration-1000"
                    style={{
                      width: `${progressPct}%`,
                      backgroundColor: isChallengeExpired
                        ? '#f43f5e'
                        : remainingSeconds <= 25
                          ? '#f59e0b'
                          : '#10b981',
                    }}
                  />
                </div>
              </div>

              {/* Factor 1: Password */}
              <div>
                <label
                  htmlFor="master-password"
                  className="block text-[11px] font-mono uppercase tracking-wider text-zinc-400 mb-1"
                >
                  Factor 1 · Contraseña Maestra
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="master-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    disabled={isLoading || isChallengeExpired}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••••••"
                    className="w-full rounded-xl pl-10 pr-10 py-2.5 text-sm text-white placeholder-zinc-600 border border-white/10 focus:outline-none focus:border-[#d4a373]/70 disabled:opacity-50"
                    style={{ backgroundColor: '#161313' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Factor 2: PIN */}
              <div>
                <label
                  htmlFor="master-pin"
                  className="block text-[11px] font-mono uppercase tracking-wider text-zinc-400 mb-1"
                >
                  Factor 2 · PIN Maestro (6–8 dígitos)
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="master-pin"
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    pattern="[0-9]{6,8}"
                    maxLength={8}
                    required
                    disabled={isLoading || isChallengeExpired}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    placeholder="••••••"
                    className="w-full rounded-xl pl-10 pr-10 py-2.5 text-sm font-mono tracking-[0.25em] text-white placeholder-zinc-600 border border-white/10 focus:outline-none focus:border-[#d4a373]/70 disabled:opacity-50"
                    style={{ backgroundColor: '#161313' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Factor 3: Secret Answer */}
              <div>
                <label
                  htmlFor="master-answer"
                  className="block text-[11px] font-mono uppercase tracking-wider text-zinc-400 mb-1"
                >
                  Factor 3 · Respuesta Secreta
                </label>
                <input
                  id="master-answer"
                  type="text"
                  autoComplete="off"
                  required
                  disabled={isLoading || isChallengeExpired}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="Tu respuesta secreta..."
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 border border-white/10 focus:outline-none focus:border-[#d4a373]/70 disabled:opacity-50"
                  style={{ backgroundColor: '#161313' }}
                />
              </div>

              {/* Actions */}
              {isChallengeExpired ? (
                <button
                  type="button"
                  onClick={() => void requestChallenge()}
                  disabled={isLoading || lockoutSeconds > 0}
                  className="w-full py-3 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all"
                  style={{
                    backgroundColor: '#d4a373',
                    color: '#070606',
                  }}
                >
                  <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>Generar Nuevo Reto (120s)</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isLoading || !password || pin.length < 6 || !answer.trim()}
                  className="w-full py-3 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none"
                  style={{
                    backgroundColor: '#10b981',
                    color: '#04140e',
                  }}
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verificando 3FA...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>Desbloquear Control Maestro</span>
                    </>
                  )}
                </button>
              )}

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setChallenge(null);
                    setErrorMsg(null);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-mono text-zinc-500 hover:text-zinc-200 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Cambiar identificador
                </button>
                <button
                  type="button"
                  onClick={() => void requestChallenge()}
                  disabled={isLoading || lockoutSeconds > 0}
                  className="inline-flex items-center gap-1 text-xs font-mono text-[#d4a373] hover:underline disabled:opacity-40"
                >
                  <RefreshCw className="w-3 h-3" />
                  Nuevo reto
                </button>
              </div>
            </form>
          )}
        </div>

        <p className="text-center text-[10px] font-mono text-zinc-600 mt-5">
          Sesión aislada HTTP-Only · SameSite=Strict · Auditoría en vivo
        </p>
      </div>
    </div>
  );
}
