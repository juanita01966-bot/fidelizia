'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Mantiene compatibilidad con enlaces antiguos de respaldo (`/?serial=...`)
 * sin convertir la landing `/` en dinámica en servidor.
 */
export function LegacySerialRedirect() {
  const router = useRouter();

  useEffect(() => {
    const serial = new URLSearchParams(window.location.search).get('serial')?.trim();
    if (!serial) return;

    const controller = new AbortController();

    fetch(`/api/v1/passes/status?serial=${encodeURIComponent(serial)}`, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const targetSlug =
          typeof data?.merchantSlug === 'string' && data.merchantSlug.trim()
            ? data.merchantSlug.trim().toLowerCase()
            : 'cafe-canelo';
        router.replace(
          `/join/${encodeURIComponent(targetSlug)}?serial=${encodeURIComponent(serial)}`
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          router.replace(`/join/cafe-canelo?serial=${encodeURIComponent(serial)}`);
        }
      });

    return () => controller.abort();
  }, [router]);

  return null;
}
