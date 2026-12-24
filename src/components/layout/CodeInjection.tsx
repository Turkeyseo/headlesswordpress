'use client';

import { useEffect } from 'react';

interface CodeInjectionProps {
    /** Raw HTML saved by an authenticated admin in the manager. */
    html: string;
    /** Which document region the snippet belongs to. */
    target: 'head' | 'body';
}

/**
 * Insert an operator-supplied HTML snippet into the document.
 *
 * Why this is a client component rather than raw markup in the layout:
 *
 *  - `<div dangerouslySetInnerHTML>` inside `<head>` is invalid HTML; browsers
 *    relocate it into the body, which breaks verification `<meta>` tags.
 *  - Markup assigned through `innerHTML` never executes its `<script>` tags, so
 *    pixels and tag managers pasted into the box would silently do nothing.
 *
 * Each node is therefore re-created with `document.createElement` so scripts
 * actually run, and everything is removed again on unmount so navigation does
 * not stack duplicates.
 *
 * Trust model: this content comes from the authenticated manager only — the
 * same arrangement as WordPress's own custom-code boxes. It is never sourced
 * from visitors or from the upstream WordPress content API.
 */
/**
 * A runnable copy of a parsed <script>, attributes and all.
 *
 * Markup assigned through innerHTML carries its scripts already marked as
 * started, so they never execute. Rebuilding the element clears that.
 */
function reviveScript(original: HTMLScriptElement): HTMLScriptElement {
    const script = document.createElement('script');
    for (const attr of Array.from(original.attributes)) {
        script.setAttribute(attr.name, attr.value);
    }
    script.textContent = original.textContent;
    return script;
}

export default function CodeInjection({ html, target }: CodeInjectionProps) {
    useEffect(() => {
        if (!html?.trim()) return;

        const root = target === 'head' ? document.head : document.body;
        const template = document.createElement('template');
        template.innerHTML = html;

        const inserted: Node[] = [];

        for (const node of Array.from(template.content.childNodes)) {
            if (node.nodeName === 'SCRIPT') {
                root.appendChild(reviveScript(node as HTMLScriptElement));
                inserted.push(root.lastChild as Node);
            } else {
                const clone = node.cloneNode(true);
                root.appendChild(clone);
                inserted.push(clone);
                // A script nested inside a wrapper used to be cloned along with
                // its parent and then sit there inert: the whole point of this
                // component is that a snippet pasted into the box runs, and
                // `<div><script>...</script></div>` or a wrapped tag-manager
                // snippet silently did nothing. Measured before the fix: a
                // top-level script ran, the same script inside a div did not, and
                // nothing reported it, because the markup itself was inserted.
                //
                // The clone is already in the document here, so replacing a
                // parsed script with a fresh element connects it and the browser
                // runs it. Scripts parsed from markup never run, however they are
                // inserted; only ones built with createElement do.
                if (clone instanceof Element) {
                    for (const original of Array.from(clone.querySelectorAll('script'))) {
                        original.replaceWith(reviveScript(original));
                    }
                }
            }
        }

        return () => {
            for (const node of inserted) {
                if (node.parentNode) node.parentNode.removeChild(node);
            }
        };
    }, [html, target]);

    return null;
}
