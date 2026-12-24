/**
 * Whether `next/image` will accept a given `src`.
 *
 * It only takes an absolute http(s) URL or a root-relative path, and THROWS on
 * anything else rather than falling back to rendering the image unoptimized.
 * WordPress content routinely carries other forms — relative paths like
 * `images/photo.jpg` in hand-written or imported posts, protocol-relative
 * `//host/x`, data URIs — and an unhandled throw inside a server component
 * takes the whole page down with a 500, not just one image.
 *
 * Callers use this to fall back to a plain `<img>` for anything it rejects.
 *
 * This lives in its own module, rather than beside its caller in
 * `gutenberg.tsx`, because Node's built-in TypeScript support strips types but
 * does not transform JSX, so the test runner cannot import a `.tsx` file.
 */
export function isOptimizableSrc(src: string): boolean {
    if (src.startsWith('//')) return false;
    if (src.startsWith('/')) return true;
    try {
        const { protocol } = new URL(src);
        return protocol === 'http:' || protocol === 'https:';
    } catch {
        return false;
    }
}
