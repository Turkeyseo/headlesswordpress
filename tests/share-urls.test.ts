/**
 * getShareUrls was written, complete and exported, and used by nothing, while
 * the manager edited a `share` label for buttons that did not exist. These
 * cover the builder itself; the row that uses it is verified on a built site
 * (see the commit): four links, correct hosts, each carrying the page's own
 * absolute URL, and rel="noopener noreferrer nofollow" on every one.
 */
import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { getShareUrls } from '../src/lib/utils.ts';

const URL_ = 'https://example.com/a-post';
const TITLE = 'Bir Başlık & "alıntı"';

/**
 * The absolute URLs a share link actually carries in its parameters.
 *
 * These assertions used `decoded.includes(URL_)`, which asked only whether the
 * page URL appeared somewhere in the text. That passes for
 * `https://example.com/a-post-evil` too, so it could not tell "carries our page"
 * from "carries something that starts like it". Parsing the link and comparing
 * whole tokens asks the question the test meant to ask. Three services put the
 * URL in a parameter of its own and WhatsApp appends it to the message, so each
 * value is split on whitespace before the comparison.
 */
function urlsCarriedBy(shareUrl: string): string[] {
    const found: string[] = [];
    for (const value of new URL(shareUrl).searchParams.values()) {
        for (const token of value.split(/\s+/)) {
            if (token.startsWith('https://') || token.startsWith('http://')) found.push(token);
        }
    }
    return found;
}

describe('getShareUrls', () => {
    test('points at the expected services', () => {
        const u = getShareUrls(URL_, TITLE);
        assert.ok(u.twitter.startsWith('https://twitter.com/intent/tweet'));
        assert.ok(u.facebook.startsWith('https://www.facebook.com/sharer/sharer.php'));
        assert.ok(u.linkedin.startsWith('https://www.linkedin.com/sharing/share-offsite/'));
        assert.ok(u.whatsapp.startsWith('https://wa.me/'));
    });

    test('escapes the URL and the title, so a title with & or a quote survives', () => {
        const u = getShareUrls(URL_, TITLE);
        for (const value of Object.values(u)) {
            // The page URL must arrive intact at the far end.
            assert.ok(urlsCarriedBy(value).some((u) => u === URL_), `${value} lost the page URL`);
            // And nothing may break out of the query string.
            assert.ok(!/[?&][a-z_]+=[^&]*[ "<>]/i.test(value), `${value} carries a raw delimiter`);
        }
        assert.ok(getShareUrls(URL_, TITLE).twitter.includes(encodeURIComponent(TITLE)));
    });

    test('every service gets the same page', () => {
        const u = getShareUrls(URL_, TITLE);
        const count = Object.values(u).filter((v) => urlsCarriedBy(v).some((x) => x === URL_)).length;
        assert.equal(count, 4, 'a service was handed a different URL');
    });
});

describe('the share-link assertions themselves', () => {
    test('a near-miss URL is not accepted as our page', () => {
        // The substring check these tests used to make would have passed here:
        // `...a-post-evil` contains `...a-post`. Whole-token comparison does not.
        const sneaky = `https://wa.me/?text=${encodeURIComponent(`Baslik ${URL_}-evil`)}`;
        assert.equal(urlsCarriedBy(sneaky).some((u) => u === URL_), false);
        assert.deepEqual(urlsCarriedBy(sneaky), [`${URL_}-evil`]);
    });

    test('it finds the URL whether it is the whole value or the tail of a message', () => {
        assert.deepEqual(urlsCarriedBy(`https://x.test/?u=${encodeURIComponent(URL_)}`), [URL_]);
        assert.deepEqual(
            urlsCarriedBy(`https://wa.me/?text=${encodeURIComponent(`Baslik ${URL_}`)}`),
            [URL_]
        );
    });
});
