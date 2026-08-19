import type { NextConfig } from "next";

const apiConnectSrc =
  process.env.NEXT_PUBLIC_API_URL?.startsWith("/")
    ? "'self'"
    : process.env.NEXT_PUBLIC_API_URL
      ? new URL(process.env.NEXT_PUBLIC_API_URL).origin
      : "http://localhost:4000";

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: false,
  eslint: {
    ignoreDuringBuilds: true,
  },
  compiler: {
    removeConsole: true, // optional: remove console.logs in production
  },
  
  // 🛡️ SECURITY HEADERS - Enterprise Grade
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // Prevent clickjacking
          { key: 'X-Frame-Options', value: 'DENY' },
          // Prevent MIME type sniffing
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // Enable XSS filter
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          // Control referrer information
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Permissions policy
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
          // Strict Transport Security (HSTS) - Force HTTPS
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          // Content Security Policy
          { 
            key: 'Content-Security-Policy', 
            value: `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self' ${apiConnectSrc} https://*.amazonaws.com;`
          },
        ],
      },
    ];
  },
  
  async rewrites() {
    // Browser calls NEXT_PUBLIC_API_URL directly; keep Next server routes (/api/chat, etc.) local.
    return [];
  },

  async redirects() {
    return [
      { source: "/process", destination: "/projects", permanent: false },
      { source: "/process/diagnostics", destination: "/projects", permanent: false },
      { source: "/process/compliance", destination: "/projects", permanent: false },
    ];
  },
};

export default nextConfig;

