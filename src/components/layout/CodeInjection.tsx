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
export default function CodeInjection({ html, target }: CodeInjectionProps) {
    useEffect(() => {
        if (!html?.trim()) return;

        const root = target === 'head' ? document.head : document.body;
        const template = document.createElement('template');
        template.innerHTML = html;

        const inserted: Node[] = [];

        for (const node of Array.from(template.content.childNodes)) {
            if (node.nodeName === 'SCRIPT') {
                // Re-create the element so the browser executes it.
                const original = node as HTMLScriptElement;
                const script = document.createElement('script');
                for (const attr of Array.from(original.attributes)) {
                    script.setAttribute(attr.name, attr.value);
                }
                script.textContent = original.textContent;
                root.appendChild(script);
                inserted.push(script);
            } else {
                const clone = node.cloneNode(true);
                root.appendChild(clone);
                inserted.push(clone);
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
