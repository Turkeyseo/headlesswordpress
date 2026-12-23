import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { compareVersions } from '../src/lib/updater.ts';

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
