import type { NextConfig } from 'next';

const isProd = process.env.NODE_ENV === 'production';

const cspDirectives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isProd ? '' : " 'unsafe-eval'"} https://checkout.razorpay.com`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https://api.razorpay.com https://checkout.razorpay.com https://lumberjack.razorpay.com https://*.ingest.sentry.io https://*.speech.microsoft.com wss://*.speech.microsoft.com https://tessdata.projectnaptha.com https://cdn.jsdelivr.net",
  "frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com",
  "media-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://api.razorpay.com",
  "frame-ancestors 'none'",
];

const config: NextConfig = {
  compress: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  devIndicators: false,
  images: {
    unoptimized: true,
  },
  webpack(webpackConfig, { isServer, webpack }) {
    if (!isServer) {
      webpackConfig.plugins = webpackConfig.plugins ?? [];
      webpackConfig.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^node:/, (resource: { request: string }) => {
          resource.request = resource.request.replace(/^node:/, '');
        }),
      );
      webpackConfig.resolve = webpackConfig.resolve ?? {};
      webpackConfig.resolve.fallback = {
        ...(webpackConfig.resolve.fallback ?? {}),
        fs: false,
        path: false,
        os: false,
        crypto: false,
        stream: false,
        net: false,
        tls: false,
        child_process: false,
        canvas: false,
        http: false,
        https: false,
        zlib: false,
      };
    }
    return webpackConfig;
  },
  async headers() {
    const securityHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-DNS-Prefetch-Control', value: 'off' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      {
        key: 'Permissions-Policy',
        value: 'camera=(self), geolocation=(), microphone=(self), payment=(self "https://checkout.razorpay.com")',
      },
      { key: 'Content-Security-Policy', value: cspDirectives.join('; ') },
      ...(isProd
        ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
        : []),
    ];
    const staticImageCache = [
      { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
    ];
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/images/:path*', headers: staticImageCache },
      { source: '/photography/:path*', headers: staticImageCache },
      { source: '/editorial/:path*', headers: staticImageCache },
      { source: '/pdf-workers/:path*', headers: staticImageCache },
      { source: '/warehouse.jpg', headers: staticImageCache },
    ];
  },
};

export default config;
