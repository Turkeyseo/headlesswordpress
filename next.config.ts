import type { NextConfig } from 'next';
import {
  getOptimizableImageHosts,
  getWordPressImageHost,
} from './src/lib/image-hosts.server';
import type { RemotePattern } from 'next/dist/shared/lib/image-config';

// Resolve the WordPress hostname from env or the saved site-config so the
// image optimizer can be scoped to it (instead of proxying *any* host).
function buildRemotePatterns(): RemotePattern[] {
  const patterns: RemotePattern[] = [];
  for (const hostname of getOptimizableImageHosts()) {
    // No `port` on purpose: Next treats an omitted port as "any port", while
    // an explicit one matches only that port. Setting it would stop matching
    // images the same host serves without a port.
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

const imageHostsAreKnown = getWordPressImageHost() !== null;

const nextConfig: NextConfig = {
  images: {
    remotePatterns: buildRemotePatterns(),
    // Next 16 refuses any `quality` not listed here. The post hero asks for 90
    // and was being rejected, so list both values the app actually uses.
    qualities: [75, 90],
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
