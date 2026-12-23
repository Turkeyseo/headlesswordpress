import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

import {
    getSiteUrl,
    absoluteUrl,
    toPlainText,
    clampDescription,
    buildBreadcrumbSchema,
    buildArticleSchema,
    buildSiteSchema,
} from '../src/lib/seo.ts';
import type { SiteConfig } from '../src/lib/config-types.ts';
import type { WPPost } from '../src/lib/wordpress.ts';

const SITE = 'https://example.com';

before(() => {
    process.env.NEXT_PUBLIC_SITE_URL = SITE;
});

after(() => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
});

const config = {
    siteName: 'Example Blog',
    language: 'en',
    logoUrl: '/logo.png',
    socialLinks: [
        { platform: 'twitter', url: 'https://twitter.com/example' },
        { platform: 'facebook', url: 'not-a-url' },
    ],
    seo: { homepageDescription: 'A blog about things.' },
} as unknown as SiteConfig;

const post = {
    id: 'cG9zdDox',
    databaseId: 1,
    title: 'Hello World',
    slug: 'hello-world',
    date: '2026-01-15T10:00:00',
    excerpt: '<p>An &amp; introduction to the blog.</p>',
    content: '<p>Body</p>',
    featuredImage: { node: { sourceUrl: 'https://cdn.example.com/a.jpg', altText: '' } },
    author: { node: { name: 'Ada Lovelace' } },
    categories: { nodes: [{ id: 'c1', databaseId: 2, name: 'News', slug: 'news' }] },
    tags: { nodes: [{ name: 'intro', slug: 'intro' }] },
} as unknown as WPPost;

describe('site URL helpers', () => {
    test('uses NEXT_PUBLIC_SITE_URL and strips trailing slashes', () => {
        assert.equal(getSiteUrl(), SITE);
    });

    test('builds absolute URLs from site-relative paths', () => {
        assert.equal(absoluteUrl('/'), SITE);
        assert.equal(absoluteUrl('/hello-world'), `${SITE}/hello-world`);
        assert.equal(absoluteUrl('hello-world'), `${SITE}/hello-world`);
    });
});

describe('text helpers', () => {
    test('strips tags and decodes common entities', () => {
        assert.equal(toPlainText('<p>Tom &amp; Jerry</p>'), 'Tom & Jerry');
        assert.equal(toPlainText('<b>a</b>  <i>b</i>'), 'a b');
        assert.equal(toPlainText(undefined), '');
    });

    test('clamps long descriptions on a word boundary', () => {
        const long = `${'word '.repeat(60)}end`;
        const clamped = clampDescription(long, 50);
        assert.ok(clamped.length <= 51, `got length ${clamped.length}`);
        assert.ok(clamped.endsWith('…'));
        assert.ok(!clamped.includes('  '));
    });

    test('leaves short descriptions untouched', () => {
        assert.equal(clampDescription('Short text.'), 'Short text.');
    });
});

describe('buildBreadcrumbSchema', () => {
    test('emits positioned, absolute list items', () => {
        const schema = buildBreadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'News', path: '/category/news' },
        ]);

        assert.equal(schema['@type'], 'BreadcrumbList');
        const items = schema.itemListElement as Record<string, unknown>[];
        assert.equal(items.length, 2);
        assert.equal(items[0].position, 1);
        assert.equal(items[0].item, SITE);
        assert.equal(items[1].position, 2);
        assert.equal(items[1].item, `${SITE}/category/news`);
    });
});

describe('buildArticleSchema', () => {
    test('includes the fields Google requires for article rich results', () => {
        const schema = buildArticleSchema(post, config);

        assert.equal(schema['@type'], 'BlogPosting');
        assert.equal(schema.headline, 'Hello World');
        assert.equal(schema.url, `${SITE}/hello-world`);
        assert.equal(schema.datePublished, '2026-01-15T10:00:00');
        assert.deepEqual(schema.author, { '@type': 'Person', name: 'Ada Lovelace' });
        assert.deepEqual(schema.image, {
            '@type': 'ImageObject',
            url: 'https://cdn.example.com/a.jpg',
        });
        assert.equal(schema.description, 'An & introduction to the blog.');
        assert.equal(schema.articleSection, 'News');
        assert.equal(schema.keywords, 'intro');
    });

    test('falls back to the organization as author', () => {
        const anonymous = { ...post, author: undefined } as unknown as WPPost;
        const schema = buildArticleSchema(anonymous, config);
        assert.deepEqual(schema.author, { '@id': `${SITE}/#organization` });
    });
});

describe('buildSiteSchema', () => {
    test('emits a linked Organization + WebSite graph', () => {
        const schema = buildSiteSchema(config);
        const graph = schema['@graph'] as Record<string, unknown>[];

        assert.equal(schema['@context'], 'https://schema.org');
        assert.equal(graph.length, 2);

        const [organization, website] = graph;
        assert.equal(organization['@id'], `${SITE}/#organization`);
        // Only well-formed social URLs belong in sameAs.
        assert.deepEqual(organization.sameAs, ['https://twitter.com/example']);
        assert.deepEqual(organization.logo, {
            '@type': 'ImageObject',
            url: `${SITE}/logo.png`,
        });

        assert.equal(website['@type'], 'WebSite');
        assert.deepEqual(website.publisher, { '@id': `${SITE}/#organization` });

        // The SearchAction must target a route that actually exists (/search).
        const action = website.potentialAction as Record<string, unknown>;
        const target = action.target as Record<string, unknown>;
        assert.equal(target.urlTemplate, `${SITE}/search?q={search_term_string}`);
    });
});

describe('toPlainText entity decoding', () => {
    test('decodes each entity exactly once', () => {
        // Regression (CodeQL "Double escaping or unescaping"): chained
        // .replace() calls turned "&amp;lt;" into "<" because the output of the
        // &amp; pass was re-examined by the &lt; pass.
        assert.equal(toPlainText('&amp;lt;'), '&lt;');
        assert.equal(toPlainText('&amp;amp;'), '&amp;');
        assert.equal(toPlainText('&amp;quot;'), '&quot;');
    });

    test('still decodes ordinary entities', () => {
        assert.equal(toPlainText('Tom &amp; Jerry'), 'Tom & Jerry');
        assert.equal(toPlainText('&lt;b&gt;'), '<b>');
        assert.equal(toPlainText('a&nbsp;b'), 'a b');
        assert.equal(toPlainText('it&#8217;s'), 'it\u2019s');
        assert.equal(toPlainText('&hellip;'), '\u2026');
    });

    test('leaves unknown entities untouched', () => {
        assert.equal(toPlainText('&copy;'), '&copy;');
    });
});

describe('description and breadcrumb entity handling', () => {
    test('clampDescription decodes once when given raw HTML', () => {
        // buildArticleSchema used to call toPlainText AND clampDescription, and
        // clampDescription decodes internally — so nested entities were
        // unescaped twice and "&amp;lt;" collapsed to a literal "<".
        assert.equal(
            clampDescription('<p>An &amp; intro, with &amp;lt; kept escaped.</p>'),
            'An & intro, with &lt; kept escaped.'
        );
    });

    test('article description is decoded exactly once end to end', () => {
        const schema = buildArticleSchema(
            {
                title: 'T', slug: 't', date: '2026-01-01T00:00:00',
                excerpt: '<p>&amp;lt; stays escaped</p>',
            } as never,
            { siteName: 'S' } as never
        ) as Record<string, string>;
        assert.equal(schema.description, '&lt; stays escaped');
    });

    test('breadcrumb names are decoded for display', () => {
        const schema = buildBreadcrumbSchema([
            { name: 'Tom &amp; Jerry', path: '/tom' },
        ]) as { itemListElement: { name: string }[] };
        assert.equal(schema.itemListElement[0].name, 'Tom & Jerry');
    });
});

describe('toPlainText tag removal', () => {
    // The entity tests above were written while debugging a double-unescaping
    // bug, and they cover that thoroughly. They only ever passed <p>, <b> and
    // <i> through the stripping half, which is how a <[^>]*> regex survived
    // here while the same regex was being replaced elsewhere in the project.
    test('a script body is not description text', () => {
        const html = '<script>var apiKey = "secret-123";</script><p>The real opening line.</p>';
        assert.equal(toPlainText(html), 'The real opening line.');
    });

    test('a style block is not description text', () => {
        const html = '<style>.hero{background:url(x)}</style><p>Real text.</p>';
        assert.equal(toPlainText(html), 'Real text.');
    });

    test('an attribute containing > does not leak its tail', () => {
        assert.equal(toPlainText('<a title="a > b">link</a> and more'), 'link and more');
    });

    test('adjacent blocks keep a word boundary', () => {
        assert.equal(toPlainText('<p>one</p><p>two</p>'), 'one two');
        assert.equal(toPlainText('<li>a</li><li>b</li>'), 'a b');
    });

    test('a meta description built from a post with an embed stays readable', () => {
        const content = '<script src="x"></script><script>window.cfg={id:42};</script>'
            + '<p>Headless WordPress means the editor stays where authors know it.</p>';
        assert.equal(
            clampDescription(content, 160),
            'Headless WordPress means the editor stays where authors know it.'
        );
    });
});
