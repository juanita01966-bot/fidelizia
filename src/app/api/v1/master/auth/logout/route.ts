import { NextRequest, NextResponse } from 'next/server';
import { extractClientIp } from '@/lib/api/rate-limit';
import { hashTelemetryIdentifier } from '@/lib/auth/master-crypto';
import {
  clearMasterSessionCookie,
  getMasterSession,
} from '@/lib/auth/master-session';
import { writeSecurityAuditLog } from '@/lib/security/lockout';

export const runtime = 'nodejs';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
};

export async function POST(req: NextRequest) {
  const session = await getMasterSession(req);
  const ipHash = hashTelemetryIdentifier(extractClientIp(req));
  const uaHash = hashTelemetryIdentifier(req.headers.get('user-agent') ?? 'unknown');

  if (session) {
    await writeSecurityAuditLog({
      actorType: 'master',
      actorId: session.identifier,
      action: 'master_logout',
      severity: 'info',
      ipHash,
      uaHash,
      details: { jti: session.jti },
    });
  }

  const response = NextResponse.json(
    { success: true, authenticated: false },
    { status: 200, headers: NO_STORE_HEADERS }
  );
  clearMasterSessionCookie(response, req);
  return response;
}
