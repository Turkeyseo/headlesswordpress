/**
 * The homepage is a single render: one section reading a field that the config
 * does not carry throws, and the whole page goes with it. In a production build
 * that is worse than a blank section -- `next build` exits non-zero and there is
 * no page at all. Four of these existed at once (an array `.map`, an array
 * index, a string `.charAt`, a string `.includes`), each reachable from a
 * site-config.json written by hand or by an older version of this project.
 *
 * This reads the source rather than rendering, because the suite has no React
 * renderer. It is a guard against the pattern coming back, not a render test:
 * see the commit for the measured before-and-after.
 */
import { strict as assert } from 'node:assert';
import { asArray } from '../src/lib/config-types.ts';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

const FILES = [
    'src/components/sections/SectionRenderer.tsx',
    'src/app/page.tsx',
];

function withoutComments(source: string): string {
    return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** Methods that throw on undefined, as opposed to merely rendering nothing. */
const METHODS =
    'map|filter|forEach|reduce|slice|some|every|charAt|toUpperCase|toLowerCase|split|trim|replace|startsWith|endsWith|includes|padStart|substring|toFixed|join|sort|find';

describe('homepage sections tolerate a config that is missing fields', () => {
    for (const file of FILES) {
        test(`${file} calls no method straight on a section field`, () => {
            const source = withoutComments(readFileSync(file, 'utf8'));
            // section.foo.map( -- but not (section.foo ?? []).map( or section.foo?.map(
            const unguarded = [
                ...source.matchAll(
                    new RegExp(String.raw`(?<![\w.)\]])section\.([a-zA-Z]+)\s*\n?\s*\.(${METHODS})\(`, 'g'),
                ),
            ].map((m) => `section.${m[1]}.${m[2]}()`);
            assert.deepEqual(
                unguarded,
                [],
                `Reading a config field straight off the section throws when it is absent, ` +
                    `and takes the homepage and the build with it. Use (section.x ?? []) or ` +
                    `section.x?.y instead. Found: ${unguarded.join(', ')}`,
            );
        });

        test(`${file} indexes no section field directly`, () => {
            const source = withoutComments(readFileSync(file, 'utf8'));
            const indexed = [
                ...source.matchAll(/(?<![\w.)\]])section\.([a-zA-Z]+)\[/g),
            ].map((m) => `section.${m[1]}[...]`);
            assert.deepEqual(indexed, [], `Found: ${indexed.join(', ')}`);
        });
    }

    test('page.tsx reads no config array without a guard', () => {
        // Same defect class one level up: config.homepageSections.map() throws
        // if the field is not an array, and an object gets past a `.length`
        // check silently because `{}.length` is undefined, not 0.
        const source = withoutComments(readFileSync('src/app/page.tsx', 'utf8'));
        const unguarded = [
            ...source.matchAll(new RegExp(String.raw`(?<![\w.)\]])config\.([a-zA-Z]+)\s*\n?\s*\.(${METHODS})\(`, 'g')),
        ].map((m) => `config.${m[1]}.${m[2]}()`);
        assert.deepEqual(unguarded, [], `Found: ${unguarded.join(', ')}`);
    });

    test('no Link takes an href straight off a config field', () => {
        // A different shape of the same defect, and a worse one: next/link throws
        // on an undefined href, and the error it raises names an internal frame
        // rather than the section or the field, so a build dies with "Cannot
        // destructure property 'auth'". Two of these existed at once, in the cta
        // section and the pricing plan button, while six other buttons in the same
        // file guarded correctly. The guard is always the line above, so look for
        // the field named in the href being tested just before it.
        const source = withoutComments(readFileSync(
            'src/components/sections/SectionRenderer.tsx', 'utf8'));
        const unguarded: string[] = [];
        for (const m of source.matchAll(
            /href=\{(section|plan|slide|item)\.([a-zA-Z]+)\}/g
        )) {
            const [, holder, field] = m;
            const before = source.slice(Math.max(0, m.index - 400), m.index);
            if (!before.includes(`${holder}.${field} &&`)) {
                unguarded.push(`${holder}.${field}`);
            }
        }
        assert.deepEqual(
            unguarded,
            [],
            `next/link throws on an undefined href and ends the build with an ` +
                `error naming neither the section nor the field. Guard it the way ` +
                `the rest of this file does: {x.buttonText && x.buttonUrl && (...)}. ` +
                `Found: ${unguarded.join(', ')}`,
        );
    });

    test('that Link scan sees the hrefs it is meant to check', () => {
        // Without this, a renamed prop would make the test above vacuous.
        const source = readFileSync('src/components/sections/SectionRenderer.tsx', 'utf8');
        const found = [...source.matchAll(/href=\{(section|plan|slide|item)\.[a-zA-Z]+\}/g)];
        assert.ok(found.length >= 6, `expected several section hrefs, saw ${found.length}`);
    });

    test('the scan reaches real source', () => {
        for (const file of FILES) {
            const source = readFileSync(file, 'utf8');
            assert.ok(source.includes('section.'), `${file} reads no section fields at all`);
            assert.ok(source.length > 1000, `${file} is too small to be the real file`);
        }
    });
});

describe('asArray', () => {
    test('passes an array through', () => {
        const input = [1, 2, 3];
        assert.equal(asArray(input), input);
    });

    test('turns anything that is not an array into an empty one', () => {
        // Each of these is what a hand-edited site-config.json actually produces
        // when a field meant to hold a list is given something else.
        for (const wrong of ['bir dizi degil', 42, { nesne: true }, null, undefined, true]) {
            assert.deepEqual(asArray(wrong as never), [], `${JSON.stringify(wrong)} should become []`);
        }
    });
});
