import type { NextConfig } from 'next';

// React's development build needs eval; the built site never allows it.
const devScript = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: 'standalone',
  serverExternalPackages: ['pg', 'pg-cloudflare'],
  webpack(config, { isServer }) {
    if (isServer) {
      config.resolve ??= {};
      config.resolve.conditionNames = Array.from(
        new Set(['workerd', ...(config.resolve.conditionNames ?? ['...'])]),
      );
      config.externals = [
        'cloudflare:sockets',
        ...(Array.isArray(config.externals) ? config.externals : []),
      ];
    }
    return config;
  },
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/:lang(fa|en)', destination: '/' },
        { source: '/:lang(fa|en)/:path*', destination: '/:path*' },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: `default-src 'self'; script-src 'self' 'unsafe-inline'${devScript}; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self' https://github.com`,
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
