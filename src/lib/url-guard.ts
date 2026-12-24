// Server-only guards for outbound URLs.
//
// The WordPress endpoint is operator-supplied (install wizard, env var, saved
// config) and every GraphQL/REST call in `wordpress.ts` is made *by the server*.
// Without validation that turns the app into an SSRF proxy: a request can make
// the server fetch cloud metadata endpoints (169.254.169.254), loopback admin
// panels, or anything else inside the deployment's private network.
//
// `assertSafeWordPressUrl` is the single chokepoint that rejects those targets.

/** Hostnames that always resolve back to the server itself. */
const BLOCKED_HOSTNAMES = new Set([
    'localhost',
    'ip6-localhost',
    'ip6-loopback',
    'metadata',
    'metadata.google.internal',
    'instance-data',
]);

/** Suffixes used by container/cluster-internal service discovery. */
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.svc', '.svc.cluster.local'];

export class UnsafeUrlError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'UnsafeUrlError';
    }
}

/** True for an IPv4 literal inside a private, loopback, link-local or reserved range. */
export function isPrivateIPv4(host: string): boolean {
    const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (!match) return false;

    const octets = match.slice(1).map(Number);
    if (octets.some((o) => o > 255)) return true; // malformed – treat as unsafe

    const [a, b, c] = octets;

    if (a === 0) return true; // 0.0.0.0/8  "this network"
    if (a === 10) return true; // 10.0.0.0/8 private
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local (cloud metadata)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    // 192.0.0.0/24 only. Testing the second octet alone covered 192.0.0.0/16 --
    // 65,536 addresses, of which all but the two reserved /24s are public,
    // routable space, so a WordPress site hosted in 192.0.x.x was refused.
    if (a === 192 && b === 0 && c === 0) return true; // IETF protocol assignments
    if (a >= 224) return true; // multicast + reserved

    return false;
}

/**
 * Expand an IPv6 literal into its eight 16-bit groups, or null if malformed.
 * Handles `::` compression and a trailing dotted-quad (`::ffff:127.0.0.1`).
 */
function expandIPv6(raw: string): number[] | null {
    let text = raw;

    // A trailing IPv4 form occupies the final two groups.
    const dotted = /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(text);
    if (dotted) {
        const octets = dotted[1].split('.').map(Number);
        if (octets.some((o) => !Number.isInteger(o) || o > 255)) return null;
        const hi = ((octets[0] << 8) | octets[1]).toString(16);
        const lo = ((octets[2] << 8) | octets[3]).toString(16);
        text = text.slice(0, dotted.index) + `${hi}:${lo}`;
    }

    const halves = text.split('::');
    if (halves.length > 2) return null;

    const parseGroups = (part: string): number[] | null => {
        if (!part) return [];
        const groups: number[] = [];
        for (const chunk of part.split(':')) {
            if (!/^[0-9a-f]{1,4}$/.test(chunk)) return null;
            groups.push(Number.parseInt(chunk, 16));
        }
        return groups;
    };

    const head = parseGroups(halves[0]);
    const tail = halves.length === 2 ? parseGroups(halves[1]) : [];
    if (head === null || tail === null) return null;

    if (halves.length === 2) {
        const fill = 8 - head.length - tail.length;
        if (fill < 0) return null;
        return [...head, ...Array(fill).fill(0), ...tail];
    }

    return head.length === 8 ? head : null;
}

/** True for an IPv6 literal that is loopback, link-local, unique-local, or an
 *  IPv4-mapped address wrapping a private IPv4.
 *
 *  Note: the WHATWG URL parser rewrites `::ffff:127.0.0.1` to its compressed
 *  hex form `::ffff:7f00:1`, so matching the dotted-quad text alone would miss
 *  it. The address is expanded to groups and the embedded IPv4 reconstructed.
 */
export function isPrivateIPv6(host: string): boolean {
    // URL parsing keeps IPv6 literals in brackets.
    const raw = host.replace(/^\[/, '').replace(/\]$/, '').toLowerCase();
    if (!raw.includes(':')) return false;

    const groups = expandIPv6(raw);
    if (!groups) return true; // unparseable literal – fail closed

    // Unspecified (::) and loopback (::1).
    if (groups.every((g) => g === 0)) return true;
    if (groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1) return true;

    // fe80::/10 link-local.
    if ((groups[0] & 0xffc0) === 0xfe80) return true;
    // fc00::/7 unique-local.
    if ((groups[0] & 0xfe00) === 0xfc00) return true;

    // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible (::a.b.c.d).
    const prefixIsZero = groups.slice(0, 5).every((g) => g === 0);
    if (prefixIsZero && (groups[5] === 0xffff || groups[5] === 0)) {
        const ipv4 = [
            (groups[6] >> 8) & 0xff,
            groups[6] & 0xff,
            (groups[7] >> 8) & 0xff,
            groups[7] & 0xff,
        ].join('.');
        return isPrivateIPv4(ipv4);
    }

    return false;
}

/**
 * Validate that `input` is an http(s) URL pointing at a public host, and return
 * it normalised (no trailing slash, no credentials, no fragment).
 *
 * @throws {UnsafeUrlError} when the URL is malformed or targets a private host.
 */
export function assertSafeWordPressUrl(input: string): string {
    if (!input || typeof input !== 'string') {
        throw new UnsafeUrlError('WordPress URL is required.');
    }

    const trimmed = input.trim();
    let url: URL;
    try {
        url = new URL(trimmed);
    } catch {
        throw new UnsafeUrlError(
            'WordPress URL is not a valid absolute URL. Include the scheme, e.g. https://example.com'
        );
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new UnsafeUrlError(`Unsupported protocol "${url.protocol}". Use http:// or https://`);
    }

    // Embedded credentials would be forwarded on every server-side request.
    if (url.username || url.password) {
        throw new UnsafeUrlError('WordPress URL must not contain embedded credentials.');
    }

    const host = url.hostname.toLowerCase();

    if (BLOCKED_HOSTNAMES.has(host)) {
        throw new UnsafeUrlError(`Refusing to connect to "${host}" (loopback or metadata host).`);
    }
    if (BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
        throw new UnsafeUrlError(`Refusing to connect to "${host}" (internal network name).`);
    }
    if (isPrivateIPv4(host) || isPrivateIPv6(host)) {
        throw new UnsafeUrlError(
            `Refusing to connect to "${host}" (private, loopback or link-local address).`
        );
    }

    url.hash = '';
    url.search = '';
    const normalised = url.toString().replace(/\/$/, '');
    return normalised;
}

/**
 * Validate a URL, then additionally check where its hostname actually resolves.
 *
 * The synchronous checks above only inspect the hostname as written, so a
 * public name whose DNS record points at `127.0.0.1` or `169.254.169.254` —
 * the classic DNS-rebinding setup — passes them. This resolves the name and
 * rejects it if any returned address is private.
 *
 * Two honest limitations:
 *
 *  - **Time-of-check/time-of-use.** The name is resolved here and again by the
 *    HTTP client when it connects; a record with a very short TTL can differ
 *    between the two. Closing that window requires pinning the connection to
 *    the validated address, which Node's core `fetch` does not expose.
 *  - **Resolution failures are not treated as hostile.** If the lookup fails,
 *    the request is allowed to proceed and will fail on its own. Deployments
 *    behind an egress proxy often cannot resolve names locally at all (the
 *    proxy resolves and applies its own policy), and failing closed there
 *    would break every valid host.
 *
 * Use this on paths reachable before authentication. Once a site is installed,
 * the endpoint is set by an authenticated admin.
 *
 * `lookup` is injectable so the resolved-address policy can be tested without
 * depending on what the test machine's DNS happens to return.
 */
export type HostLookup = (host: string) => Promise<{ address: string; family: number }[]>;

/** Default resolver, backed by the platform's DNS. */
const defaultLookup: HostLookup = async (host) => {
    const dns = await import('dns/promises');
    return dns.lookup(host, { all: true });
};

export async function assertSafeWordPressUrlWithDns(
    input: string,
    lookup: HostLookup = defaultLookup
): Promise<string> {
    // Use the same syntactic pass as the rest of the app, so the documented
    // development escape hatch keeps working: CONTRIBUTING.md tells
    // contributors to point this at a local WordPress with
    // ALLOW_PRIVATE_WORDPRESS_URL=true, and calling the strict validator here
    // silently broke the install wizard for them.
    const normalised = assertSafeWordPressUrlAllowingLocal(input);

    // When that hatch is open a private target is the whole point, so there is
    // nothing for the resolved-address check to add.
    const allowPrivate =
        process.env.NODE_ENV !== 'production' &&
        process.env.ALLOW_PRIVATE_WORDPRESS_URL === 'true';
    if (allowPrivate) return normalised;

    const { hostname } = new URL(normalised);
    const host = hostname.replace(/^\[/, '').replace(/\]$/, '');

    // An IP literal was already checked by the synchronous pass.
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
        return normalised;
    }

    let addresses: { address: string; family: number }[];
    try {
        addresses = await lookup(host);
    } catch {
        // See the limitation noted above: an unresolvable name is not evidence
        // of a private target, and the request will fail by itself.
        return normalised;
    }

    for (const { address, family } of addresses) {
        const isPrivate = family === 6 ? isPrivateIPv6(address) : isPrivateIPv4(address);
        if (isPrivate) {
            throw new UnsafeUrlError(
                `Refusing to connect to "${host}": it resolves to ${address}, ` +
                'which is a private, loopback or link-local address.'
            );
        }
    }

    return normalised;
}

/**
 * Same checks, but allows loopback/private hosts so contributors can point the
 * app at a local WordPress during development. Only honoured outside
 * production, and only when ALLOW_PRIVATE_WORDPRESS_URL=true is set explicitly.
 */
export function assertSafeWordPressUrlAllowingLocal(input: string): string {
    const allowPrivate =
        process.env.NODE_ENV !== 'production' &&
        process.env.ALLOW_PRIVATE_WORDPRESS_URL === 'true';

    if (!allowPrivate) return assertSafeWordPressUrl(input);

    const trimmed = (input || '').trim();
    let url: URL;
    try {
        url = new URL(trimmed);
    } catch {
        throw new UnsafeUrlError('WordPress URL is not a valid absolute URL.');
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new UnsafeUrlError(`Unsupported protocol "${url.protocol}". Use http:// or https://`);
    }
    url.hash = '';
    url.search = '';
    return url.toString().replace(/\/$/, '');
}
