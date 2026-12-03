import { NextRequest, NextResponse } from 'next/server';
import {
  MASTER_SESSION_COOKIE_NAME,
  verifyMasterTokenEdge,
  type MasterSession,
} from '@/lib/auth/master-session';
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
  type ServerSession,
} from '@/lib/auth/token';

const NO_STORE_HEADER = 'no-store, no-cache, must-revalidate, private';

const MASTER_PUBLIC_AUTH_PATHS = new Set<string>([
  '/api/v1/master/auth/challenge',
  '/api/v1/master/auth/verify',
  '/api/v1/master/auth/logout',
]);

function isManagerOrAdmin(role: ServerSession['role']): boolean {
  return role === 'admin' || role === 'manager';
}

/**
 * Unconditionally strips any client-supplied `x-fidelizia-*` headers
 * to prevent identity/role spoofing via curl or DevTools.
 */
function stripInternalHeaders(req: NextRequest): Headers {
  const sanitized = new Headers(req.headers);
  const toDelete: string[] = [];
  sanitized.forEach((_value, key) => {
    if (key.toLowerCase().startsWith('x-fidelizia-')) {
      toDelete.push(key);
    }
  });
  for (const key of toDelete) {
    sanitized.delete(key);
  }
  return sanitized;
}

function applyAdminResponseHeaders(res: NextResponse, denyFraming = true): NextResponse {
  res.headers.set('Cache-Control', NO_STORE_HEADER);
  res.headers.set('Pragma', 'no-cache');
  if (denyFraming) {
    res.headers.set('X-Frame-Options', 'DENY');
  }
  return res;
}

function forwardWithMerchantIdentity(
  sanitizedHeaders: Headers,
  session: ServerSession,
  denyFraming = true
): NextResponse {
  sanitizedHeaders.set('x-fidelizia-user-id', session.userId);
  sanitizedHeaders.set('x-fidelizia-merchant-id', session.merchantId);
  sanitizedHeaders.set('x-fidelizia-merchant-slug', session.merchantSlug);
  sanitizedHeaders.set('x-fidelizia-role', session.role);

  const res = NextResponse.next({
    request: {
      headers: sanitizedHeaders,
    },
  });
  return applyAdminResponseHeaders(res, denyFraming);
}

function forwardWithMasterIdentity(
  sanitizedHeaders: Headers,
  masterSession: MasterSession
): NextResponse {
  sanitizedHeaders.set('x-fidelizia-master-id', masterSession.identifier);
  sanitizedHeaders.set('x-fidelizia-master-role', masterSession.role);
  sanitizedHeaders.set('x-fidelizia-master-jti', masterSession.jti);

  const res = NextResponse.next({
    request: {
      headers: sanitizedHeaders,
    },
  });
  return applyAdminResponseHeaders(res, true);
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const normalizedPathname = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

  // 1. Always strip incoming x-fidelizia-* headers across ALL routes
  const sanitizedHeaders = stripInternalHeaders(req);

  // 2. Decoy /Scanner hardening: always respond 404 to /superadmin
  if (
    normalizedPathname === '/superadmin' ||
    normalizedPathname.startsWith('/superadmin/')
  ) {
    return applyAdminResponseHeaders(
      new NextResponse('Not Found', { status: 404 }),
      true
    );
  }

  // 3. Control Maestro UI: /control-maestro and /control-maestro/*
  if (
    normalizedPathname === '/control-maestro' ||
    normalizedPathname.startsWith('/control-maestro/')
  ) {
    const rawMasterToken = req.cookies.get(MASTER_SESSION_COOKIE_NAME)?.value;
    const masterSession = await verifyMasterTokenEdge(rawMasterToken);

    if (masterSession) {
      return forwardWithMasterIdentity(sanitizedHeaders, masterSession);
    }

    // Exact /control-maestro renders the 3FA login gate when unauthenticated;
    // any nested subpath redirects back to /control-maestro.
    if (normalizedPathname !== '/control-maestro') {
      const masterLoginUrl = new URL('/control-maestro', req.url);
      return applyAdminResponseHeaders(NextResponse.redirect(masterLoginUrl), true);
    }

    const res = NextResponse.next({
      request: { headers: sanitizedHeaders },
    });
    return applyAdminResponseHeaders(res, true);
  }

  // 4. Control Maestro API: /api/v1/master/*
  if (
    normalizedPathname === '/api/v1/master' ||
    normalizedPathname.startsWith('/api/v1/master/')
  ) {
    if (MASTER_PUBLIC_AUTH_PATHS.has(normalizedPathname)) {
      const res = NextResponse.next({
        request: { headers: sanitizedHeaders },
      });
      return applyAdminResponseHeaders(res, true);
    }

    const rawMasterToken = req.cookies.get(MASTER_SESSION_COOKIE_NAME)?.value;
    const masterSession = await verifyMasterTokenEdge(rawMasterToken);

    if (!masterSession) {
      return applyAdminResponseHeaders(
        NextResponse.json(
          {
            error: 'MASTER_UNAUTHORIZED',
            authenticated: false,
            message: 'Autenticación de Control Maestro requerida',
          },
          { status: 401 }
        ),
        true
      );
    }

    return forwardWithMasterIdentity(sanitizedHeaders, masterSession);
  }

  // 5. Merchant DSB portal (/dsb): serves login when unauthenticated, protected identity when authenticated
  if (normalizedPathname === '/dsb' || normalizedPathname.startsWith('/dsb/')) {
    const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    const session = await verifySessionToken(rawToken);

    if (session) {
      return forwardWithMerchantIdentity(sanitizedHeaders, session, true);
    }

    if (normalizedPathname !== '/dsb') {
      const loginUrl = new URL('/dsb', req.url);
      loginUrl.searchParams.set('next', `${pathname}${search}`);
      return applyAdminResponseHeaders(NextResponse.redirect(loginUrl), true);
    }

    const res = NextResponse.next({
      request: { headers: sanitizedHeaders },
    });
    return applyAdminResponseHeaders(res, true);
  }

  // 6. Merchant Admin UI: /admin/*
  if (normalizedPathname === '/admin' || normalizedPathname.startsWith('/admin/')) {
    const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    const session = await verifySessionToken(rawToken);

    if (!session) {
      const loginUrl = new URL('/dsb', req.url);
      loginUrl.searchParams.set('next', `${pathname}${search}`);
      return applyAdminResponseHeaders(NextResponse.redirect(loginUrl), true);
    }

    if (
      session.role === 'cashier' &&
      (normalizedPathname.startsWith('/admin/settings') ||
        normalizedPathname.startsWith('/admin/fraud-audit') ||
        normalizedPathname.startsWith('/admin/billing'))
    ) {
      const fallbackUrl = new URL('/admin/dashboard', req.url);
      fallbackUrl.searchParams.set('error', 'forbidden');
      return applyAdminResponseHeaders(NextResponse.redirect(fallbackUrl), true);
    }

    return forwardWithMerchantIdentity(sanitizedHeaders, session, true);
  }

  // 7. Public read exception: join/[merchantSlug] loads sanitized public branding config
  if (normalizedPathname === '/api/v1/merchant/settings' && req.method === 'GET') {
    return NextResponse.next({
      request: { headers: sanitizedHeaders },
    });
  }

  // 8. Protected Merchant APIs: /api/v1/admin/*, /api/v1/billing/*, /api/v1/customers, /api/v1/notifications/*, mutating /api/v1/merchant/settings
  const isProtectedMerchantApi =
    normalizedPathname.startsWith('/api/v1/admin/') ||
    normalizedPathname === '/api/v1/admin' ||
    normalizedPathname.startsWith('/api/v1/billing/') ||
    normalizedPathname === '/api/v1/billing' ||
    normalizedPathname === '/api/v1/customers' ||
    normalizedPathname.startsWith('/api/v1/notifications/') ||
    normalizedPathname === '/api/v1/merchant/settings';

  if (isProtectedMerchantApi) {
    const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    const session = await verifySessionToken(rawToken);

    if (!session) {
      return applyAdminResponseHeaders(
        NextResponse.json(
          { error: 'UNAUTHORIZED', message: 'Autenticación requerida' },
          { status: 401 }
        ),
        true
      );
    }

    if (!isManagerOrAdmin(session.role)) {
      return applyAdminResponseHeaders(
        NextResponse.json(
          { error: 'FORBIDDEN', message: 'Se requiere rol de administrador o gerente' },
          { status: 403 }
        ),
        true
      );
    }

    return forwardWithMerchantIdentity(sanitizedHeaders, session, true);
  }

  // 9. All other public/app routes: pass through with stripped x-fidelizia-* headers
  return NextResponse.next({
    request: { headers: sanitizedHeaders },
  });
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff|woff2|ttf)$).*)',
  ],
};
