import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
    hostMatchesPattern,
    isOptimizableImageHost,
    isIpLiteral,
    rootDomain,
} from '../src/lib/image-hosts.ts';

describe('hostMatchesPattern', () => {
    test('exact patterns match only that host', () => {
        assert.equal(hostMatchesPattern('i0.wp.com', 'i0.wp.com'), true);
        assert.equal(hostMatchesPattern('i1.wp.com', 'i0.wp.com'), false);
        assert.equal(hostMatchesPattern('evil-i0.wp.com', 'i0.wp.com'), false);
    });

    test('a **. pattern covers subdomains and the bare domain', () => {
        assert.equal(hostMatchesPattern('media.example.com', '**.example.com'), true);
        assert.equal(hostMatchesPattern('a.b.example.com', '**.example.com'), true);
        assert.equal(hostMatchesPattern('example.com', '**.example.com'), true);
    });

    test('a **. pattern does not match a lookalike suffix', () => {
        // The guard must not treat notexample.com as a subdomain of example.com.
        assert.equal(hostMatchesPattern('notexample.com', '**.example.com'), false);
        assert.equal(hostMatchesPattern('example.com.evil.net', '**.example.com'), false);
    });
});

describe('isOptimizableImageHost', () => {
    const hosts = ['i0.wp.com', '**.example.com', 'secure.gravatar.com'];

    test('accepts a listed host', () => {
        assert.equal(isOptimizableImageHost('i0.wp.com', hosts), true);
        assert.equal(isOptimizableImageHost('cdn.example.com', hosts), true);
    });

    test('rejects a host that is not listed', () => {
        // This is the case that used to return HTTP 500 for the whole page:
        // next/image throws on an unconfigured host during render.
        assert.equal(isOptimizableImageHost('cdn.foreign-host.example', hosts), false);
        assert.equal(isOptimizableImageHost('169.254.169.254', hosts), false);
    });
});

describe('host helpers', () => {
    test('recognises IP literals, which have no root domain to widen', () => {
        assert.equal(isIpLiteral('192.168.1.50'), true);
        assert.equal(isIpLiteral('::1'), true);
        assert.equal(isIpLiteral('example.com'), false);
    });

    test('rootDomain keeps the registrable part', () => {
        assert.equal(rootDomain('media.example.com'), 'example.com');
        assert.equal(rootDomain('example.com'), 'example.com');
        assert.equal(rootDomain('localhost'), 'localhost');
    });
});
