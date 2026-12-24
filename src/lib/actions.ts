'use server';

import { updateSiteConfig, getSiteConfig, isConfigUnreadable, SiteConfig, MenuItem, HomepageSection } from './config.ts';
import { testConnection, checkForElementor, getSiteCounts, getCategories, getSafeWordPressBaseUrl, WPCategory, createComment, submitContactForm7, WPComment, CF7InvalidField,
    describeWordPressError,
} from './wordpress.ts';
import { assertSafeWordPressUrlWithDns } from './url-guard.ts';
import { validateCommentInput } from './comment-input.ts';
import { findUnsafeMenuUrls } from './menu-url.ts';
import { checkFormDataLimits } from './form-limits.ts';
import { toPublicConfig } from './public-config.ts';
import { revalidatePath } from 'next/cache';
import {
    hashPassword,
    verifyPassword,
    generateSessionSecret,
    setSessionCookie,
    clearSessionCookie,
    getSessionUser,
    isManagerAuthenticated,
    getManagerAccess,
    getLoginLockoutSeconds,
    recordLoginFailure,
    clearLoginFailures,
} from './auth.ts';

/**
 * The install wizard runs before any admin account exists, so these probe
 * actions cannot simply require a session. They do take an arbitrary URL and
 * make the *server* fetch it, so they are restricted two ways:
 *
 *  1. `lib/url-guard` rejects loopback, private and cloud-metadata targets
 *     (see `getSafeWordPressBaseUrl`), which is the actual SSRF fix.
 *  2. Once the site is installed and protected, only an authenticated manager
 *     may use them — otherwise a live deployment stays usable indefinitely as
 *     an anonymous request relay.
 */
async function assertMayProbeRemoteSite(): Promise<void> {
    const existing = getSiteConfig();
    const isProtected = existing.installed && !!existing.auth?.passwordHash;
    if (!isProtected) return;

    if (!(await getSessionUser())) {
        throw new Error('Unauthorized');
    }
}

// Test WordPress connection
export async function testWPConnection(url: string): Promise<{
    success: boolean;
    message: string;
    siteName?: string;
}> {
    try {
        await assertMayProbeRemoteSite();
    } catch {
        // Reached by anyone who opens /install on a site that is already set up:
        // probing arbitrary hosts from the server is for the owner only. The
        // wizard shows this verbatim, so it says what to do rather than naming a
        // condition the person reading it did not know applied.
        return {
            success: false,
            message:
                'This site is already set up. Sign in to the manager to change the WordPress URL.',
        };
    }

    try {
        // Pre-auth path: also check where the hostname resolves, so a public
        // name pointing at a private address is refused before any request.
        const safeUrl = await assertSafeWordPressUrlWithDns(url);
        const result = await testConnection(safeUrl);

        return {
            success: result.success,
            message: result.message,
            siteName: result.siteInfo?.generalSettings?.title,
        };
    } catch (error) {
        // Surface guard rejections (bad scheme, private host) as a readable
        // message instead of an unhandled server action error.
        return {
            success: false,
            message: error instanceof Error ? error.message : 'Connection failed',
        };
    }
}

// Analyze WordPress site
export async function analyzeWPSite(url: string): Promise<{
    success: boolean;
    counts: { posts: number; pages: number; categories: number };
    categories: WPCategory[];
    hasElementor: boolean;
    elementorWarning?: string;
    /**
     * Why it failed, for the manager to show. Both failures used to be
     * swallowed whole, and the Sync button answered an unreachable WordPress by
     * stopping its spinner and saying nothing at all.
     */
    message?: string;
}> {
    try {
        await assertMayProbeRemoteSite();
    } catch {
        return {
            success: false,
            counts: { posts: 0, pages: 0, categories: 0 },
            categories: [],
            hasElementor: false,
            message: 'Your session has expired. Sign in again and retry.',
        };
    }

    try {
        const safeUrl = await assertSafeWordPressUrlWithDns(url);

        const [counts, categories, elementorCheck] = await Promise.all([
            getSiteCounts(safeUrl),
            getCategories(safeUrl),
            checkForElementor(safeUrl),
        ]);

        return {
            success: true,
            counts,
            categories,
            hasElementor: elementorCheck.hasElementor,
            elementorWarning: elementorCheck.warning,
        };
    } catch (error) {
        return {
            success: false,
            counts: { posts: 0, pages: 0, categories: 0 },
            categories: [],
            hasElementor: false,
            // The same one-sentence classification the installer shows. This
            // action is behind `assertMayProbeRemoteSite`, so the reader is the
            // operator, who typed the host in.
            message: describeWordPressError(error, url),
        };
    }
}

// Complete installation
export async function completeInstallation(data: {
    wordpressUrl: string;
    siteName: string;

    language: string;
    adminUser?: {
        username: string;
        password: string;
    };
    homepageSections?: HomepageSection[];
}): Promise<{ success: boolean; message: string }> {
    try {
        // A config that exists but cannot be parsed is refused outright.
        //
        // The guard below reads `existing.installed`, which comes from the
        // defaults when the file failed to parse -- so a half-written or damaged
        // site-config.json skipped the guard entirely and let anyone who reached
        // /install write their own administrator credentials over a live site.
        // Measured by truncating the file: /install served "Set up your site".
        //
        // There is nothing to authenticate against in that state, so the only
        // safe answer is to stop and tell the operator to restore or remove the
        // file.
        if (isConfigUnreadable()) {
            return {
                success: false,
                message:
                    'site-config.json exists but could not be read. Restore it from a backup, ' +
                    'or remove it deliberately, before installing. Installing now would ' +
                    'overwrite a configuration that may still hold your admin account.',
            };
        }

        // Re-install guard: once a site is installed and protected by an admin
        // account, only an authenticated manager may re-run installation.
        const existing = getSiteConfig();
        if (existing.installed && existing.auth) {
            const user = await getSessionUser();
            if (!user) {
                return { success: false, message: 'Site already installed' };
            }
        }

        // Validate + normalise the endpoint before it is persisted, so a
        // private-network URL never reaches site-config.json. The wizard can be
        // reached pre-auth, so the resolved address is checked as well.
        const wordpressUrl = await assertSafeWordPressUrlWithDns(
            getSafeWordPressBaseUrl(data.wordpressUrl)
        );

        // Auto-generate primary menu from top categories
        let primaryMenu: MenuItem[] = [];
        try {
            const categories = await getCategories(wordpressUrl);
            const topCategories = categories
                .filter(c => (c.count || 0) > 0)
                .sort((a, b) => (b.count || 0) - (a.count || 0))
                .slice(0, 5);

            primaryMenu = topCategories.map(cat => ({
                id: `cat-${cat.databaseId}`,
                label: cat.name,
                url: `/category/${cat.slug}`,
            }));
        } catch (e) {
            console.error('Failed to generate default menu:', e);
        }

        const configUpdate: Partial<SiteConfig> = {
            wordpressUrl,
            siteName: data.siteName,

            language: data.language,
            installed: true,
            menus: {
                primary: primaryMenu,
                footer: []
            },
            ...(data.homepageSections && { homepageSections: data.homepageSections }),
        };

        if (data.adminUser) {
            configUpdate.auth = {
                username: data.adminUser.username,
                passwordHash: hashPassword(data.adminUser.password),
                sessionSecret: generateSessionSecret(),
            };
        }

        updateSiteConfig(configUpdate);

        // Auto login after install (cookie must be set AFTER the secret is
        // persisted so the token can be verified on subsequent requests).
        if (data.adminUser) {
            await setSessionCookie(data.adminUser.username);
        }

        revalidatePath('/');
        revalidatePath('/manager');

        return { success: true, message: 'Installation complete!' };
    } catch (error) {
        return {
            success: false,
            message: error instanceof Error ? error.message : 'Installation failed',
        };
    }
}

// Verify login
export async function verifyLogin(username: string, password: string): Promise<{ success: boolean; message: string }> {
    try {
        // Refuse early while the caller is locked out, before touching the
        // password hash at all.
        const lockoutSeconds = await getLoginLockoutSeconds();
        if (lockoutSeconds > 0) {
            const minutes = Math.ceil(lockoutSeconds / 60);
            return {
                success: false,
                message: `Too many failed attempts. Try again in ${minutes} minute(s).`,
            };
        }

        const config = getSiteConfig();

        if (!config.auth) {
            return { success: false, message: 'Authentication not configured' };
        }

        const { valid, needsUpgrade } = verifyPassword(password, config.auth.passwordHash);

        if (config.auth.username !== username || !valid) {
            await recordLoginFailure();
            return { success: false, message: 'Invalid credentials' };
        }

        await clearLoginFailures();

        // Ensure a signing secret exists (older installs may lack one) and
        // opportunistically upgrade legacy SHA-256 hashes to salted scrypt.
        let auth = config.auth;
        if (!auth.sessionSecret) {
            auth = { ...auth, sessionSecret: generateSessionSecret() };
        }
        if (needsUpgrade) {
            auth = { ...auth, passwordHash: hashPassword(password) };
        }
        if (auth !== config.auth) {
            updateSiteConfig({ auth });
        }

        await setSessionCookie(username);
        return { success: true, message: 'Login successful' };
    } catch {
        return { success: false, message: 'Login failed' };
    }
}

// Logout
export async function logout(): Promise<void> {
    await clearSessionCookie();
    revalidatePath('/manager');
}

// Update site settings
/**
 * Config keys the manager's settings screen may write.
 *
 * Deliberately a literal list rather than "everything except auth": a server
 * action receives whatever JSON a caller sends, so the shape is checked here,
 * at the trust boundary, instead of being trusted downstream.
 */
const SETTABLE_SETTINGS = [
    'wordpressUrl', 'colors', 'siteName', 'footerText', 'plugins', 'logoUrl',
    'homeTemplate', 'homeCategory', 'homepageSections', 'menus', 'language',
    'topBar', 'headerCta', 'socialLinks', 'gaId', 'seo', 'codeInjection',
    'postSettings', 'ads', 'uiStrings',
] as const satisfies readonly (keyof SiteConfig)[];

export async function updateSettings(data: Partial<SiteConfig>): Promise<{
    success: boolean;
    message: string;
}> {
    if (!(await isManagerAuthenticated())) {
        return { success: false, message: 'Unauthorized' };
    }
    try {
        // Take only the keys this channel is allowed to set, into a fresh
        // object. A rest-spread carried every other key through, including
        // whatever a crafted payload invented -- this is a server action, so
        // the argument is caller-supplied JSON rather than whatever the
        // manager form happens to send.
        //
        // `auth` and `installed` are absent on purpose: credentials change
        // only through updateAdminCredentials, and install state only through
        // completeInstallation.
        const safeData: Partial<SiteConfig> = {};
        for (const key of SETTABLE_SETTINGS) {
            if (Object.hasOwn(data, key) && data[key] !== undefined) {
                Object.assign(safeData, { [key]: data[key] });
            }
        }

        // Re-validate the endpoint whenever it is changed from the manager, so
        // the SSRF guard cannot be sidestepped via the settings form.
        if (typeof safeData.wordpressUrl === 'string' && safeData.wordpressUrl.trim()) {
            safeData.wordpressUrl = getSafeWordPressBaseUrl(safeData.wordpressUrl);
        }

        // A menu item has to point at something a browser will follow. The editor
        // used to store anything typed, and the header rendered it as an ordinary
        // link: measured on a running build, a `javascript:` item was rewritten by
        // React into a throwing stub and a `data:text/html` item was refused by the
        // browser ("Not allowed to navigate top frame to data URL"). Neither is a
        // way in -- but both leave a normal-looking link in the site's navigation
        // that does nothing, saved without a word of warning. Refusing it here
        // tells whoever typed it, while they are still looking at the editor.
        if (safeData.menus !== undefined) {
            const unusable = findUnsafeMenuUrls(safeData.menus);
            if (unusable.length > 0) {
                const named = unusable.map((item) => `"${item.label}"`).join(', ');
                return {
                    success: false,
                    message:
                        `These menu links cannot work and were not saved: ${named}. ` +
                        'A menu item may point at a path on this site, an anchor, or an ' +
                        'http, https, mailto or tel address.',
                };
            }
        }

        updateSiteConfig(safeData);
        revalidatePath('/');
        revalidatePath('/manager');

        return { success: true, message: 'Settings saved successfully!' };
    } catch (error) {
        return {
            success: false,
            message: error instanceof Error ? error.message : 'Failed to save settings',
        };
    }
}

// Get current config (client-safe)
export async function getConfig(): Promise<SiteConfig> {
    // Same stripping as the public pages, from the same place, so "what counts as
    // a secret" has one definition rather than one per call site.
    return toPublicConfig(getSiteConfig());
}

/**
 * The manager's own username, and nothing else from `auth`.
 *
 * `getConfig` strips `auth` whole, which is right -- the password hash and the
 * session signing secret have no business in a browser. But the credentials
 * form needs the current username to show, and read it from the stripped
 * `cfg.auth?.username`, which is always undefined. The field it fills is
 * `required`, so the form never passed validation and the password could not
 * be changed from the manager at all.
 */
export async function getAdminUsername(): Promise<{ username: string }> {
    if (!(await isManagerAuthenticated())) {
        return { username: '' };
    }
    return { username: getSiteConfig().auth?.username ?? '' };
}

// Revalidate cache (for webhook)
export async function revalidateContent(path?: string): Promise<{
    success: boolean;
    message: string;
}> {
    // A Server Action is a public endpoint. Without this check anyone could
    // purge any path on demand, which is the same amplification that
    // POST /api/revalidate is protected against with a shared secret -- this
    // was a second, unguarded door to it.
    //
    // The webhook route does NOT come through here: it authenticates with the
    // shared secret and calls `revalidateSitePaths` directly. Routing it
    // through this action made it inherit a session check no webhook can pass.
    if (!(await isManagerAuthenticated())) {
        return { success: false, message: 'Unauthorized' };
    }

    return revalidateSitePaths(path);
}

export async function updateAdminCredentials(data: { username: string; password?: string }): Promise<{ success: boolean; message: string }> {
    if (!(await isManagerAuthenticated())) {
        return { success: false, message: 'Unauthorized' };
    }
    // An empty username would be written as-is and lock the operator out of
    // their own manager, with no way back except editing the config by hand.
    const username = data.username?.trim();
    if (!username) {
        return { success: false, message: 'Username cannot be empty' };
    }

    try {
        const config = getSiteConfig();
        const auth = {
            username,
            passwordHash: data.password ? hashPassword(data.password) : config.auth?.passwordHash || '',
            sessionSecret: config.auth?.sessionSecret || generateSessionSecret(),
        };

        updateSiteConfig({ auth });

        return { success: true, message: 'Credentials updated successfully' };
    } catch (error) {
        return {
            success: false,
            message: error instanceof Error ? error.message : 'Failed to update credentials',
        };
    }
}

// Local Page Management
import { LocalPage } from './config-types.ts';
import { readLocalPages, writeLocalPages } from './local-pages.ts';
import { revalidateSitePaths } from './revalidate.ts';
import { getAllPages } from './wordpress.ts';

/**
 * Every locally authored page, drafts included -- manager screens only.
 *
 * This is a server action, which means it is reachable by anyone who posts to
 * its endpoint, not just by the manager UI that imports it. It therefore needs
 * the same authentication check as the actions that write pages. Server-side
 * callers that legitimately need the list without a session (the public page
 * renderer) import `readLocalPages` directly instead.
 */
export async function getLocalPages(): Promise<LocalPage[]> {
    if (!(await isManagerAuthenticated())) return [];
    return readLocalPages();
}

export async function saveLocalPage(page: LocalPage): Promise<{ success: boolean; message: string }> {
    if (!(await isManagerAuthenticated())) {
        return { success: false, message: 'Unauthorized' };
    }
    try {
        const pages = await readLocalPages();
        const index = pages.findIndex(p => p.id === page.id);

        if (index >= 0) {
            pages[index] = { ...page, updatedAt: new Date().toISOString() };
        } else {
            pages.push({ ...page, updatedAt: new Date().toISOString() });
        }

        await writeLocalPages(pages);
        // The route file is src/app/[...slug]/page.tsx, so with `type` the path
        // has to be '/[...slug]'. It read '/[slug]', a route this app does not
        // have, and the docs are explicit that such a call does nothing: a page
        // published from the manager stayed 404 at its own URL, and a restart
        // did not clear it either.
        revalidatePath('/[...slug]', 'page');
        revalidatePath(`/${page.slug}`);
        return { success: true, message: 'Page saved successfully' };
    } catch {
        return { success: false, message: 'Failed to save page' };
    }
}

export async function deleteLocalPage(id: string): Promise<{ success: boolean; message: string }> {
    if (!(await isManagerAuthenticated())) {
        return { success: false, message: 'Unauthorized' };
    }
    try {
        const pages = await readLocalPages();
        const filtered = pages.filter(p => p.id !== id);
        await writeLocalPages(filtered);
        revalidatePath('/[...slug]', 'page');
        return { success: true, message: 'Page deleted successfully' };
    } catch {
        return { success: false, message: 'Failed to delete page' };
    }
}

// Get WordPress Pages for Admin
export async function getWordPressPagesList(): Promise<{ id: string; title: string; slug: string; link: string; date: string }[]> {
    if (!(await isManagerAuthenticated())) return [];
    try {
        const config = getSiteConfig();
        if (!config.wordpressUrl) return [];

        // Every page, not the first connection page: this feeds the menu
        // editor's page picker, where a missing page cannot be linked at all.
        const pages = await getAllPages(config.wordpressUrl);
        return pages.map(p => ({
            id: String(p.databaseId),
            title: p.title,
            slug: p.slug,
            // The URL this app serves, not WordPress's own: a dated `uri` put
            // into a menu by the picker below would link visitors to a 404.
            link: p.slug ? `/${p.slug}` : '',
            date: p.date || ''
        }));
    } catch (error) {
        console.error('Failed to fetch WP pages:', error);
        return [];
    }
}

// Update System
import {
    checkForUpdates as checkUpdates,
    getCurrentVersion,
    performUpdate as doUpdate,
    rollbackUpdate as doRollback,
    preflightCheck,
    hasBackup,
    UpdateCheckResult,
    UpdateResult,
    VersionInfo,
    PreflightResult
} from './updater.ts';

export async function checkForAppUpdates(): Promise<UpdateCheckResult> {
    // Same gate as GET /api/updates: the running version is a targeting aid.
    if (!(await isManagerAuthenticated())) {
        return {
            currentVersion: '',
            latestVersion: '',
            updateAvailable: false,
            error: 'Unauthorized',
        };
    }
    return await checkUpdates();
}

export async function getAppVersion(): Promise<VersionInfo> {
    if (!(await isManagerAuthenticated())) {
        return { version: '', releaseDate: '', channel: '', repository: '', updateUrl: '' };
    }
    return getCurrentVersion();
}

/**
 * Updating runs `git reset --hard` and `npm install`, so it executes whatever
 * the fetched tree's install scripts contain. That needs a REAL session, not
 * `isManagerAuthenticated()` — which deliberately also returns true for a
 * brand-new instance with nothing configured, so that the wizard is reachable.
 * Gating these on it would leave every freshly deployed instance able to be
 * driven into running an install from an anonymous request, for as long as it
 * sits unconfigured. There is nothing to update before setup anyway.
 */
async function hasManagerSession(): Promise<boolean> {
    return (await getManagerAccess()) === 'authenticated';
}

export async function performAppUpdate(): Promise<UpdateResult> {
    if (!(await hasManagerSession())) {
        return { success: false, message: 'Unauthorized', error: 'Unauthorized', canRollback: false };
    }
    return await doUpdate();
}

export async function rollbackAppUpdate(): Promise<UpdateResult> {
    if (!(await hasManagerSession())) {
        return { success: false, message: 'Unauthorized', error: 'Unauthorized' };
    }
    return await doRollback();
}

export async function getUpdatePreflightCheck(): Promise<PreflightResult> {
    if (!(await isManagerAuthenticated())) {
        return { canUpdate: false, issues: ['Unauthorized'], warnings: [] };
    }
    return preflightCheck();
}

export async function hasUpdateBackup(): Promise<boolean> {
    if (!(await isManagerAuthenticated())) return false;
    return hasBackup();
}

// Post Comment Action
export async function postCommentAction(postId: number, content: string, author: string, email: string, url?: string, parentId?: string): Promise<{ success: boolean; message: string; comment?: WPComment }> {
    const config = getSiteConfig();
    if (!config.wordpressUrl) {
        return { success: false, message: 'WordPress URL not configured' };
    }

    // This is a server action, so it is a public endpoint: the form's `required`
    // and `type="email"` do not constrain what arrives here. Without this check
    // the front end forwarded any size of anything straight to WordPress.
    const validated = validateCommentInput({ postId, content, author, email, url, parentId });
    if (!validated.ok) {
        return { success: false, message: validated.message };
    }

    try {
        return await createComment(config.wordpressUrl, validated.value);
    } catch (e) {
        // This action is reachable by any anonymous visitor, so the exception
        // text must not travel back to them. A thrown GraphQL error carries the
        // upstream message, the whole response body and the query — enough to
        // leak internal hostnames and schema detail. Normal failures (awaiting
        // moderation, duplicate comment) are returned by createComment itself
        // and are unaffected.
        console.error('postCommentAction failed:', e);
        return { success: false, message: 'Failed to post comment. Please try again.' };
    }
}

// Submit CF7 Action
export async function submitCF7Action(formId: string, formData: FormData): Promise<{ success: boolean; message: string; invalidFields?: CF7InvalidField[] }> {
    const config = getSiteConfig();
    if (!config.wordpressUrl) {
        return { success: false, message: 'WordPress URL not configured' };
    }

    // Bound the submission before it is relayed. This action needs no
    // credentials, and both it and submitContactForm7 forwarded whatever arrived:
    // measured against a mock that logs what it receives, a body carrying one
    // 2 MiB field and 200 invented fields went through in full -- 2,136,713 bytes
    // -- and reported success. Contact Form 7 still decides what the form's own
    // fields mean; this only decides how much of it travels.
    const withinLimits = checkFormDataLimits(formData);
    if (!withinLimits.ok) {
        return { success: false, message: withinLimits.message };
    }

    try {
        return await submitContactForm7(config.wordpressUrl, formId, formData);
    } catch (e) {
        // Anonymous callers again: see the note in postCommentAction. Contact
        // Form 7's own validation messages and invalidFields come back through
        // the normal return path, so visitors still get real feedback.
        console.error('submitCF7Action failed:', e);
        return { success: false, message: 'Failed to submit the form. Please try again.' };
    }
}

