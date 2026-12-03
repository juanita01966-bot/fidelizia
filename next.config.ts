import type { NextConfig } from "next";

const BASE_CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://checkout.wompi.co https://sandbox.wompi.co https://production.wompi.co",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://sandbox.wompi.co https://production.wompi.co https://checkout.wompi.co https://api.wompi.co",
  "frame-src 'self' https://checkout.wompi.co https://sandbox.wompi.co https://production.wompi.co",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://checkout.wompi.co",
];

const GLOBAL_CSP = [...BASE_CSP_DIRECTIVES, "frame-ancestors 'self'"].join("; ");
const STRICT_ADMIN_CSP = [...BASE_CSP_DIRECTIVES, "frame-ancestors 'none'"].join("; ");

const SENSITIVE_ROUTE_HEADERS = [
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "Content-Security-Policy",
    value: STRICT_ADMIN_CSP,
  },
  {
    key: "Cache-Control",
    value: "no-store, no-cache, must-revalidate, private",
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['@resvg/resvg-js'],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Content-Security-Policy",
            value: GLOBAL_CSP,
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "X-XSS-Protection",
            value: "1; mode=block",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(self), geolocation=(self), microphone=()",
          },
        ],
      },
      {
        source: "/dsb",
        headers: SENSITIVE_ROUTE_HEADERS,
      },
      {
        source: "/admin/:path*",
        headers: SENSITIVE_ROUTE_HEADERS,
      },
      {
        source: "/control-maestro",
        headers: SENSITIVE_ROUTE_HEADERS,
      },
      {
        source: "/control-maestro/:path*",
        headers: SENSITIVE_ROUTE_HEADERS,
      },
    ];
  },
};

export default nextConfig;
