import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { addHeadingIds, extractTableOfContents, generateSlug, stripHtml } from '../src/lib/utils.ts';

/** What the page does: assign ids, then read the contents back out. */
const process = (html: string) => {
    const withIds = addHeadingIds(html);
    return { withIds, toc: extractTableOfContents(withIds) };
};

describe('generateSlug', () => {
    test('keeps non-Latin scripts instead of erasing them', () => {
        // These all slugged to '' or '-' before, so every heading on a
        // non-Latin page shared one id.
        assert.equal(generateSlug('Заголовок'), 'заголовок');
        assert.equal(generateSlug('标题测试'), '标题测试');
        assert.notEqual(generateSlug('العنوان'), '');
    });

    test('folds Latin diacritics rather than dropping the letters', () => {
        assert.equal(generateSlug('Başlık Örneği'), 'baslik-ornegi');
        assert.equal(generateSlug('Über Café'), 'uber-cafe');
    });

    test('still behaves for plain English', () => {
        assert.equal(generateSlug('Hello World'), 'hello-world');
        assert.equal(generateSlug('  Spaced  Out  '), 'spaced-out');
    });
});

describe('heading ids and the contents list', () => {
    test('handles a heading containing inline markup', () => {
        // `[^<]+` used to skip these: no id, and absent from the contents.
        const { withIds, toc } = process('<h2>Some <strong>bold</strong> text</h2>');
        assert.match(withIds, /id="some-bold-text"/);
        assert.deepEqual(toc, [{ id: 'some-bold-text', text: 'Some bold text', level: 2 }]);
    });

    test('keeps an id the content already carried, and links to that one', () => {
        const { withIds, toc } = process('<h2 id="kept-id">Already Tagged</h2>');
        assert.match(withIds, /id="kept-id"/);
        assert.equal(toc[0].id, 'kept-id', 'the contents must point at the id in the markup');
    });

    test('never emits an empty or duplicated id', () => {
        const { withIds, toc } = process(
            '<h2>العنوان</h2><h3>عنوان ثانٍ</h3><h2>Same</h2><h2>Same</h2><h2>🎉</h2>'
        );
        const ids = [...withIds.matchAll(/id="([^"]*)"/g)].map((m) => m[1]);
        assert.equal(ids.length, 5);
        assert.ok(!ids.includes(''), `empty id emitted: ${JSON.stringify(ids)}`);
        assert.equal(new Set(ids).size, ids.length, `duplicate ids: ${JSON.stringify(ids)}`);
        assert.equal(toc.length, 5);
        assert.deepEqual(toc.map((t) => t.id), ids);
    });

    test('reads the heading level', () => {
        const { toc } = process('<h2>A</h2><h3>B</h3><h4>C</h4>');
        assert.deepEqual(toc.map((t) => t.level), [2, 3, 4]);
    });

    test('ignores h1 and h5', () => {
        const { toc } = process('<h1>No</h1><h5>No</h5><h2>Yes</h2>');
        assert.deepEqual(toc.map((t) => t.text), ['Yes']);
    });
});

/**
 * `stripHtml` and the heading text helper both reduce HTML to plain text for a
 * JSX text child. Their output is allowed to contain `<` that came from an
 * entity, because a heading reading "5 &lt; 10" should read "5 < 10"; what it
 * must not contain is markup that survived the strip. One `replace` pass is not
 * enough for that, so these pin both the splice case and the unterminated tag.
 */
const hasMarkup = (s: string) => /<\s*[a-z/!]/i.test(s);

describe('plain-text reduction', () => {
    test('stripHtml drops ordinary tags, scripts and styles', () => {
        assert.equal(stripHtml('<p>Hello <b>there</b></p>'), 'Hello there');
        assert.equal(stripHtml('<script>alert(1)</script>Text'), 'Text');
        assert.equal(stripHtml('<style>a{}</style>Text'), 'Text');
    });

    test('stripHtml drops an unterminated trailing tag', () => {
        const out = stripHtml('Text <img src=x onerror=alert(1)');
        assert.equal(out, 'Text');
        assert.ok(!hasMarkup(out), `markup survived: ${JSON.stringify(out)}`);
    });

    test('stripHtml leaves no markup when a pass splices a new tag', () => {
        const out = stripHtml('<scr<x>ipt>alert(1)</script>');
        assert.ok(!hasMarkup(out), `markup survived: ${JSON.stringify(out)}`);
    });

    test('stripHtml leaves no markup when removing a script splices one', () => {
        // Dropping the inner <script>...</script> rejoins the text either side
        // of it, which is how a single-pass strip hands back a live tag.
        for (const input of [
            '<scr<script>x</script>ipt>alert(1)',
            '<scri<script>alert(1)</script>pt>',
            '<sty<style>x</style>le>body{}</style>',
            '<<script>script>alert(1)</script>',
            '<script <script>>alert(1)</script>',
        ]) {
            const out = stripHtml(input);
            assert.ok(
                !/<\s*(?:script|style)/i.test(out),
                `script or style survived ${JSON.stringify(input)}: ${JSON.stringify(out)}`
            );
        }
    });

    test('stripHtml is case-insensitive about script tags', () => {
        assert.equal(stripHtml('<SCRIPT>alert(1)</SCRIPT>'), '');
    });

    test('stripHtml honours a tag carrying angle brackets in an attribute', () => {
        // The first `>` is inside a quoted value, so it does not end the tag.
        // Every `<[^>]*>` variant cuts the tag short here and leaks `"> d`.
        assert.equal(stripHtml('a <b c="<script>"> d'), 'a d');
        assert.equal(stripHtml('<a title="a > b">link</a>'), 'link');
    });

    test('stripHtml drops comments and opaque element contents', () => {
        // No separator for a comment: a browser renders `a<!-- c -->b` as "ab".
        assert.equal(stripHtml('a<!-- <script>x</script> -->b'), 'ab');
        assert.equal(stripHtml('<noscript>hidden</noscript>shown'), 'shown');
        assert.equal(stripHtml('<template>t</template>shown'), 'shown');
    });

    test('stripHtml separates block content instead of running words together', () => {
        assert.equal(stripHtml('<p>one</p><p>two</p>'), 'one two');
    });

    test('heading text drops an unterminated tag', () => {
        const { toc } = process('<h2>Hi <img src=x onerror=alert(1)</h2>');
        assert.equal(toc[0].text, 'Hi');
        assert.ok(!hasMarkup(toc[0].text), `markup survived: ${JSON.stringify(toc[0].text)}`);
    });

    test('heading text leaves no markup when a pass splices a new tag', () => {
        const { toc } = process('<h2><scr<x>ipt>alert(1)</h2>');
        assert.ok(!hasMarkup(toc[0].text), `markup survived: ${JSON.stringify(toc[0].text)}`);
    });

    test('heading text keeps comparison signs written as entities', () => {
        const { toc } = process('<h2>5 &lt; 10 and 20 &gt; 3</h2>');
        assert.equal(toc[0].text, '5 < 10 and 20 > 3');
    });
});
