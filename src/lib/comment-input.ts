/**
 * What this front end accepts as a comment, before it forwards one to WordPress.
 *
 * `postCommentAction` is a server action, so it is a public endpoint that any
 * visitor can call directly -- the form's `required` and `type="email"` are
 * decoration from the server's point of view. It used to pass content, author,
 * email and url straight through with no checks and no size limit at all, which
 * made the front end an unbounded proxy into WordPress's comment API.
 *
 * These are this app's own limits, not WordPress's, and they are set wide enough
 * that a real comment never meets them. WordPress still applies its own rules
 * (moderation, duplicate detection, whether comments are open) afterwards.
 */

/** A long blog comment is a few thousand characters; 10k is generous. */
export const MAX_COMMENT_LENGTH = 10_000;
/** Longer than any display name a comment form is used with. */
export const MAX_AUTHOR_LENGTH = 100;
/** The longest an address can be: 64 for the local part, 1 for @, 254 total per RFC 5321. */
export const MAX_EMAIL_LENGTH = 254;
/** A commenter's own site; long enough for a deep link, short enough not to be a payload. */
export const MAX_URL_LENGTH = 500;

export interface CommentInput {
    postId: number;
    content: string;
    author: string;
    email: string;
    url?: string;
    parentId?: string;
}

export type CommentValidation =
    | { ok: true; value: CommentInput }
    | { ok: false; message: string };

/**
 * Checks and trims one submission.
 *
 * Deliberately not an email *validator*: a regex cannot decide whether an
 * address exists, and rejecting a valid-but-unusual address is worse than
 * passing it to WordPress, which will do its own check. This only rules out what
 * cannot be an address at all.
 */
export function validateCommentInput(input: {
    postId: unknown;
    content: unknown;
    author: unknown;
    email: unknown;
    url?: unknown;
    parentId?: unknown;
}): CommentValidation {
    const postId = typeof input.postId === 'number' ? input.postId : Number(input.postId);
    if (!Number.isInteger(postId) || postId <= 0) {
        return { ok: false, message: 'That post could not be identified.' };
    }

    const content = typeof input.content === 'string' ? input.content.trim() : '';
    if (!content) return { ok: false, message: 'Write a comment before sending it.' };
    if (content.length > MAX_COMMENT_LENGTH) {
        return { ok: false, message: `A comment can be at most ${MAX_COMMENT_LENGTH} characters.` };
    }

    const author = typeof input.author === 'string' ? input.author.trim() : '';
    if (!author) return { ok: false, message: 'Add a name.' };
    if (author.length > MAX_AUTHOR_LENGTH) {
        return { ok: false, message: `A name can be at most ${MAX_AUTHOR_LENGTH} characters.` };
    }

    const email = typeof input.email === 'string' ? input.email.trim() : '';
    if (!email) return { ok: false, message: 'Add an email address.' };
    if (email.length > MAX_EMAIL_LENGTH || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { ok: false, message: 'That email address does not look right.' };
    }

    let url: string | undefined;
    if (typeof input.url === 'string' && input.url.trim() !== '') {
        url = input.url.trim();
        if (url.length > MAX_URL_LENGTH) {
            return { ok: false, message: `A website address can be at most ${MAX_URL_LENGTH} characters.` };
        }
        let protocol: string;
        try {
            protocol = new URL(url).protocol;
        } catch {
            return { ok: false, message: 'That website address could not be read.' };
        }
        // Stored by WordPress and shown in its admin; anything that executes has
        // no business being there, whether or not this theme renders it.
        if (protocol !== 'http:' && protocol !== 'https:') {
            return { ok: false, message: 'A website address must start with http:// or https://.' };
        }
    }

    let parentId: string | undefined;
    if (input.parentId !== undefined && input.parentId !== null && input.parentId !== '') {
        if (typeof input.parentId !== 'string' || input.parentId.length > 100) {
            return { ok: false, message: 'That comment could not be replied to.' };
        }
        parentId = input.parentId;
    }

    return { ok: true, value: { postId, content, author, email, url, parentId } };
}
