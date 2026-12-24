import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedRevalidatePath } from '../src/lib/revalidate-path-allowlist.ts';

test('the paths a WordPress hook actually sends are allowed', () => {
    for (const p of ['/', '/bir-yazi', '/category/mimari', '/tag/nextjs', '/sayfa/alt-sayfa']) {
        assert.equal(isAllowedRevalidatePath(p), true, p);
    }
});

test('a path must be rooted, so no relative value slips through', () => {
    for (const p of ['bir-yazi', '', 'http://baska.example/', '../gizli']) {
        assert.equal(isAllowedRevalidatePath(p), false, p);
    }
});

test('traversal is refused wherever the dots sit', () => {
    // Measured against the running endpoint: this shape answers 400.
    for (const p of ['/../../etc/passwd', '/yazi/../../gizli', '/a/..', '/..']) {
        assert.equal(isAllowedRevalidatePath(p), false, p);
    }
});

test('the manager, the installer and the API are not purgeable', () => {
    for (const p of ['/manager', '/manager/login', '/install', '/api/health', '/api/updates']) {
        assert.equal(isAllowedRevalidatePath(p), false, p);
    }
});

test('a public path that merely begins with those words is still allowed', () => {
    // The exclusion names routes, so it must not swallow post slugs that happen
    // to share their opening letters. On a site about running WordPress these are
    // likely titles, not accidents.
    for (const p of ['/installation-guide', '/installing-wordpress', '/manager-notlari',
                     '/api-tasarimi', '/installer']) {
        assert.equal(isAllowedRevalidatePath(p), true, p);
    }
    // ...while the routes themselves, and anything under them, stay excluded.
    for (const p of ['/manager', '/manager/login', '/manager/', '/install', '/install/adim-1']) {
        assert.equal(isAllowedRevalidatePath(p), false, p);
    }
});

test('an absurdly long path is refused rather than passed on', () => {
    assert.equal(isAllowedRevalidatePath('/' + 'a'.repeat(511)), true);
    assert.equal(isAllowedRevalidatePath('/' + 'a'.repeat(512)), false);
});
