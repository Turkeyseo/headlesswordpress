#!/usr/bin/env node
/**
 * WCAG AA contrast check over rendered pages.
 *
 * Why this exists alongside Lighthouse: during the December 2026 review,
 * Lighthouse scored the install wizard 91 and reported three contrast failures.
 * This script, run against the same page, found four more that axe had not
 * reported -- the wizard's step indicator and its labels. A score is not a
 * guarantee that nothing is wrong, so the stricter check is kept reproducible.
 *
 * It is deliberately not part of `npm test`: the suite runs on `node --test`
 * with no dependencies, and this needs a browser and a running server.
 *
 *   npm run build && npm start &
 *   node scripts/check-contrast.mjs http://localhost:3000/install
 *
 * Exits non-zero if any text fails, so it can gate a deploy if you want it to.
 *
 * What it measures: every element with its own text, its computed colour
 * against the nearest ancestor that actually paints a background, at the AA
 * thresholds -- 3:1 for large text (>=24px, or >=18.66px and bold), 4.5:1
 * otherwise. It does not check images, borders or focus rings.
 */

const urls = process.argv.slice(2);
if (urls.length === 0) {
    console.error('usage: node scripts/check-contrast.mjs <url> [url...]');
    process.exit(2);
}

let chromium;
try {
    // Resolved through createRequire rather than a bare import so a globally
    // installed Playwright is found too: ESM resolution ignores NODE_PATH and
    // the global module directory, CommonJS resolution does not.
    const { createRequire } = await import('node:module');
    const require = createRequire(import.meta.url);
    ({ chromium } = require('playwright'));
} catch {
    console.error('This check needs Playwright and a browser:\n');
    console.error('  npm i --no-save playwright && npx playwright install chromium\n');
    console.error('It is intentionally not a dependency of this project.');
    process.exit(2);
}

/** Relative luminance, per WCAG 2.1. */
function luminance([r, g, b]) {
    const channel = (v) => {
        v /= 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(fg, bg) {
    const a = luminance(fg);
    const b = luminance(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const browser = await chromium.launch();
let failures = 0;

for (const url of urls) {
    const page = await browser.newPage();
    try {
        await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    } catch (error) {
        console.error(`${url}\n  could not be loaded: ${error.message}`);
        failures += 1;
        await page.close();
        continue;
    }

    const nodes = await page.evaluate(() => {
        // Keep the alpha. Reading rgba(0, 212, 123, 0.1) as an opaque colour
        // made a 10% tint of the text's own colour look like the text's own
        // colour, and the checker reported 1.00:1 on a badge that is in fact
        // bright green on near-black. A tool that invents failures is worse
        // than no tool.
        const parse = (value) => {
            const m = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
            return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])] : null;
        };

        const over = (fg, bg) => {
            const a = fg[3];
            return [
                Math.round(fg[0] * a + bg[0] * (1 - a)),
                Math.round(fg[1] * a + bg[1] * (1 - a)),
                Math.round(fg[2] * a + bg[2] * (1 - a)),
                1,
            ];
        };

        // Collect every translucent layer up to the first opaque one, then
        // composite them back down, so text on a tint sits on the colour a
        // reader actually sees.
        const backgroundOf = (el) => {
            const layers = [];
            for (let n = el; n; n = n.parentElement) {
                const rgba = parse(getComputedStyle(n).backgroundColor);
                if (!rgba || rgba[3] === 0) continue;
                layers.push(rgba);
                if (rgba[3] === 1) break;
            }
            let base = layers.length && layers[layers.length - 1][3] === 1
                ? layers.pop()
                : [255, 255, 255, 1];
            while (layers.length) base = over(layers.pop(), base);
            return base;
        };
        const out = [];
        for (const el of document.querySelectorAll('*')) {
            const text = [...el.childNodes]
                .filter((n) => n.nodeType === 3 && n.textContent.trim())
                .map((n) => n.textContent.trim())
                .join(' ');
            if (!text) continue;
            const style = getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden') continue;
            if (!el.getClientRects().length) continue;
            out.push({
                text: text.slice(0, 50),
                selector: el.tagName.toLowerCase() + (el.className ? `.${String(el.className).split(/\s+/)[0]}` : ''),
                fg: parse(style.color),
                // The text colour's own alpha is composited in the checker below.
                bg: backgroundOf(el),
                size: parseFloat(style.fontSize),
                weight: Number(style.fontWeight) || 400,
            });
        }
        return out;
    });

    // Translucent text is composited over its background for the same reason the
    // background layers are: colour(0.6) on white reads lighter than colour.
    const composite = (fg, bg) => {
        const a = fg[3] === undefined ? 1 : fg[3];
        if (a === 1) return fg;
        return [
            Math.round(fg[0] * a + bg[0] * (1 - a)),
            Math.round(fg[1] * a + bg[1] * (1 - a)),
            Math.round(fg[2] * a + bg[2] * (1 - a)),
        ];
    };

    const bad = [];
    for (const node of nodes) {
        if (!node.fg || !node.bg) continue;
        const large = node.size >= 24 || (node.size >= 18.66 && node.weight >= 700);
        const required = large ? 3 : 4.5;
        const ratio = contrast(composite(node.fg, node.bg), node.bg);
        if (ratio < required) bad.push({ ...node, ratio, required });
    }

    if (bad.length === 0) {
        console.log(`PASS  ${url}  (${nodes.length} text nodes)`);
    } else {
        console.log(`FAIL  ${url}  (${bad.length} of ${nodes.length} text nodes)`);
        for (const b of bad) {
            console.log(`        ${b.ratio.toFixed(2)}:1 needs ${b.required}  ${b.selector}  "${b.text}"`);
        }
        failures += bad.length;
    }
    await page.close();
}

await browser.close();
process.exit(failures > 0 ? 1 : 0);
