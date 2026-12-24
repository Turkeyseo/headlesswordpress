import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVideoEmbed, isPlayableMediaUrl } from '../src/lib/video-embed.ts';

test('the substring check this replaces let a foreign host through', () => {
    // `'https://evil.example/?youtube.com'.includes('youtube.com')` is true, and
    // the old code put exactly that into an iframe src.
    assert.equal(parseVideoEmbed('https://evil.example/?youtube.com'), null);
    assert.equal(parseVideoEmbed('https://evil.example/youtube.com/watch?v=abcdefghijk'), null);
    assert.equal(parseVideoEmbed('https://youtube.com.evil.example/watch?v=abcdefghijk'), null);
    assert.equal(parseVideoEmbed('https://notvimeo.com/123456'), null);
    assert.equal(parseVideoEmbed('https://evil.example/#vimeo.com/123456'), null);
});

test('a real YouTube watch link embeds', () => {
    assert.deepEqual(parseVideoEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), {
        provider: 'youtube',
        embedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
    });
});

test('the short, embed, shorts, live and mobile forms all work', () => {
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ';
    for (const u of [
        'https://youtu.be/dQw4w9WgXcQ',
        'https://www.youtube.com/embed/dQw4w9WgXcQ',
        'https://www.youtube.com/shorts/dQw4w9WgXcQ',
        'https://www.youtube.com/live/dQw4w9WgXcQ',
        'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
        'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    ]) {
        assert.equal(parseVideoEmbed(u)?.embedUrl, expected, u);
    }
});

test('a timestamp survives instead of corrupting the id', () => {
    // The old string replacement turned watch?v=X&t=30 into embed/X&t=30, where
    // the id ran straight into the query string.
    assert.equal(
        parseVideoEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30')?.embedUrl,
        'https://www.youtube.com/embed/dQw4w9WgXcQ?start=30'
    );
    assert.equal(
        parseVideoEmbed('https://youtu.be/dQw4w9WgXcQ?t=1m30s')?.embedUrl,
        'https://www.youtube.com/embed/dQw4w9WgXcQ?start=90'
    );
    assert.equal(
        parseVideoEmbed('https://youtu.be/dQw4w9WgXcQ?t=1h2m3s')?.embedUrl,
        'https://www.youtube.com/embed/dQw4w9WgXcQ?start=3723'
    );
});

test('a nonsense timestamp is dropped, not embedded', () => {
    assert.equal(
        parseVideoEmbed('https://youtu.be/dQw4w9WgXcQ?t=abc')?.embedUrl,
        'https://www.youtube.com/embed/dQw4w9WgXcQ'
    );
});

test('Vimeo links embed, including a channel path', () => {
    assert.deepEqual(parseVideoEmbed('https://vimeo.com/123456789'), {
        provider: 'vimeo',
        embedUrl: 'https://player.vimeo.com/video/123456789',
    });
    assert.equal(
        parseVideoEmbed('https://vimeo.com/channels/staffpicks/123456789')?.embedUrl,
        'https://player.vimeo.com/video/123456789'
    );
    assert.equal(
        parseVideoEmbed('https://player.vimeo.com/video/123456789')?.embedUrl,
        'https://player.vimeo.com/video/123456789'
    );
});

test('only http and https reach an iframe', () => {
    assert.equal(parseVideoEmbed('javascript:alert(1)'), null);
    assert.equal(parseVideoEmbed('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(parseVideoEmbed('file:///etc/passwd'), null);
    // A scheme-shaped string that happens to name the host is still refused.
    assert.equal(parseVideoEmbed('javascript:void("youtube.com")'), null);
});

test('a link with no usable id is refused rather than guessed at', () => {
    assert.equal(parseVideoEmbed('https://www.youtube.com/'), null);
    assert.equal(parseVideoEmbed('https://www.youtube.com/watch'), null);
    assert.equal(parseVideoEmbed('https://www.youtube.com/watch?v='), null);
    assert.equal(parseVideoEmbed('https://www.youtube.com/watch?v=no/slashes'), null);
    assert.equal(parseVideoEmbed('https://vimeo.com/notanumber'), null);
    assert.equal(parseVideoEmbed('https://youtu.be/'), null);
});

test('values that are not strings are refused without throwing', () => {
    for (const v of [undefined, null, 42, {}, [], true]) {
        assert.equal(parseVideoEmbed(v), null);
    }
    assert.equal(parseVideoEmbed(''), null);
    assert.equal(parseVideoEmbed('   '), null);
    assert.equal(parseVideoEmbed('not a url at all'), null);
});

test('surrounding whitespace in a pasted link is tolerated', () => {
    assert.equal(
        parseVideoEmbed('  https://youtu.be/dQw4w9WgXcQ  ')?.embedUrl,
        'https://www.youtube.com/embed/dQw4w9WgXcQ'
    );
});

test('only http and https may become a <video> src', () => {
    assert.equal(isPlayableMediaUrl('https://example.com/clip.mp4'), true);
    assert.equal(isPlayableMediaUrl('http://example.com/clip.webm'), true);
    // A CDN URL with no file extension is legitimate and must not be refused.
    assert.equal(isPlayableMediaUrl('https://cdn.example.com/stream/abc123'), true);
    assert.equal(isPlayableMediaUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isPlayableMediaUrl('javascript:alert(1)'), false);
    assert.equal(isPlayableMediaUrl('file:///etc/passwd'), false);
    assert.equal(isPlayableMediaUrl('/relative/clip.mp4'), false);
    assert.equal(isPlayableMediaUrl(''), false);
    assert.equal(isPlayableMediaUrl(undefined), false);
    assert.equal(isPlayableMediaUrl(42), false);
});
