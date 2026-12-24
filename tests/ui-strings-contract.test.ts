import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { UI_STRING_DEFAULTS, UI_STRING_LABELS } from '../src/lib/ui-strings.ts';

/**
 * The manager builds its Localization tab by walking UI_STRING_LABELS, so a string
 * with a default but no label is invisible there: nobody can translate it, and it
 * stays English on a site in another language however the operator tries. That is
 * exactly the defect this branch kept finding, eight times over, so it is pinned
 * here rather than left to the next person's memory.
 */

const defaults = Object.keys(UI_STRING_DEFAULTS);
const labels = Object.keys(UI_STRING_LABELS);

test('every string the site can render is editable in the manager', () => {
    const missing = defaults.filter((key) => !labels.includes(key));
    assert.deepEqual(missing, [], `no manager label, so untranslatable: ${missing.join(', ')}`);
});

test('every label in the manager has a default behind it', () => {
    // A field with no default would save an empty string over whatever the
    // component falls back to, and show the operator an empty box.
    const orphans = labels.filter((key) => !defaults.includes(key));
    assert.deepEqual(orphans, [], `label with no default: ${orphans.join(', ')}`);
});

test('no default is blank', () => {
    const blank = defaults.filter((key) => !String(UI_STRING_DEFAULTS[key as keyof typeof UI_STRING_DEFAULTS]).trim());
    assert.deepEqual(blank, [], `blank default: ${blank.join(', ')}`);
});

test('no label is blank', () => {
    const blank = labels.filter((key) => !String(UI_STRING_LABELS[key as keyof typeof UI_STRING_LABELS]).trim());
    assert.deepEqual(blank, [], `blank label: ${blank.join(', ')}`);
});

test('every string is actually rendered somewhere', () => {
    // `loadMore` sat here for a release, offered as an editable label, while the
    // only control that used it could never render: its button needed `hasMore`
    // and `onLoadMore` and no caller passed either. A string nobody renders is a
    // promise to the operator that the site does not keep.
    const sources: string[] = [];
    const walk = (dir: string) => {
        for (const entry of readdirSync(dir)) {
            const full = join(dir, entry);
            if (statSync(full).isDirectory()) walk(full);
            else if (/\.tsx?$/.test(full) && !full.endsWith('ui-strings.ts')) {
                sources.push(readFileSync(full, 'utf-8'));
            }
        }
    };
    walk('src');
    const haystack = sources.join('\n');
    const unused = defaults.filter((key) => !new RegExp(`\\.${key}\\b`).test(haystack));
    assert.deepEqual(unused, [], `defined but never rendered: ${unused.join(', ')}`);
});

test('the set is not accidentally empty', () => {
    // If a refactor emptied either object the checks above would all pass.
    assert.ok(defaults.length >= 20, `only ${defaults.length} strings defined`);
    assert.equal(defaults.length, labels.length);
});
