import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * Next 16 rejects any `quality` that is not listed in `images.qualities`, and
 * the rejection is an HTTP 400 from the optimizer at request time -- not a
 * build error. The post hero asked for `quality={90}` against a default of
 * `[75]`, so its image was refused on every render. Nothing in the type system
 * or the build catches that, hence this guard.
 */
const srcFiles = (dir: string): string[] =>
    readdirSync(dir).flatMap((entry) => {
        const full = path.join(dir, entry);
        if (statSync(full).isDirectory()) return srcFiles(full);
        return /\.(tsx?|jsx?)$/.test(entry) ? [full] : [];
    });

describe('image optimizer configuration', () => {
    test('every quality the app asks for is listed in images.qualities', () => {
        const config = readFileSync('next.config.ts', 'utf-8');
        const listed = /qualities:\s*\[([^\]]*)\]/.exec(config);
        assert.ok(listed, 'next.config.ts must declare images.qualities');

        const allowed = new Set(
            listed[1].split(',').map((n) => n.trim()).filter(Boolean).map(Number)
        );
        // Next's own default, always accepted.
        allowed.add(75);

        const used = new Map<number, string>();
        for (const file of srcFiles('src')) {
            const text = readFileSync(file, 'utf-8');
            for (const m of text.matchAll(/quality=\{(\d+)\}/g)) {
                used.set(Number(m[1]), file);
            }
        }

        const missing = [...used.entries()].filter(([q]) => !allowed.has(q));
        assert.deepEqual(
            missing,
            [],
            `quality values used but not configured: ${missing
                .map(([q, f]) => `${q} in ${f}`)
                .join(', ')}`
        );
    });
});
