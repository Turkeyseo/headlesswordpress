import { isConfigUnreadable } from '@/lib/config';
import InstallWizard from './InstallWizard';
import styles from './install.module.css';

/**
 * The install route.
 *
 * Thin on purpose: the wizard below is a client component and cannot read the
 * filesystem, so the one check that must happen before it is offered happens
 * here.
 *
 * A site-config.json that exists but cannot be parsed is NOT a fresh install.
 * Treating it as one was a takeover route -- the defaults carry
 * `installed: false`, so this page used to offer "Set up your site" over a live
 * site whose config had merely been damaged, and completing the wizard would
 * write a new administrator account over the real one. `completeInstallation`
 * now refuses in that state as well; this stops the operator being walked
 * through a form that cannot succeed, and says what to do instead.
 */
// Evaluated per request. Without this the first render is cached: a page built
// while the config was damaged kept saying so after the operator had restored
// it -- measured, and the opposite failure to the one above.
export const dynamic = 'force-dynamic';

/**
 * The setup wizard should not be in search results either. It inherited the
 * site-wide default and served `index, follow`; robots.txt disallows /install,
 * but that only asks a crawler not to fetch it.
 */
export const metadata = {
    robots: { index: false, follow: false },
};

export default function InstallPage() {
    if (isConfigUnreadable()) {
        return (
            <div className={styles.installPage}>
                <div className={styles.installCard}>
                    <div className={styles.installHeader}>
                        <h1 className={styles.installTitle}>Configuration unreadable</h1>
                        <p className={styles.installSubtitle}>
                            The setup wizard is deliberately not being offered.
                        </p>
                    </div>
                    <p>
                        <code>site-config.json</code> exists but could not be parsed. That is not the
                        same as a site that has never been installed, so the setup wizard is not
                        being offered: running it would overwrite a configuration that may still
                        hold your administrator account and session secret.
                    </p>
                    <p>
                        Restore the file from a backup (the manager writes one under{' '}
                        <code>backups/</code> before an update), or, if you are certain you want a
                        fresh site, remove it deliberately and reload this page. The server log
                        records the parse error as <code>Failed to parse site-config.json</code>.
                    </p>
                </div>
            </div>
        );
    }

    return <InstallWizard />;
}
