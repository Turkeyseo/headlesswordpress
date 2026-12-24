import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * The backup and restore round trip, run for real.
 *
 * This is the one code path in the project that can destroy an operator's work:
 * `performUpdate` stashes, pulls and rebuilds, and `restoreFromBackup` runs
 * `git reset --hard` before copying files back. A backup that silently omits the
 * locally authored pages, or a restore that puts them back in the wrong place,
 * loses content that exists nowhere else -- `src/data/pages.json` is committed to
 * the repository as `[]`, so a hard reset returns it to empty.
 *
 * Every function in updater.ts works from `process.cwd()`, including BACKUP_DIR,
 * so the whole thing is exercised inside a throwaway git repository in a child
 * process. Nothing here touches the real checkout.
 */

const UPDATER = path.resolve(import.meta.dirname, '../src/lib/updater.ts');

/** Run a snippet with cwd set to a fresh git repo, and return its stdout. */
function inTempRepo(snippet: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'updater-test-'));
    // Outside the repository on purpose: a probe script written inside it is an
    // untracked file, which makes `git status --porcelain` report a dirty tree
    // and quietly breaks any test about a clean one.
    // The probe script lives outside the repository on purpose -- written inside
    // it, `git status --porcelain` reports a dirty tree and the clean-tree test
    // fails on its own fixture. It gets its own mkdtemp directory rather than a
    // predictable name in the shared temp directory: CodeQL reports the latter as
    // an insecure temporary file, and it is right, since another local user can
    // pre-create that path as a symlink and the write follows it.
    const scriptDir = fs.mkdtempSync(path.join(os.tmpdir(), 'updater-probe-'));
    const script = path.join(scriptDir, 'probe.mts');
    try {
        execFileSync('git', ['init', '-q'], { cwd: dir, stdio: 'pipe' });
        execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'pipe' });
        execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, stdio: 'pipe' });
        // preflightCheck wants a remote called `origin`. It never contacts it,
        // so an unroutable URL keeps the test offline.
        execFileSync('git', ['remote', 'add', 'origin', 'https://example.invalid/x.git'], { cwd: dir, stdio: 'pipe' });

        fs.mkdirSync(path.join(dir, 'src/data'), { recursive: true });
        // Committed as empty, exactly as the real repository holds it: this is
        // what a hard reset would restore the file to.
        fs.writeFileSync(path.join(dir, 'src/data/pages.json'), '[]');
        fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'x', version: '1.0.0' }));
        execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'pipe' });
        execFileSync('git', ['commit', '-qm', 'initial'], { cwd: dir, stdio: 'pipe' });

        fs.writeFileSync(script, `import { createBackup, restoreFromBackup, preflightCheck } from ${JSON.stringify(UPDATER)};\n${snippet}\n`);
        return execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', script], {
            cwd: dir,
            stdio: 'pipe',
            encoding: 'utf-8',
        });
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
        fs.rmSync(scriptDir, { recursive: true, force: true });
    }
}

test('a backup captures the config and the locally authored pages', () => {
    const out = inTempRepo(`
        const fs = await import('node:fs');
        fs.writeFileSync('site-config.json', JSON.stringify({ siteName: 'Kept' }));
        fs.writeFileSync('src/data/pages.json', JSON.stringify([{ id: '1', slug: 'kept', title: 'Kept page' }]));
        const r = createBackup();
        console.log(JSON.stringify({
            ok: r.success,
            hasConfig: fs.existsSync(r.backupPath + '/site-config.json'),
            hasPages: fs.existsSync(r.backupPath + '/src/data/pages.json'),
            hasCommit: fs.existsSync(r.backupPath + '/git-commit.txt'),
        }));
    `);
    const r = JSON.parse(out.trim().split('\n').pop()!);
    assert.equal(r.ok, true, 'backup should succeed');
    assert.equal(r.hasConfig, true, 'site-config.json must be in the backup');
    assert.equal(r.hasPages, true, 'src/data/pages.json must be in the backup');
    assert.equal(r.hasCommit, true, 'the commit to roll back to must be recorded');
});

test('a restore brings back pages that a hard reset would have emptied', () => {
    const out = inTempRepo(`
        const fs = await import('node:fs');
        fs.writeFileSync('site-config.json', JSON.stringify({ siteName: 'Kept' }));
        fs.writeFileSync('src/data/pages.json', JSON.stringify([{ id: '1', slug: 'kept', title: 'Kept page' }]));
        createBackup();

        // What an update does to them: the config is untracked so it would be
        // stashed away, and the pages file is tracked, so a hard reset puts the
        // committed empty array back.
        fs.rmSync('site-config.json');
        fs.writeFileSync('src/data/pages.json', '[]');

        const r = restoreFromBackup();
        console.log(JSON.stringify({
            ok: r.success,
            error: r.error ?? null,
            config: fs.existsSync('site-config.json') ? JSON.parse(fs.readFileSync('site-config.json', 'utf-8')) : null,
            pages: JSON.parse(fs.readFileSync('src/data/pages.json', 'utf-8')),
        }));
    `);
    const r = JSON.parse(out.trim().split('\n').pop()!);
    assert.equal(r.ok, true, `restore should succeed, got: ${r.error}`);
    assert.deepEqual(r.config, { siteName: 'Kept' }, 'the config must come back as it was');
    assert.equal(r.pages.length, 1, 'the page must come back');
    assert.equal(r.pages[0].slug, 'kept');
});

test('restoring with no backup reports it instead of throwing', () => {
    const out = inTempRepo(`
        const r = restoreFromBackup();
        console.log(JSON.stringify({ ok: r.success, error: r.error ?? null }));
    `);
    const r = JSON.parse(out.trim().split('\n').pop()!);
    assert.equal(r.ok, false);
    assert.match(String(r.error), /backup/i);
});

test('a backup path that does not exist is refused, not followed', () => {
    const out = inTempRepo(`
        const r = restoreFromBackup('/tmp/definitely-not-a-backup-' + Date.now());
        console.log(JSON.stringify({ ok: r.success, error: r.error ?? null }));
    `);
    const r = JSON.parse(out.trim().split('\n').pop()!);
    assert.equal(r.ok, false);
    assert.match(String(r.error), /not found/i);
});

test('a dirty tree is a warning that names how to recover, not a refusal', () => {
    // Uncommitted changes are stashed rather than lost, so the update is allowed
    // to proceed -- but the operator is told, and told how to get them back. If
    // this ever becomes a silent pass, local edits disappear without notice.
    const out = inTempRepo(`
        const fs = await import('node:fs');
        fs.writeFileSync('package.json', JSON.stringify({ name: 'x', version: '1.0.1' }));
        const r = preflightCheck();
        console.log(JSON.stringify({ canUpdate: r.canUpdate, warnings: r.warnings, issues: r.issues }));
    `);
    const r = JSON.parse(out.trim().split('\n').pop()!);
    assert.equal(r.canUpdate, true, 'a dirty tree does not block the update');
    assert.ok(
        r.warnings.some((w: string) => /uncommitted/i.test(w) && /stash/i.test(w)),
        `expected a warning naming the stash, got: ${JSON.stringify(r.warnings)}`,
    );
});

test('a clean tree raises no uncommitted-changes warning', () => {
    const out = inTempRepo(`
        const r = preflightCheck();
        console.log(JSON.stringify({ canUpdate: r.canUpdate, warnings: r.warnings }));
    `);
    const r = JSON.parse(out.trim().split('\n').pop()!);
    assert.equal(r.warnings.some((w: string) => /uncommitted/i.test(w)), false);
});

test('a config that will not parse is reported before the update starts', () => {
    const out = inTempRepo(`
        const fs = await import('node:fs');
        fs.writeFileSync('site-config.json', '{ truncated');
        const r = preflightCheck();
        console.log(JSON.stringify({ warnings: r.warnings }));
    `);
    const r = JSON.parse(out.trim().split('\n').pop()!);
    assert.ok(
        r.warnings.some((w: string) => /corrupt/i.test(w)),
        `expected a warning about the config, got: ${JSON.stringify(r.warnings)}`,
    );
});

