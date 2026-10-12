import type { NextConfig } from "next";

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
    return [
      {
        source: '/api/patient/queue/:path*',
        destination: 'http://localhost:8001/api/patient/queue/:path*',
      },
      {
        source: '/api/patient/tokens/:path*',
        destination: 'http://localhost:8001/api/patient/tokens/:path*',
      },
      {
        source: '/api/admin/tokens/:path*',
        destination: 'http://localhost:8001/api/admin/tokens/:path*',
      },
      {
        source: '/api/admin/queue/:path*',
        destination: 'http://localhost:8001/api/admin/queue/:path*',
      },
      {
        source: '/api/queue/:path*',
        destination: 'http://localhost:8001/api/queue/:path*',
      },
    ];
  },
};

export default nextConfig;
