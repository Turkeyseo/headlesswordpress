/**
 * How much vertical space an ad slot should reserve before its code fills in.
 *
 * `AdSlot` has carried a `size` field ("728x90", "300x250") since the ad slots
 * were written, but the component ignored it and reserved a flat 90px. Measured
 * in a browser with a 300x250 ad in the header:
 *
 *   no ads configured     CLS 0
 *   300x250 ad, 90px box  CLS 0.0901 on the homepage, 0.0927 on a post
 *
 * One shift each time, exactly when the ad appears: the box reserves 90px, the ad
 * arrives at 250px, and everything below it drops 160px. Google treats anything
 * under 0.1 as good, so a single ad lands just inside -- but a taller unit or a
 * second slot on the same screen does not, and the shift is avoidable either way.
 */

/** The fallback when a slot's height cannot be known in advance. */
export const DEFAULT_AD_HEIGHT = 90;

/**
 * Read the height out of a slot size.
 *
 * Returns null when the size does not state one -- "Responsive" is the honest
 * case, where the ad network decides at fill time and reserving a specific height
 * would be a guess. Callers fall back to DEFAULT_AD_HEIGHT.
 */
export function parseAdHeight(size: unknown): number | null {
    if (typeof size !== 'string') return null;

    // Accept "728x90", "728 x 90", "728X90". Anything else -- "Responsive",
    // "fluid", an empty string -- states no height.
    const match = /^\s*(\d{1,5})\s*[xX]\s*(\d{1,5})\s*$/.exec(size);
    if (!match) return null;

    const height = Number(match[2]);
    // A zero or absurd height is not a reservation worth making.
    if (!Number.isFinite(height) || height <= 0 || height > 5000) return null;
    return height;
}

/** The height to reserve for a slot, in pixels. */
export function reservedAdHeight(size: unknown): number {
    return parseAdHeight(size) ?? DEFAULT_AD_HEIGHT;
}
