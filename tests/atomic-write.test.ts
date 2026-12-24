/**
 * `fs.writeFileSync` truncates and then fills, so an interrupted write leaves a
 * truncated file. For this project that file is the whole site: see
 * config-unreadable.test.ts for what a damaged site-config.json did.
 */
import { strict as assert } from 'node:assert';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { writeFileAtomic, writeFileAtomicSync } from '../src/lib/atomic-write.ts';

function inTempDir<T>(fn: (dir: string) => T): T {
    const dir = mkdtempSync(join(tmpdir(), 'atomic-'));
    try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

describe('writeFileAtomicSync', () => {
    test('writes the file', () => inTempDir((dir) => {
        const target = join(dir, 'site-config.json');
        writeFileAtomicSync(target, '{"a":1}');
        assert.equal(readFileSync(target, 'utf8'), '{"a":1}');
    }));

    test('replaces existing contents completely, with no remnant of the old file', () => inTempDir((dir) => {
        const target = join(dir, 'f.json');
        writeFileSync(target, 'x'.repeat(500));
        writeFileAtomicSync(target, 'short');
        assert.equal(readFileSync(target, 'utf8'), 'short');
    }));

    test('leaves no temporary file behind', () => inTempDir((dir) => {
        writeFileAtomicSync(join(dir, 'f.json'), 'data');
        assert.deepEqual(readdirSync(dir), ['f.json']);
    }));

    test('a failed write does not destroy the previous file', () => inTempDir((dir) => {
        const target = join(dir, 'f.json');
        writeFileSync(target, 'ONCEKI');
        // A directory where the temp file has to go cannot be written to.
        assert.throws(() => writeFileAtomicSync(join(dir, 'yok', 'f.json'), 'yeni'));
        assert.equal(readFileSync(target, 'utf8'), 'ONCEKI', 'the untouched file must survive');
        assert.deepEqual(readdirSync(dir), ['f.json'], 'and no stray temp file');
    }));

    test('writes valid JSON that parses back', () => inTempDir((dir) => {
        const target = join(dir, 'f.json');
        const value = { installed: true, nested: { a: [1, 2, 3] }, tr: 'Türkçe karakterler: ğüşıöç' };
        writeFileAtomicSync(target, JSON.stringify(value, null, 2));
        assert.deepEqual(JSON.parse(readFileSync(target, 'utf8')), value);
    }));
});

describe('writeFileAtomic (promise form)', () => {
    test('writes the file and cleans up', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'atomic-'));
        try {
            const target = join(dir, 'pages.json');
            await writeFileAtomic(target, '[]');
            assert.equal(readFileSync(target, 'utf8'), '[]');
            assert.deepEqual(readdirSync(dir), ['pages.json']);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('a failed write leaves nothing behind', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'atomic-'));
        try {
            await assert.rejects(writeFileAtomic(join(dir, 'yok', 'f.json'), 'x'));
            assert.equal(existsSync(join(dir, 'yok')), false);
            assert.deepEqual(readdirSync(dir), []);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
