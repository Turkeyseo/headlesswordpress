/**
 * Arrange a flat list of comments into the conversation it actually is.
 *
 * The comment query asks WordPress for `parentId` on every comment, and has from
 * the start -- it is in the fragment, in the type and in the payload of every post
 * page. Nothing read it: the list rendered in date order, flat, so a reply sat
 * wherever it fell chronologically instead of under the comment it answered.
 *
 * Measured on a post with two top-level comments and three replies: the second
 * reply to the first comment appeared *below* the second comment, reading as
 * though it answered that one. The conversation was legible only by accident.
 */

export interface CommentLike {
    id: string;
    parentId?: string | null;
}

export interface ThreadedComment<T extends CommentLike> {
    comment: T;
    /** Replies to this comment, in the order they arrived. */
    replies: ThreadedComment<T>[];
    /** 0 for a top-level comment; capped by `maxDepth`. */
    depth: number;
}

/**
 * Build the reply tree.
 *
 * Two rules keep this safe on data WordPress can genuinely return:
 *
 *  - A comment whose parent is missing from the list is treated as top-level
 *    rather than dropped. The query takes the first 100 comments, so a reply can
 *    easily arrive without its parent; losing it would hide what someone wrote.
 *  - A parent chain that loops (or is deeper than `maxDepth`) stops nesting and
 *    continues at the cap, so a cycle cannot hang the render or indent a thread
 *    off the side of the page.
 */
export function buildCommentTree<T extends CommentLike>(
    comments: readonly T[],
    maxDepth = 4,
): ThreadedComment<T>[] {
    const nodes = new Map<string, ThreadedComment<T>>();
    for (const comment of comments) {
        nodes.set(comment.id, { comment, replies: [], depth: 0 });
    }

    const roots: ThreadedComment<T>[] = [];
    for (const comment of comments) {
        const node = nodes.get(comment.id);
        if (!node) continue;
        const parentId = comment.parentId;
        const parent = parentId ? nodes.get(parentId) : undefined;
        // Its own parent, a parent that is not here, or a loop back to itself
        // through the chain: treat as top-level.
        if (!parent || parent === node || descendsFrom(parent, node, nodes)) {
            roots.push(node);
        } else {
            parent.replies.push(node);
        }
    }

    // Depth is assigned by walking down, so it reflects the tree that was built
    // rather than the parentId chain, and the cap flattens anything past it.
    const assign = (node: ThreadedComment<T>, depth: number) => {
        node.depth = Math.min(depth, maxDepth);
        for (const reply of node.replies) assign(reply, depth + 1);
    };
    for (const root of roots) assign(root, 0);

    return roots;
}

/** Whether `candidate` is already somewhere below `node` (a cycle). */
function descendsFrom<T extends CommentLike>(
    candidate: ThreadedComment<T>,
    node: ThreadedComment<T>,
    nodes: Map<string, ThreadedComment<T>>,
): boolean {
    let current: ThreadedComment<T> | undefined = candidate;
    const seen = new Set<ThreadedComment<T>>();
    while (current) {
        if (current === node) return true;
        if (seen.has(current)) return true;
        seen.add(current);
        const parentId: string | null | undefined = current.comment.parentId;
        current = parentId ? nodes.get(parentId) : undefined;
    }
    return false;
}

/** Every comment in the tree, parents before their replies. */
export function flattenCommentTree<T extends CommentLike>(
    tree: readonly ThreadedComment<T>[],
): ThreadedComment<T>[] {
    const out: ThreadedComment<T>[] = [];
    const walk = (nodes: readonly ThreadedComment<T>[]) => {
        for (const node of nodes) {
            out.push(node);
            walk(node.replies);
        }
    };
    walk(tree);
    return out;
}
