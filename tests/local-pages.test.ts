import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { publishedOnly } from '../src/lib/local-pages.ts';
import type { LocalPage } from '../src/lib/config-types.ts';

const page = (over: Partial<LocalPage>): LocalPage => ({
    id: 'id', title: 'Title', slug: 'slug', content: '',
    status: 'published', updatedAt: '2026-01-01T00:00:00.000Z', ...over,
});

describe('local page visibility', () => {
    test('a draft is withheld from visitors', () => {
        const pages = [page({ id: 'a', slug: 'draft', status: 'draft' })];
        assert.deepEqual(publishedOnly(pages), []);
    });

    test('a published page is served', () => {
        const pages = [page({ id: 'b', slug: 'live' })];
        assert.equal(publishedOnly(pages).length, 1);
    });

    /*
     * Pages stored before `status` existed carry no such field. They were
     * publicly visible already, so an upgrade must not silently hide them.
     */
    test('a page saved without a status stays visible', () => {
        const legacy = { id: 'c', title: 'Legacy', slug: 'legacy', content: '',
            updatedAt: '2026-01-01T00:00:00.000Z' } as unknown as LocalPage;
        assert.equal(publishedOnly([legacy]).length, 1);
    });

    test('drafts are removed while the rest keep their order', () => {
        const pages = [
            page({ id: '1', slug: 'one' }),
            page({ id: '2', slug: 'two', status: 'draft' }),
            page({ id: '3', slug: 'three' }),
        ];
        assert.deepEqual(publishedOnly(pages).map((p) => p.slug), ['one', 'three']);
    });
});
