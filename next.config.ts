import type { NextConfig } from 'next';
import type { RemotePattern } from 'next/dist/shared/lib/image-config';
import fs from 'fs';
import path from 'path';

// Resolve the WordPress hostname from env or the saved site-config so the
// image optimizer can be scoped to it (instead of proxying *any* host).
function getWordPressHost(): string | null {
  let url = process.env.WORDPRESS_URL || process.env.NEXT_PUBLIC_WORDPRESS_URL;

  if (!url) {
    try {
      const cfgPath = path.join(process.cwd(), 'site-config.json');
      if (fs.existsSync(cfgPath)) {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
        url = cfg.wordpressUrl;
      }
    } catch {
      // ignore – fall through to permissive mode below
    }
  }

  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function rootDomain(host: string): string {
  const parts = host.split('.');
  return parts.length <= 2 ? host : parts.slice(-2).join('.');
}

/**
 * True for a bare IP address. The "sibling subdomains" wildcard below is
 * meaningless for one — `rootDomain('192.168.1.50')` would yield `1.50`, and a
 * pattern of `**.1.50` matches nothing while looking like it matches something.
 */
function isIpLiteral(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':');
}

function buildRemotePatterns(): RemotePattern[] {
  const wpHost = getWordPressHost();

  const hosts = new Set<string>([
    'secure.gravatar.com',
    '**.gravatar.com',
    'images.unsplash.com', // used by the bundled default homepage sections

    // Jetpack's image CDN (Photon). WordPress rewrites attachment URLs to
    // these hosts whenever Jetpack's Site Accelerator is on, which is very
    // common. next/image THROWS on an unconfigured host rather than degrading,
    // so an unlisted media host takes down every post page with a 500 — not a
    // broken image. These are part of WordPress.com's own infrastructure.
    'i0.wp.com',
    'i1.wp.com',
    'i2.wp.com',
    'i3.wp.com',
    '**.files.wordpress.com',
  ]);

  if (wpHost) {
    hosts.add(wpHost);
    // CDN / media subdomains of the same domain, e.g. media.example.com for a
    // site at example.com. Note the trade-off on shared hosting: a site at
    // myblog.wordpress.com widens this to **.wordpress.com, so the optimizer
    // will also serve images from other sites on that platform. That is images
    // from a reputable host rather than arbitrary URLs, so it is accepted here;
    // narrow it by setting NEXT_PUBLIC_IMAGE_HOSTS and removing this if your
    // threat model needs per-site scoping.
    if (!isIpLiteral(wpHost)) hosts.add(`**.${rootDomain(wpHost)}`);
  }

  // Allow operators to whitelist additional image hosts.
  (process.env.NEXT_PUBLIC_IMAGE_HOSTS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((h) => hosts.add(h));

  const patterns: RemotePattern[] = [];
  for (const hostname of hosts) {
    patterns.push({ protocol: 'https', hostname });
    patterns.push({ protocol: 'http', hostname });
  }

  return patterns;
}

// Restrict server-action origins in production via env (comma-separated).
// Omitting it keeps Next's secure same-origin default.
const serverActionOrigins = (process.env.SERVER_ACTION_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * Whether the image optimizer can be scoped to a known set of hosts.
 *
 * `next.config.ts` is evaluated at BUILD time, while this project is designed
 * to be pointed at a WordPress site at RUN time through the install wizard —
 * and `site-config.json` is gitignored, so it does not exist during a CI or
 * Vercel build. A deployment built without `WORDPRESS_URL` therefore has no
 * idea which hosts are legitimate.
 *
 * This used to fall back to `hostname: '**'`, which turns `/_next/image` into
 * an OPEN IMAGE PROXY: anyone can have the server fetch an arbitrary remote
 * URL and serve it from this domain, on this domain's bandwidth. That is worse
 * than a broken image, so the fallback is now to switch the optimizer OFF
 * instead of opening it up. Images still render — Next serves the original URL
 * untouched — they are simply not resized or converted.
 *
 * Set `WORDPRESS_URL` as a build-time variable to get optimization back.
 */
const imageHostsAreKnown = getWordPressHost() !== null;

const nextConfig: NextConfig = {
  images: {
    remotePatterns: buildRemotePatterns(),
    // Fail safe, not open: see the note above.
    unoptimized: !imageHostsAreKnown,
  },

  experimental: {
    ...(serverActionOrigins.length
      ? { serverActions: { allowedOrigins: serverActionOrigins } }
      : {}),
  },
};

export default nextConfig;
