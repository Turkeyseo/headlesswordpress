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
            const decoded = decodeURIComponent(value);
            assert.ok(decoded.includes(URL_), `${value} lost the page URL`);
            // And nothing may break out of the query string.
            assert.ok(!/[?&][a-z_]+=[^&]*[ "<>]/i.test(value), `${value} carries a raw delimiter`);
        }
        assert.ok(getShareUrls(URL_, TITLE).twitter.includes(encodeURIComponent(TITLE)));
    });

    test('every service gets the same page', () => {
        const u = getShareUrls(URL_, TITLE);
        const count = Object.values(u).filter((v) => decodeURIComponent(v).includes(URL_)).length;
        assert.equal(count, 4, 'a service was handed a different URL');
    });
});
