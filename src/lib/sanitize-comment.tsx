import parse, {
    domToReact,
    Element,
    type DOMNode,
    type HTMLReactParserOptions,
} from 'html-react-parser';
import { createElement, type ReactNode } from 'react';
import { ALLOWED_TAGS, DROP_ENTIRELY, filterAttributes } from './sanitize-comment-policy';

/**
 * Turn a comment's HTML into React nodes, keeping a small formatting subset and
 * dropping everything else.
 *
 * Why this exists: comment content was injected with `dangerouslySetInnerHTML`.
 * A comment is visitor-supplied, and it arrives in the server-rendered HTML
 * document rather than through client-side innerHTML, so a `<script>` tag in it
 * EXECUTES -- the usual "innerHTML does not run scripts" intuition does not
 * apply to SSR. Measured in a browser against a mock returning a hostile
 * comment: both `<script>` and `<img onerror>` ran.
 *
 * WordPress normally sanitises comments with kses on the way in, so an ordinary
 * install would not serve that. But a headless front end should not depend on
 * the CMS for whether code runs on ITS origin: a plugin storing raw content, an
 * author with `unfiltered_html`, or a compromised WordPress all defeat it, and
 * the manager's session lives on this origin. The cookie is httpOnly, so it
 * cannot be read, but script on the origin can act as a signed-in administrator.
 *
 * Post and page CONTENT is deliberately not run through this: it is written by
 * the site's own editors, who are entitled to embed an iframe or a shortcode's
 * markup. The distinction is who wrote it, not where it renders.
 */

export function sanitizeCommentHtml(html: string): ReactNode {
    let key = 0;
    const options: HTMLReactParserOptions = {
        replace(node) {
            if (!(node instanceof Element)) return undefined;
            const name = node.name.toLowerCase();
            if (DROP_ENTIRELY.has(name)) return <></>;
            const children = (node.children ?? []) as DOMNode[];
            if (!ALLOWED_TAGS.has(name)) {
                // Keep the text, lose the tag: a comment wrapped in <div> or <h1>
                // still reads, and an unknown tag is not worth guessing about.
                return <>{domToReact(children, options)}</>;
            }
            return createElement(
                name,
                { ...filterAttributes(name, node.attribs ?? {}), key: `c${key++}` },
                name === 'br' ? undefined : domToReact(children, options),
            );
        },
    };
    return parse(html, options);
}
