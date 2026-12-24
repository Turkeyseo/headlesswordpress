/**
 * This app serves a post at /<slug> and nothing else. WordPress's own `uri`
 * reflects ITS permalink structure, so on a site with dated permalinks it is
 * /2026/03/04/a-post/ -- a path this app answers with 404. Linking by `uri`
 * therefore pointed every post card, and every page offered by the menu
 * editor's picker, at a 404. Measured before the fix against a mock returning
 * dated URIs: the homepage's cards linked to /2026/03/04/tarihli-yazi-1, which
 * returned 404, while /tarihli-yazi-1 returned 200.
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

const FILES = [
    'src/components/ui/PostCard.tsx',
    'src/lib/actions.ts',
    'src/components/layout/Header.tsx',
    'src/components/layout/Footer.tsx',
    'src/components/sections/SectionRenderer.tsx',
];

function withoutComments(source: string): string {
    return source.replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
        .replace(/^\s*\/\/.*$/gm, '');
}

describe('internal links use the URL this app serves', () => {
    for (const file of FILES) {
        test(`${file} does not build a link from WordPress's uri`, () => {
            const source = withoutComments(readFileSync(file, 'utf8'));
            const hits = [
                ...source.matchAll(/(?:href|link)\s*[=:]\s*\{?[^;\n]*?\.uri\b/g),
            ].map((m) => m[0].trim().slice(0, 60));
            assert.deepEqual(hits, [], `Link built from .uri: ${hits.join(' | ')}`);
        });
    }

    test('the scan reaches real source', () => {
        const card = readFileSync('src/components/ui/PostCard.tsx', 'utf8');
        assert.ok(card.includes('<Link'), 'PostCard renders no link at all');
        assert.ok(card.includes('post.slug'), 'PostCard does not link by slug');
    });
});
