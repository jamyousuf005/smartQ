import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'oxknlyibxncdusxqrkpw.supabase.co',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
  async rewrites() {
    const apiBaseUrl = process.env.NODE_ENV === 'production'
      ? 'https://smart-q-drqx-seven.vercel.app'
      : (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001');

    return [
      { source: '/api/payments/:path*', destination: `${apiBaseUrl}/api/payments/:path*` },
      { source: '/payments/:path*', destination: `${apiBaseUrl}/payments/:path*` },
      { source: '/api/doctors/:doctorId/slots', destination: `${apiBaseUrl}/api/doctors/:doctorId/slots` },
      {
        source: '/api/patient/tokens',
        destination: `${apiBaseUrl}/api/patient/tokens`,
      },
      {
        source: '/api/patient/tokens/:path*',
        destination: `${apiBaseUrl}/api/patient/tokens/:path*`,
      },
      {
        source: '/api/patient/queue',
        destination: `${apiBaseUrl}/api/patient/queue`,
      },
      {
        source: '/api/patient/queue/:path*',
        destination: `${apiBaseUrl}/api/patient/queue/:path*`,
      },
      {
        source: '/api/admin/tokens',
        destination: `${apiBaseUrl}/api/admin/tokens`,
      },
      {
        source: '/api/admin/tokens/:path*',
        destination: `${apiBaseUrl}/api/admin/tokens/:path*`,
      },
      {
        source: '/api/admin/queue',
        destination: `${apiBaseUrl}/api/admin/queue`,
      },
      {
        source: '/api/admin/queue/:path*',
        destination: `${apiBaseUrl}/api/admin/queue/:path*`,
      },
      {
        source: '/api/queue',
        destination: `${apiBaseUrl}/api/queue`,
      },
      {
        source: '/api/queue/:path*',
        destination: `${apiBaseUrl}/api/queue/:path*`,
      },
      {
        source: '/socket.io',
        destination: `${apiBaseUrl}/socket.io`,
      },
      {
        source: '/socket.io/:path*',
        destination: `${apiBaseUrl}/socket.io/:path*`,
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG || "jam-yousuf",
  project: process.env.SENTRY_PROJECT || "smartq",
  silent: !process.env.CI,
  widenClientFileUpload: true,
  tunnelRoute: "/monitoring",
});
