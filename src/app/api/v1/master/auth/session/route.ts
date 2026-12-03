import { NextRequest, NextResponse } from 'next/server';
import { requireMasterAuth } from '@/lib/auth/master-session';

export const runtime = 'nodejs';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
};

export async function GET(req: NextRequest) {
  const auth = await requireMasterAuth(req);
  if (auth.response) {
    return auth.response;
  }

  const billingMode = (process.env.BILLING_MODE ?? 'manual').trim().toLowerCase();
  const simulationEnabled =
    process.env.ALLOW_PAYMENT_SIMULATION === 'true' && billingMode !== 'production';

  return NextResponse.json(
    {
      authenticated: true,
      session: {
        identifier: auth.session.identifier,
        role: auth.session.role,
        expiresAt: new Date(auth.session.exp * 1000).toISOString(),
      },
      billingMode,
      simulationEnabled,
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
