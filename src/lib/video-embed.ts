/**
 * Turn an operator-supplied video link into an embed URL, or refuse it.
 *
 * The section renderer used to decide what a link was with substring tests:
 *
 *     const isYoutube = videoUrl.includes('youtube.com') || videoUrl.includes('youtu.be');
 *     const isVimeo = videoUrl.includes('vimeo.com');
 *
 * `https://evil.example/?youtube.com` satisfies the first one. The URL was then
 * put straight into an `<iframe src>` with a permissive `allow` list, so a link
 * like that embedded somebody else's page in the homepage with autoplay,
 * clipboard-write and sensor permissions. CodeQL reports it as incomplete URL
 * substring sanitization, which is exactly what it was.
 *
 * It was also wrong about links it accepted: `watch?v=ABC&t=30` became
 * `embed/ABC&t=30`, which is not a valid embed URL -- the id ran into the query
 * string. The id is extracted and the URL rebuilt here instead of patched with
 * string replacement.
 */

/** Hosts whose videos this project knows how to embed, matched exactly. */
const YOUTUBE_HOSTS = ['youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'youtu.be'];
const VIMEO_HOSTS = ['vimeo.com', 'player.vimeo.com'];

/** YouTube ids are 11 characters today; the range is deliberately loose. */
const YOUTUBE_ID = /^[A-Za-z0-9_-]{5,24}$/;
const VIMEO_ID = /^\d{5,15}$/;

export interface VideoEmbed {
    provider: 'youtube' | 'vimeo';
    embedUrl: string;
}

/** Seconds from a `t` or `start` parameter: `90`, `90s`, `1m30s`, `1h2m3s`. */
function startSeconds(url: URL): number | null {
    const raw = url.searchParams.get('start') ?? url.searchParams.get('t');
    if (!raw) return null;
    if (/^\d+$/.test(raw)) return Number(raw) || null;
    const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(raw);
    if (!m || (!m[1] && !m[2] && !m[3])) return null;
    const total = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
    return total || null;
}

function withStart(base: string, seconds: number | null): string {
    return seconds ? `${base}?start=${seconds}` : base;
}

/**
 * The embed for `raw`, or null when it is not a link to a video on a host this
 * project embeds. Null means the caller must not put it in an iframe.
 */
export function parseVideoEmbed(raw: unknown): VideoEmbed | null {
    if (typeof raw !== 'string' || raw.trim() === '') return null;

    let url: URL;
    try {
        url = new URL(raw.trim());
    } catch {
        return null;
    }

    // A relative path, a `javascript:` link or a `data:` document never reaches
    // the iframe: only these two schemes do.
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    const segments = url.pathname.split('/').filter(Boolean);

    if (YOUTUBE_HOSTS.includes(host)) {
        // youtu.be/<id>, /embed/<id>, /shorts/<id>, /live/<id>, or /watch?v=<id>
        let id: string | undefined;
        if (host === 'youtu.be') {
            id = segments[0];
        } else if (segments[0] === 'embed' || segments[0] === 'shorts' || segments[0] === 'live') {
            id = segments[1];
        } else {
            id = url.searchParams.get('v') ?? undefined;
        }
        if (!id || !YOUTUBE_ID.test(id)) return null;
        return {
            provider: 'youtube',
            embedUrl: withStart(`https://www.youtube.com/embed/${id}`, startSeconds(url)),
        };
    }

    if (VIMEO_HOSTS.includes(host)) {
        // vimeo.com/<id>, vimeo.com/channels/<name>/<id>, player.vimeo.com/video/<id>
        const id = segments.find((s) => VIMEO_ID.test(s));
        if (!id) return null;
        return {
            provider: 'vimeo',
            embedUrl: withStart(`https://player.vimeo.com/video/${id}`, startSeconds(url)),
        };
    }

    return null;
}

/**
 * Whether `raw` may be used as the `src` of a `<video>` element.
 *
 * The fallback element exists for video the operator hosts themselves -- an mp4
 * in the media library, or one on their CDN -- so the host cannot be restricted
 * without breaking legitimate setups. The scheme can be: a `data:` document or a
 * `file:` path is never a video the operator meant to publish, and rendering a
 * media element pointing at one only produces a failed load. React already
 * refuses `javascript:` itself, replacing it with a throwing stub; this keeps the
 * rest out before it reaches the markup at all.
 */
export function isPlayableMediaUrl(raw: unknown): boolean {
    if (typeof raw !== 'string' || raw.trim() === '') return false;
    try {
        const { protocol } = new URL(raw.trim());
        return protocol === 'https:' || protocol === 'http:';
    } catch {
        return false;
    }
}
