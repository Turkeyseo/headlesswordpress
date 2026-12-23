import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { assertSafeWordPressUrl, UnsafeUrlError } from '../src/lib/url-guard.ts';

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
