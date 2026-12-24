'use client';

import { useId, useMemo, useState } from 'react';
import { sanitizeCommentHtml } from '@/lib/sanitize-comment';
import { MAX_AUTHOR_LENGTH, MAX_COMMENT_LENGTH, MAX_EMAIL_LENGTH } from '@/lib/comment-input';
import SafeImage from '@/components/ui/SafeImage';
import { WPComment } from '@/lib/wordpress';
import { postCommentAction } from '@/lib/actions';
import { formatDate } from '@/lib/utils';
import styles from './Comments.module.css';
import { User, MessageSquare, Send } from 'lucide-react';
import { UI_STRING_DEFAULTS, type UiStrings } from '@/lib/ui-strings';
import { buildCommentTree, flattenCommentTree } from '@/lib/comment-tree';

interface CommentsProps {
    postId: number;
    comments: WPComment[];
    /** Interface strings, so the form reads in the site's language. */
    strings?: Pick<
        UiStrings,
        'commentName' | 'commentEmail' | 'commentPlaceholder' | 'commentFormTitle' | 'commentsEmpty' | 'commentsHeading' | 'commentReplyingTo' | 'commentMessage' | 'commentSubmit' | 'commentSubmitting' | 'commentSuccess' | 'commentError'>;
}

export default function Comments({ postId, comments: initialComments, strings }: CommentsProps) {
    const [comments, setComments] = useState<WPComment[]>(initialComments || []);
    const [author, setAuthor] = useState('');
    const [email, setEmail] = useState('');
    const [content, setContent] = useState('');

    // parentId has been in the query, the fragment and the type since the start;
    // nothing read it, so the list rendered flat in date order.
    const uid = useId();
    const threaded = useMemo(() => {
        const byId = new Map(comments.map((c) => [c.id, c]));
        return flattenCommentTree(buildCommentTree(comments)).map((node) => ({
            comment: node.comment,
            depth: node.depth,
            parentAuthor: node.depth > 0 && node.comment.parentId
                ? byId.get(node.comment.parentId)?.author?.node?.name ?? null
                : null,
        }));
    }, [comments]);

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSubmitting(true);
        setError(null);
        setSuccess(null);

        try {
            const res = await postCommentAction(postId, content, author, email);
            if (res.success) {
                // If comment is returned (approved), add it. Otherwise it's pending.
                if (res.comment) {
                    // Check if it's approved (property might be missing in type but exists in graphQL)
                    // For now, if we get it back, we show it or just show success msg
                    const returnedComment = res.comment as WPComment & { approved?: boolean };
                    if (returnedComment.approved) {
                        setComments([...comments, returnedComment]);
                    }
                }
                setSuccess(strings?.commentSuccess ?? UI_STRING_DEFAULTS.commentSuccess);
                setContent('');
            } else {
                setError(res.message);
            }
        } catch (err) {
            // Not err.message: this is a public form, and whatever failed
            // between the browser and the server is not something a visitor can
            // act on. The server logs the detail.
            console.error('Comment submission failed:', err);
            setError(strings?.commentError ?? UI_STRING_DEFAULTS.commentError);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className={styles.commentsSection}>
            <h3 className={styles.heading}>
                <MessageSquare size={24} />
                {comments.length} {strings?.commentsHeading ?? UI_STRING_DEFAULTS.commentsHeading}
            </h3>

            <div className={styles.commentsList}>
                {comments.length === 0 ? (
                    <p className={styles.noComments}>{strings?.commentsEmpty ?? UI_STRING_DEFAULTS.commentsEmpty}</p>
                ) : (
                    threaded.map(({ comment, depth, parentAuthor }) => (
                        <div
                            key={comment.id}
                            className={styles.comment}
                            // Replies used to render wherever the clock put them,
                            // detached from what they answered, even though the
                            // query has always fetched parentId. The indent shows
                            // the thread, and the line below names the comment
                            // being answered so the relationship survives for a
                            // reader who cannot see the indent.
                            style={depth > 0 ? { marginInlineStart: `${Math.min(depth, 4) * 1.5}rem` } : undefined}
                        >
                            <div className={styles.commentHeader}>
                                <div className={styles.avatar}>
                                    {comment.author?.node?.avatar?.url ? (
                                        <SafeImage
                                            src={comment.author.node.avatar.url}
                                            alt={comment.author.node.name}
                                            width={40}
                                            height={40}
                                        />
                                    ) : (
                                        <User size={20} />
                                    )}
                                </div>
                                <div className={styles.meta}>
                                    <span className={styles.authorName}>{comment.author?.node?.name || 'Anonymous'}</span>
                                    {parentAuthor ? (
                                        <span className={styles.replyingTo}>
                                            {strings?.commentReplyingTo ?? UI_STRING_DEFAULTS.commentReplyingTo} {parentAuthor}
                                        </span>
                                    ) : null}
                                    {/* formatDate, not toLocaleDateString: with no locale argument the
                                        browser's own locale decides, so the same comment read
                                        06.01.2026 in Turkish, 1/6/2026 in US English and 6.1.2026
                                        in German -- all on a page whose post date, which does go
                                        through formatDate, said "January 5, 2026" to everyone.
                                        formatDate also answers an unparseable date with nothing
                                        instead of the words "Invalid Date". */}
                                    <span className={styles.date}>{formatDate(comment.date)}</span>
                                </div>
                            </div>
                            {/* WPGraphQL types `content` as a nullable String. A comment whose
                                content is null rendered as an empty bubble with an author and a
                                date above it; there is nothing to show, so show nothing. */}
                            {comment.content ? (
                                <div className={styles.commentContent}>
                                    {sanitizeCommentHtml(comment.content)}
                                </div>
                            ) : null}
                        </div>
                    ))
                )}
            </div>

            <form onSubmit={handleSubmit} className={styles.commentForm}>
                <h4 className={styles.formTitle}>{strings?.commentFormTitle ?? UI_STRING_DEFAULTS.commentFormTitle}</h4>
                {error && <div className={styles.error}>{error}</div>}
                {success && <div className={styles.success}>{success}</div>}

                {/* The three fields carried a placeholder and nothing else. A
                    placeholder is not a label: it vanishes as soon as someone
                    types, a screen reader may never announce it, and voice
                    control cannot target a field that has no name. The labels are
                    visually hidden so the form still looks as it did. */}
                <div className={styles.formRow}>
                    <label className={styles.srOnly} htmlFor={`${uid}-author`}>
                        {strings?.commentName ?? UI_STRING_DEFAULTS.commentName}
                    </label>
                    <input
                        id={`${uid}-author`}
                        type="text"
                        placeholder={strings?.commentName ?? UI_STRING_DEFAULTS.commentName}
                        value={author}
                        onChange={e => setAuthor(e.target.value)}
                        required
                        maxLength={MAX_AUTHOR_LENGTH}
                        className={styles.input}
                    />
                    <label className={styles.srOnly} htmlFor={`${uid}-email`}>
                        {strings?.commentEmail ?? UI_STRING_DEFAULTS.commentEmail}
                    </label>
                    <input
                        id={`${uid}-email`}
                        type="email"
                        placeholder={strings?.commentEmail ?? UI_STRING_DEFAULTS.commentEmail}
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        required
                        maxLength={MAX_EMAIL_LENGTH}
                        className={styles.input}
                    />
                </div>
                <label className={styles.srOnly} htmlFor={`${uid}-content`}>
                    {strings?.commentMessage ?? UI_STRING_DEFAULTS.commentMessage}
                </label>
                <textarea
                    id={`${uid}-content`}
                    placeholder={strings?.commentPlaceholder ?? UI_STRING_DEFAULTS.commentPlaceholder}
                    value={content}
                    onChange={e => setContent(e.target.value)}
                    required
                    maxLength={MAX_COMMENT_LENGTH}
                    className={styles.textarea}
                    rows={4}
                />
                <button type="submit" disabled={isSubmitting} className={styles.submitBtn}>
                    {isSubmitting
                        ? (strings?.commentSubmitting ?? UI_STRING_DEFAULTS.commentSubmitting)
                        : (strings?.commentSubmit ?? UI_STRING_DEFAULTS.commentSubmit)}
                    <Send size={16} />
                </button>
            </form>
        </div>
    );
}
