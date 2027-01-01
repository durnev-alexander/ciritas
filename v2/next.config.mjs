/** Isolated preview. Keep legacy names and answer with complete metadata. */
export default {
  poweredByHeader: false,
  devIndicators: false,
  htmlLimitedBots: /.*/,
  skipTrailingSlashRedirect: true,
  experimental: { cpus: 2 },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          {
            key: 'Content-Security-Policy',
            value:
              "base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data:",
          },
        ],
      },
    ]
  },
}
