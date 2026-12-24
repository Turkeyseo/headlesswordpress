/**
 * A site-config.json that exists but cannot be parsed is not a fresh install.
 *
 * It used to be treated as one: the defaults carry `installed: false`, so a
 * damaged file made /install offer "Set up your site" over a live site, and
 * completing the wizard would have written a new administrator account over the
 * real one. Measured by truncating the file to 120 bytes -- every page answered
 * 200 with the not-configured screen and the wizard was on offer.
 *
 * The config module reads `process.cwd()`, so these run a child process in a
 * temporary directory rather than pretending the module can be pointed
 * elsewhere.
 */
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';

const CONFIG_MODULE = join(process.cwd(), 'src/lib/config.ts');

/** Read the config in a child process whose cwd holds `contents` as site-config.json. */
function readConfigWith(contents: string | null): { installed: boolean; unreadable: boolean } {
    const dir = mkdtempSync(join(tmpdir(), 'cfg-'));
    try {
        if (contents !== null) writeFileSync(join(dir, 'site-config.json'), contents);
        const out = execFileSync(
            process.execPath,
            [
                '--experimental-strip-types',
                '--no-warnings',
                '-e',
                `import(${JSON.stringify(CONFIG_MODULE)}).then((m) => {
                    const cfg = m.getSiteConfig();
                    process.stdout.write(JSON.stringify({
                        installed: cfg.installed === true,
                        unreadable: m.isConfigUnreadable(),
                    }));
                });`,
            ],
            { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WORDPRESS_URL: '', NEXT_PUBLIC_WORDPRESS_URL: '' } },
        );
        return JSON.parse(out);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

describe('an unreadable config is not a fresh install', () => {
    test('no file at all is a fresh install', () => {
        const r = readConfigWith(null);
        assert.equal(r.unreadable, false, 'nothing to be unreadable');
        assert.equal(r.installed, false);
    });

    test('a truncated file is reported as unreadable', () => {
        // Exactly the shape an interrupted write leaves behind.
        const r = readConfigWith('{\n  "installed": true,\n  "auth": {\n    "username":');
        assert.equal(r.unreadable, true, 'a half-written config must not look like no config');
        assert.equal(r.installed, false, 'nothing can be trusted from a file that did not parse');
    });

    test('other damaged shapes count too', () => {
        for (const bad of ['', '   ', 'null', '[]', '"a string"', '42', '{ not json }']) {
            assert.equal(readConfigWith(bad).unreadable, true, JSON.stringify(bad));
        }
    });

    test('a valid config is not flagged', () => {
        const r = readConfigWith(JSON.stringify({ installed: true, siteName: 'x', wordpressUrl: 'https://cms.example.com' }));
        assert.equal(r.unreadable, false);
        assert.equal(r.installed, true);
    });
});
