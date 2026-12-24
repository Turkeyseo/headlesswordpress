import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCommentTree, flattenCommentTree } from '../src/lib/comment-tree.ts';

const c = (id: string, parentId: string | null = null) => ({ id, parentId });

test('replies sit under the comment they answer, not where the clock put them', () => {
    // The exact shape measured on the flat render: the second reply to c1 fell
    // below c3 and read as though it answered that one.
    const tree = buildCommentTree([c('c1'), c('c2', 'c1'), c('c3'), c('c4', 'c1'), c('c5', 'c2')]);
    assert.deepEqual(tree.map((n) => n.comment.id), ['c1', 'c3']);
    assert.deepEqual(tree[0].replies.map((n) => n.comment.id), ['c2', 'c4']);
    assert.deepEqual(tree[0].replies[0].replies.map((n) => n.comment.id), ['c5']);
    assert.deepEqual(tree[1].replies, []);
});

test('depth counts from the top and nothing is lost', () => {
    const tree = buildCommentTree([c('c1'), c('c2', 'c1'), c('c3'), c('c4', 'c1'), c('c5', 'c2')]);
    const flat = flattenCommentTree(tree);
    assert.equal(flat.length, 5, 'every comment must still be rendered');
    assert.deepEqual(
        flat.map((n) => [n.comment.id, n.depth]),
        [['c1', 0], ['c2', 1], ['c5', 2], ['c4', 1], ['c3', 0]]
    );
});

test('a reply whose parent is not in the list is still shown', () => {
    // The query takes the first 100 comments, so a reply can arrive without its
    // parent. Dropping it would hide what someone wrote.
    const tree = buildCommentTree([c('c2', 'yok-boyle-bir-id'), c('c3')]);
    assert.deepEqual(tree.map((n) => n.comment.id), ['c2', 'c3']);
    assert.equal(flattenCommentTree(tree).length, 2);
});

test('a comment that claims itself as parent does not disappear or recurse', () => {
    const tree = buildCommentTree([c('c1', 'c1')]);
    assert.deepEqual(tree.map((n) => n.comment.id), ['c1']);
    assert.deepEqual(tree[0].replies, []);
});

test('a cycle between two comments terminates and keeps both', () => {
    const tree = buildCommentTree([c('a', 'b'), c('b', 'a')]);
    assert.equal(flattenCommentTree(tree).length, 2);
    assert.deepEqual(flattenCommentTree(tree).map((n) => n.comment.id).sort(), ['a', 'b']);
});

test('nesting stops at the cap instead of indenting off the page', () => {
    const chain = [c('c0')];
    for (let i = 1; i <= 8; i++) chain.push(c(`c${i}`, `c${i - 1}`));
    const flat = flattenCommentTree(buildCommentTree(chain, 3));
    assert.equal(flat.length, 9, 'a deep thread still renders in full');
    assert.deepEqual(flat.map((n) => n.depth), [0, 1, 2, 3, 3, 3, 3, 3, 3]);
});

test('an empty list gives an empty tree', () => {
    assert.deepEqual(buildCommentTree([]), []);
    assert.deepEqual(flattenCommentTree([]), []);
});

test('top-level order is the order WordPress gave', () => {
    const tree = buildCommentTree([c('z'), c('m'), c('a')]);
    assert.deepEqual(tree.map((n) => n.comment.id), ['z', 'm', 'a']);
});
