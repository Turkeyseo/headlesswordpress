import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
    assertSafeWordPressUrl,
    assertSafeWordPressUrlWithDns,
    isPrivateIPv4,
    UnsafeUrlError,
} from '../src/lib/url-guard.ts';

/** Assert that a URL is rejected by the SSRF guard. */
function expectRejected(url: string) {
    assert.throws(
        () => assertSafeWordPressUrl(url),
        UnsafeUrlError,
        `expected "${url}" to be rejected`
    );
}

describe('assertSafeWordPressUrl', () => {
    test('accepts public https origins', () => {
        assert.equal(assertSafeWordPressUrl('https://example.com'), 'https://example.com');
        assert.equal(assertSafeWordPressUrl('https://blog.example.co.uk'), 'https://blog.example.co.uk');
    });

    test('normalises trailing slashes, queries and fragments', () => {
        assert.equal(assertSafeWordPressUrl('https://example.com/'), 'https://example.com');
        assert.equal(assertSafeWordPressUrl('  https://example.com/wp  '), 'https://example.com/wp');
        assert.equal(assertSafeWordPressUrl('https://example.com/wp?x=1#frag'), 'https://example.com/wp');
    });

    test('rejects loopback and metadata hostnames', () => {
        for (const host of [
            'http://localhost',
            'http://localhost:8080',
            'http://metadata.google.internal',
            'http://instance-data',
            'http://wp.local',
            'http://api.internal',
            'http://service.svc.cluster.local',
        ]) {
            expectRejected(host);
        }
    });

    test('rejects private and link-local IPv4 ranges', () => {
        for (const host of [
            'http://127.0.0.1',
            'http://127.1.2.3',
            'http://10.0.0.5',
            'http://172.16.0.1',
            'http://172.31.255.254',
            'http://192.168.1.1',
            'http://169.254.169.254', // cloud instance metadata
            'http://100.64.0.1',      // CGNAT
            'http://0.0.0.0',
        ]) {
            expectRejected(host);
        }
    });

    test('allows public IPv4 addresses that merely look adjacent to private ranges', () => {
        assert.equal(assertSafeWordPressUrl('http://172.32.0.1'), 'http://172.32.0.1');
        assert.equal(assertSafeWordPressUrl('http://11.0.0.1'), 'http://11.0.0.1');
        assert.equal(assertSafeWordPressUrl('http://192.169.1.1'), 'http://192.169.1.1');
    });

    test('rejects private IPv6 literals, including IPv4-mapped loopback', () => {
        for (const host of [
            'http://[::1]',
            'http://[fe80::1]',
            'http://[fc00::1]',
            'http://[fd12:3456::1]',
            'http://[::ffff:127.0.0.1]',
        ]) {
            expectRejected(host);
        }
    });

    test('rejects non-http schemes', () => {
        for (const url of [
            'file:///etc/passwd',
            'ftp://example.com',
            'gopher://example.com',
            'javascript:alert(1)',
        ]) {
            expectRejected(url);
        }
    });

    test('rejects embedded credentials', () => {
        expectRejected('https://user:pass@example.com');
    });

    test('rejects empty and malformed input', () => {
        expectRejected('');
        expectRejected('example.com');       // no scheme
        expectRejected('not a url');
    });
});

describe('assertSafeWordPressUrlWithDns', () => {
    /** Stub resolver returning fixed addresses, so the test does not depend on
     *  what this machine's DNS happens to answer. */
    const resolvesTo = (...addresses: string[]) => async () =>
        addresses.map((address) => ({
            address,
            family: address.includes(':') ? 6 : 4,
        }));

    test('rejects a public hostname that resolves to loopback (DNS rebinding)', async () => {
        await assert.rejects(
            () => assertSafeWordPressUrlWithDns('https://rebind.example.com', resolvesTo('127.0.0.1')),
            UnsafeUrlError
        );
    });

    test('rejects a hostname resolving to cloud metadata', async () => {
        await assert.rejects(
            () => assertSafeWordPressUrlWithDns('https://meta.example.com', resolvesTo('169.254.169.254')),
            UnsafeUrlError
        );
    });

    test('rejects when any one of several addresses is private', async () => {
        await assert.rejects(
            () => assertSafeWordPressUrlWithDns(
                'https://mixed.example.com',
                resolvesTo('93.184.216.34', '10.1.2.3')
            ),
            UnsafeUrlError
        );
    });

    test('rejects a hostname resolving to a private IPv6 address', async () => {
        await assert.rejects(
            () => assertSafeWordPressUrlWithDns('https://v6.example.com', resolvesTo('fd00::1')),
            UnsafeUrlError
        );
    });

    test('accepts a hostname resolving to public addresses', async () => {
        const result = await assertSafeWordPressUrlWithDns(
            'https://example.com',
            resolvesTo('93.184.216.34', '2606:2800:220:1:248:1893:25c8:1946')
        );
        assert.equal(result, 'https://example.com');
    });

    test('allows the request through when resolution fails', async () => {
        // Documented behaviour: an unresolvable name is not evidence of a
        // private target, and egress-proxied deployments cannot resolve
        // locally at all. The request fails on its own instead.
        const failing = async () => { throw new Error('EAI_AGAIN'); };
        const result = await assertSafeWordPressUrlWithDns('https://example.com', failing);
        assert.equal(result, 'https://example.com');
    });

    test('still applies the synchronous checks to IP literals', async () => {
        await assert.rejects(
            () => assertSafeWordPressUrlWithDns('http://10.0.0.1'),
            UnsafeUrlError
        );
    });
});

describe('assertSafeWordPressUrlWithDns and the development escape hatch', () => {
    test('honours ALLOW_PRIVATE_WORDPRESS_URL outside production', async () => {
        // Regression: this called the strict validator, so a contributor
        // following CONTRIBUTING.md could not point the install wizard at a
        // local WordPress — the wizard just said "connection failed".
        const prevFlag = process.env.ALLOW_PRIVATE_WORDPRESS_URL;
        try {
            process.env.ALLOW_PRIVATE_WORDPRESS_URL = 'true';
            const result = await assertSafeWordPressUrlWithDns('http://127.0.0.1:8083');
            assert.equal(result, 'http://127.0.0.1:8083');
        } finally {
            if (prevFlag === undefined) delete process.env.ALLOW_PRIVATE_WORDPRESS_URL;
            else process.env.ALLOW_PRIVATE_WORDPRESS_URL = prevFlag;
        }
    });

    test('still refuses private targets when the hatch is closed', async () => {
        const prev = process.env.ALLOW_PRIVATE_WORDPRESS_URL;
        delete process.env.ALLOW_PRIVATE_WORDPRESS_URL;
        try {
            await assert.rejects(
                () => assertSafeWordPressUrlWithDns('http://127.0.0.1:8083'),
                UnsafeUrlError
            );
        } finally {
            if (prev !== undefined) process.env.ALLOW_PRIVATE_WORDPRESS_URL = prev;
        }
    });
});

test('isPrivateIPv4 reserves only 192.0.0.0/24, not the whole 192.0.0.0/16', () => {
    // The second octet alone matched 65,536 addresses. All but the two
    // reserved /24s in 192.0.x.x are public, routable space, so a WordPress
    // host there was refused as if it were on a private network.
    assert.equal(isPrivateIPv4('192.0.0.1'), true, '192.0.0.0/24 stays reserved');
    assert.equal(isPrivateIPv4('192.0.0.255'), true, 'upper end of that /24');
    assert.equal(isPrivateIPv4('192.0.1.1'), false, 'public');
    assert.equal(isPrivateIPv4('192.0.77.5'), false, 'public');
    assert.equal(isPrivateIPv4('192.0.255.255'), false, 'public');

    // The ranges that actually matter are untouched.
    assert.equal(isPrivateIPv4('192.168.1.1'), true, 'RFC1918');
    assert.equal(isPrivateIPv4('127.0.0.1'), true, 'loopback');
    assert.equal(isPrivateIPv4('169.254.169.254'), true, 'cloud metadata');
    assert.equal(isPrivateIPv4('100.64.0.1'), true, 'CGNAT');
    assert.equal(isPrivateIPv4('8.8.8.8'), false, 'public');
});
