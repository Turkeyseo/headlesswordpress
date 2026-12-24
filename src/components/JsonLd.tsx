import type { JsonLd as JsonLdNode } from '@/lib/seo';

interface JsonLdProps {
    /** One schema.org node, or several to emit side by side. */
    schema: JsonLdNode | JsonLdNode[];
}

/**
 * Render schema.org JSON-LD into the document.
 *
 * `JSON.stringify` output is injected via `dangerouslySetInnerHTML` because a
 * script body must not be JSX-escaped (`&quot;` would make it invalid JSON).
 * The `<` escape prevents a string value from closing the script tag early,
 * which is the one injection vector this pattern has.
 */
export default function JsonLd({ schema }: JsonLdProps) {
    const nodes = Array.isArray(schema) ? schema : [schema];

    return (
        <>
            {nodes.map((node, index) => (
                <script
                    key={index}
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{
                        __html: JSON.stringify(node).replace(/</g, '\\u003c'),
                    }}
                />
            ))}
        </>
    );
}
