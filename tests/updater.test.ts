import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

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
