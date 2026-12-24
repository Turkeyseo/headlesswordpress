import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { compareVersions, isCommitId } from '../src/lib/updater.ts';

describe('compareVersions', () => {
    test('orders plain releases', () => {
        assert.equal(compareVersions('1.2.1', '1.2.0'), 1);
        assert.equal(compareVersions('1.2.0', '1.2.1'), -1);
        assert.equal(compareVersions('1.2.0', '1.2.0'), 0);
        assert.equal(compareVersions('2.0.0', '1.99.99'), 1);
    });

    test('ignores a leading v and build metadata', () => {
        assert.equal(compareVersions('v1.3.0', '1.2.0'), 1);
        assert.equal(compareVersions('1.2.0+abc123', '1.2.0'), 0);
    });

    test('treats missing segments as zero', () => {
        assert.equal(compareVersions('1.2', '1.2.0'), 0);
        assert.equal(compareVersions('1.3', '1.2.9'), 1);
    });

    test('orders numeric pre-release identifiers as numbers, not as text', () => {
        // Comparing the tags as strings put rc.9 above rc.11, because '9' > '1'.
        // An operator on rc.11 would then be offered rc.9 as an update, and one
        // on rc.9 would never see rc.11 at all.
        assert.equal(compareVersions('1.0.0-rc.11', '1.0.0-rc.9'), 1);
        assert.equal(compareVersions('1.0.0-rc.9', '1.0.0-rc.11'), -1);
        assert.equal(compareVersions('1.0.0-beta.10', '1.0.0-beta.2'), 1);
        assert.equal(compareVersions('1.0.0-rc.2', '1.0.0-rc.2'), 0);
    });

    test('follows the ordering the semver spec sets out in 11.4', () => {
        const ascending = [
            '1.0.0-alpha',
            '1.0.0-alpha.1',
            '1.0.0-alpha.beta',
            '1.0.0-beta',
            '1.0.0-beta.2',
            '1.0.0-beta.11',
            '1.0.0-rc.1',
            '1.0.0',
        ];
        for (let i = 0; i < ascending.length - 1; i++) {
            const lower = ascending[i];
            const higher = ascending[i + 1];
            assert.equal(compareVersions(lower, higher), -1, `${lower} < ${higher}`);
            assert.equal(compareVersions(higher, lower), 1, `${higher} > ${lower}`);
        }
    });

    test('a numeric identifier ranks below an alphanumeric one', () => {
        // Spec rule: 1.0.0-1 < 1.0.0-alpha, and more identifiers rank higher.
        assert.equal(compareVersions('1.0.0-1', '1.0.0-alpha'), -1);
        assert.equal(compareVersions('1.0.0-alpha', '1.0.0-alpha.1'), -1);
    });

    test('ranks a pre-release below its final release', () => {
        // Regression: these previously compared as equal because Number('0-beta')
        // is NaN, so pre-release installs never saw the stable update.
        assert.equal(compareVersions('1.2.0', '1.2.0-beta'), 1);
        assert.equal(compareVersions('1.2.0-beta', '1.2.0'), -1);
        assert.equal(compareVersions('1.2.0-beta.2', '1.2.0-beta.1'), 1);
    });

    test('still compares release numbers across pre-releases', () => {
        assert.equal(compareVersions('1.3.0-beta', '1.2.0'), 1);
        assert.equal(compareVersions('1.2.0-rc.1', '1.1.0'), 1);
    });
});


describe('isCommitId', () => {
    test('accepts short and full commit ids', () => {
        assert.ok(isCommitId('1f7a316'));
        assert.ok(isCommitId('1f7a3165baa5d931363e55cef6893fb49c72e4da3e7a'.slice(0, 40)));
    });

    test('rejects anything a shell could act on', () => {
        // The value is read out of the backup directory, so a truncated or
        // edited file must fail the restore rather than reach git.
        for (const value of [
            '',
            'HEAD',
            'main',
            '1f7a316; rm -rf /',
            '1f7a316 && curl evil',
            '$(whoami)',
            '`id`',
            '1f7a316\n',
            'ZZZZZZZ',
            '123456',
            'f'.repeat(41),
        ]) {
            assert.equal(isCommitId(value), false, JSON.stringify(value));
        }
    });
});

describe('GitHub requests', () => {
    test('every fetch in the updater carries a timeout', () => {
        // Both calls run inside the dashboard's Promise.all with three local
        // checks, so one request that never answers leaves the update panel
        // spinning and hides the other three results with it. A self-hosted
        // install with firewalled egress reaches exactly that state, and the
        // catch blocks already render an abort as the message the panel shows.
        const source = readFileSync('src/lib/updater.ts', 'utf8');
        const fetches = source.match(/await fetch\([\s\S]*?\n        \}\);/g) ?? [];
        assert.ok(fetches.length >= 2, `expected the GitHub fetches, saw ${fetches.length}`);
        for (const call of fetches) {
            assert.match(
                call,
                /signal:\s*AbortSignal\.timeout\(/,
                `a fetch in updater.ts has no timeout:\n${call}`,
            );
        }
    });
});
