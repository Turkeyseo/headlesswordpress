import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Every `revalidatePath(path, 'page')` has to name a route this app actually
 * has.
 *
 * Next reads that first argument as the route file's path inside `app`,
 * dynamic segments included, and a path that matches no route silently does
 * nothing -- no error, no warning, no revalidation. Three call sites passed
 * '/[slug]' while the route on disk is `src/app/[...slug]`, so publishing a
 * page from the manager left it 404 at its own URL and a WordPress webhook
 * never refreshed a post.
 */

const appDir = new URL('../src/app/', import.meta.url).pathname;

function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) return entry === 'node_modules' ? [] : sourceFiles(full);
        return /\.tsx?$/.test(entry) ? [full] : [];
    });
}

const calls: { file: string; path: string }[] = [];
for (const file of sourceFiles(new URL('../src/', import.meta.url).pathname)) {
    const source = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
    for (const m of source.matchAll(/revalidatePath\(\s*'([^']+)'\s*,\s*'(?:page|layout)'\s*\)/g)) {
        calls.push({ file, path: m[1] });
    }
}

test('the suite found the route-scoped revalidation calls', () => {
    // Guards against the regex silently matching nothing.
    assert.ok(calls.length > 0, 'no revalidatePath(..., "page") calls were found at all');
});

test('every route-scoped revalidatePath names a directory under src/app', () => {
    for (const { file, path } of calls) {
        const segments = path.split('/').filter(Boolean);
        const dir = join(appDir, ...segments);
        assert.ok(
            existsSync(dir),
            `${file} revalidates '${path}', but src/app${path} does not exist, so the call does nothing`,
        );
        assert.ok(
            existsSync(join(dir, 'page.tsx')) || existsSync(join(dir, 'layout.tsx')),
            `src/app${path} has no page.tsx or layout.tsx`,
        );
    }
});
