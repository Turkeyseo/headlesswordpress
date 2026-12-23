import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { addHeadingIds, extractTableOfContents, generateSlug } from '../src/lib/utils.ts';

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
