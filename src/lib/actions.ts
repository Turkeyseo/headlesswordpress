'use server';

import { updateSiteConfig, getSiteConfig, SiteConfig, MenuItem, HomepageSection } from './config';
import { testConnection, checkForElementor, getSiteCounts, getCategories, getSafeWordPressBaseUrl, WPCategory, createComment, submitContactForm7, WPComment, CF7InvalidField } from './wordpress';
import { assertSafeWordPressUrlWithDns } from './url-guard';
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
} from './auth';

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
        return { success: false, message: 'Unauthorized' };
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
}> {
    try {
        await assertMayProbeRemoteSite();
    } catch {
        return {
            success: false,
            counts: { posts: 0, pages: 0, categories: 0 },
            categories: [],
            hasElementor: false,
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
    } catch {
        return {
            success: false,
            counts: { posts: 0, pages: 0, categories: 0 },
            categories: [],
            hasElementor: false,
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

// Check session (verifies the signed token, not just cookie presence)
export async function checkSession(): Promise<boolean> {
    return (await getSessionUser()) !== null;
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

// Update menu
export async function updateMenu(
    menuType: 'primary' | 'footer',
    items: MenuItem[]
): Promise<{ success: boolean; message: string }> {
    if (!(await isManagerAuthenticated())) {
        return { success: false, message: 'Unauthorized' };
    }
    try {
        const config = getSiteConfig();
        const menus = { ...config.menus, [menuType]: items };
        updateSiteConfig({ menus });

        revalidatePath('/');

        return { success: true, message: 'Menu updated successfully!' };
    } catch (error) {
        return {
            success: false,
            message: error instanceof Error ? error.message : 'Failed to update menu',
        };
    }
}

// Sync categories from WordPress
export async function syncCategories(): Promise<{
    success: boolean;
    categories: WPCategory[];
    message: string;
}> {
    if (!(await isManagerAuthenticated())) {
        return { success: false, categories: [], message: 'Unauthorized' };
    }
    try {
        const config = getSiteConfig();
        if (!config.wordpressUrl) {
            return { success: false, categories: [], message: 'WordPress URL not configured' };
        }

        const categories = await getCategories(config.wordpressUrl);
        return {
            success: true,
            categories,
            message: `Synced ${categories.length} categories`,
        };
    } catch (error) {
        return {
            success: false,
            categories: [],
            message: error instanceof Error ? error.message : 'Sync failed',
        };
    }
}

// Get current config (client-safe)
export async function getConfig(): Promise<SiteConfig> {
    const config = getSiteConfig();
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { auth, ...safeConfig } = config;
    return safeConfig;
}

// Check if installation is complete
export async function checkInstallation(): Promise<boolean> {
    const config = getSiteConfig();
    return config.installed && !!config.wordpressUrl;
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
    try {
        const config = getSiteConfig();
        const auth = {
            username: data.username,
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
import { LocalPage } from './config-types';
import { readLocalPages, writeLocalPages } from './local-pages';
import { revalidateSitePaths } from './revalidate';
import { getAllPages } from './wordpress';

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
        revalidatePath('/[slug]', 'page');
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
        revalidatePath('/[slug]', 'page');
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
            link: p.uri || '',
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
    listBackups,
    UpdateCheckResult,
    UpdateResult,
    VersionInfo,
    PreflightResult
} from './updater';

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

export async function getUpdateBackups(): Promise<{ path: string; date: string; version?: string }[]> {
    if (!(await isManagerAuthenticated())) return [];
    return listBackups();
}

// Post Comment Action
export async function postCommentAction(postId: number, content: string, author: string, email: string, url?: string, parentId?: string): Promise<{ success: boolean; message: string; comment?: WPComment }> {
    const config = getSiteConfig();
    if (!config.wordpressUrl) {
        return { success: false, message: 'WordPress URL not configured' };
    }

    try {
        return await createComment(config.wordpressUrl, { postId, content, author, email, url, parentId });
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

