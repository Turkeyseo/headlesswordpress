import { getShareUrls } from '@/lib/utils';
import styles from './ShareButtons.module.css';

/**
 * Links for sharing the current page.
 *
 * `getShareUrls` was written, complete and exported, and nothing used it, while
 * the manager edited a `share` label for buttons that did not exist. This is
 * the other half.
 *
 * Plain links rather than a client component: sharing is a navigation, so it
 * needs no JavaScript, works with the keyboard and in a new tab by itself, and
 * costs the page nothing.
 */
export default function ShareButtons({
    url,
    title,
    label,
}: {
    /** Absolute URL of the page being shared. */
    url: string;
    /** Its title, which the share targets prefill. */
    title: string;
    /** Heading for the row, from the site's interface strings. */
    label: string;
}) {
    if (!url) return null;
    const urls = getShareUrls(url, title);

    const targets: { key: keyof typeof urls; name: string }[] = [
        { key: 'twitter', name: 'X' },
        { key: 'facebook', name: 'Facebook' },
        { key: 'linkedin', name: 'LinkedIn' },
        { key: 'whatsapp', name: 'WhatsApp' },
    ];

    return (
        <aside className={styles.share} aria-label={label}>
            <span className={styles.shareLabel}>{label}</span>
            <ul className={styles.shareList}>
                {targets.map(({ key, name }) => (
                    <li key={key}>
                        <a
                            className={styles.shareLink}
                            href={urls[key]}
                            target="_blank"
                            // noreferrer as well as noopener: a share target has no
                            // business knowing which page of the site sent the visitor.
                            rel="noopener noreferrer nofollow"
                            aria-label={`${label}: ${name}`}
                        >
                            {name}
                        </a>
                    </li>
                ))}
            </ul>
        </aside>
    );
}
