'use client';

import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void): () => void {
    if (typeof window === 'undefined' || !window.matchMedia) return () => {};
    const query = window.matchMedia(QUERY);
    // addEventListener is missing from MediaQueryList in older Safari.
    if (query.addEventListener) {
        query.addEventListener('change', onChange);
        return () => query.removeEventListener('change', onChange);
    }
    query.addListener(onChange);
    return () => query.removeListener(onChange);
}

function getSnapshot(): boolean {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia(QUERY).matches;
}

/** The server cannot know the preference, so it renders as though there is none. */
function getServerSnapshot(): boolean {
    return false;
}

/**
 * Whether the reader has asked their system for less motion.
 *
 * The hero slider advanced itself every few seconds and the hero video played and
 * looped on its own, with no way to stop either -- WCAG 2.2.2 asks for a pause,
 * stop or hide mechanism for anything that moves by itself for more than five
 * seconds. Honouring this setting is the part that costs the operator's design
 * nothing: it changes what happens only for someone who has already said, at the
 * level of their operating system, that movement is a problem for them.
 *
 * useSyncExternalStore rather than an effect that calls setState: matchMedia is
 * exactly the external store it exists for, it gives the server a defined answer
 * instead of a hydration mismatch, and it does not cost a second render on every
 * mount.
 */
export function usePrefersReducedMotion(): boolean {
    return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
