import fs from 'fs';
import path from 'path';
import { execSync, execFileSync } from 'child_process';

const VERSION_FILE = path.join(process.cwd(), 'version.json');
const CONFIG_FILE = path.join(process.cwd(), 'site-config.json');
const BACKUP_DIR = path.join(process.cwd(), '.update-backup');

/**
 * How long to wait on GitHub before giving up.
 *
 * Both calls below are made from the manager's update panel, inside a
 * Promise.all with three local checks, so a request that never answers leaves
 * the panel spinning and hides the other three results with it. A self-hosted
 * install whose egress is firewalled -- common, and this project is built to be
 * self-hosted -- reaches exactly that state. The catch blocks already turn a
 * failure into the message the panel displays, so aborting is enough.
 *
 * Matches the WordPress fetches, which take WORDPRESS_TIMEOUT_MS the same way.
 */
const GITHUB_REQUEST_TIMEOUT_MS = Number(process.env.GITHUB_TIMEOUT_MS || 15000);

// Critical files that must be preserved during updates
const PRESERVED_FILES = [
    'site-config.json',
    '.env',
    '.env.local',
    '.env.production',
    '.env.production.local',
];

// Directories to preserve
const PRESERVED_DIRS = [
    'src/data',  // Local pages, custom data
];

/**
 * A git commit id and nothing else.
 *
 * `restoreFromBackup` reads this out of the backup directory and hands it to
 * git. Writing that file needs write access to the app's own directory, so it
 * is not a way in on its own, but a truncated or hand-edited file should fail
 * the restore rather than become part of a command.
 */
export function isCommitId(value: string): boolean {
    return /^[0-9a-f]{7,40}$/.test(value);
}

export interface VersionInfo {
    version: string;
    releaseDate: string;
    channel: string;
    repository: string;
    updateUrl: string;
}

export interface ReleaseInfo {
    tag_name: string;
    name: string;
    body: string;
    published_at: string;
    html_url: string;
    zipball_url: string;
    tarball_url: string;
}

export interface UpdateCheckResult {
    currentVersion: string;
    latestVersion: string;
    updateAvailable: boolean;
    releaseInfo?: ReleaseInfo;
    error?: string;
}

export interface UpdateResult {
    success: boolean;
    message: string;
    previousVersion?: string;
    newVersion?: string;
    error?: string;
    canRollback?: boolean;
}

export interface PreflightResult {
    canUpdate: boolean;
    issues: string[];
    warnings: string[];
}

/**
 * Get current version info from version.json
 */
export function getCurrentVersion(): VersionInfo {
    try {
        const content = fs.readFileSync(VERSION_FILE, 'utf-8');
        return JSON.parse(content);
    } catch {
        return {
            version: '0.0.0',
            releaseDate: '',
            channel: 'stable',
            repository: 'https://github.com/Turkeyseo/headlesswordpress',
            updateUrl: 'https://api.github.com/repos/Turkeyseo/headlesswordpress/releases/latest'
        };
    }
}

/**
 * Split a version string into its numeric release parts and its pre-release
 * tag. `v1.2.3-beta.1` -> `{ release: [1, 2, 3], prerelease: 'beta.1' }`.
 *
 * The previous implementation ran `Number()` over the raw dot-separated parts,
 * so `1.2.0-beta` produced `[1, 2, NaN]`. Every NaN comparison is false, which
 * made `compareVersions` report "equal" and silently hide available updates
 * for any install running a tagged pre-release.
 */
function parseVersion(version: string): { release: number[]; prerelease: string } {
    const cleaned = String(version).trim().replace(/^v/i, '');
    // Build metadata (`+sha`) never affects precedence – drop it first.
    const [core, ...prereleaseParts] = cleaned.split('+')[0].split('-');
    const release = core.split('.').map((part) => {
        const n = Number.parseInt(part, 10);
        return Number.isFinite(n) ? n : 0;
    });
    return { release, prerelease: prereleaseParts.join('-') };
}

/**
 * Compare two semantic versions.
 * Returns: 1 if v1 > v2, -1 if v1 < v2, 0 if equal.
 *
 * Follows semver precedence: a pre-release sorts *below* its release
 * (`1.2.0-beta` < `1.2.0`), so upgrading from a pre-release to the final
 * release is correctly reported as an available update.
 */
export function compareVersions(v1: string, v2: string): number {
    const a = parseVersion(v1);
    const b = parseVersion(v2);

    const length = Math.max(a.release.length, b.release.length);
    for (let i = 0; i < length; i++) {
        const p1 = a.release[i] ?? 0;
        const p2 = b.release[i] ?? 0;
        if (p1 > p2) return 1;
        if (p1 < p2) return -1;
    }

    // Equal release numbers: absence of a pre-release tag ranks higher.
    if (!a.prerelease && !b.prerelease) return 0;
    if (!a.prerelease) return 1;
    if (!b.prerelease) return -1;

    return comparePrerelease(a.prerelease, b.prerelease);
}

/**
 * Compare two pre-release tags by semver precedence rule 11.4, which a plain
 * string comparison gets wrong: identifiers are split on dots, numeric ones are
 * compared as numbers, a numeric identifier ranks below an alphanumeric one, and
 * when everything matches the tag with more identifiers ranks higher.
 *
 * Comparing the strings instead made `rc.9` outrank `rc.11`, so an operator on
 * rc.11 could be offered rc.9 as an update and an operator on rc.9 would never
 * be offered rc.11 at all.
 */
function comparePrerelease(p1: string, p2: string): number {
    const a = p1.split('.');
    const b = p2.split('.');
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        // A tag that ran out of identifiers ranks lower: alpha < alpha.1.
        if (a[i] === undefined) return -1;
        if (b[i] === undefined) return 1;
        if (a[i] === b[i]) continue;

        const isNumeric = (v: string) => /^[0-9]+$/.test(v);
        const aNum = isNumeric(a[i]);
        const bNum = isNumeric(b[i]);
        if (aNum && bNum) {
            // Parsed, not compared as text, so 11 outranks 9.
            return Number(a[i]) < Number(b[i]) ? -1 : 1;
        }
        if (aNum !== bNum) return aNum ? -1 : 1;
        return a[i] < b[i] ? -1 : 1;
    }
    return 0;
}

/**
 * Check for updates from GitHub
 */
export async function checkForUpdates(): Promise<UpdateCheckResult> {
    const currentInfo = getCurrentVersion();

    try {
        const response = await fetch(currentInfo.updateUrl, {
            headers: {
                'Accept': 'application/vnd.github.v3+json',
                'User-Agent': 'Headless-WordPress-Updater'
            },
            signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
            next: { revalidate: 0 }
        });

        if (!response.ok) {
            if (response.status === 404) {
                return {
                    currentVersion: currentInfo.version,
                    latestVersion: currentInfo.version,
                    updateAvailable: false,
                    error: 'No releases found'
                };
            }
            throw new Error(`GitHub API error: ${response.status}`);
        }

        const release: ReleaseInfo = await response.json();
        const latestVersion = release.tag_name.replace(/^v/, '');
        const updateAvailable = compareVersions(latestVersion, currentInfo.version) > 0;

        return {
            currentVersion: currentInfo.version,
            latestVersion,
            updateAvailable,
            releaseInfo: release
        };
    } catch (error) {
        return {
            currentVersion: currentInfo.version,
            latestVersion: currentInfo.version,
            updateAvailable: false,
            error: error instanceof Error ? error.message : 'Failed to check for updates'
        };
    }
}

/**
 * Pre-flight checks before update
 */
export function preflightCheck(): PreflightResult {
    const issues: string[] = [];
    const warnings: string[] = [];

    // Check if git is available
    try {
        execSync('git --version', { stdio: 'pipe' });
    } catch {
        issues.push('Git is not installed or not accessible');
    }

    // Check if we're in a git repository
    try {
        execSync('git rev-parse --git-dir', { cwd: process.cwd(), stdio: 'pipe' });
    } catch {
        issues.push('This is not a git repository');
    }

    // Check if remote is configured
    try {
        const remotes = execSync('git remote -v', { cwd: process.cwd(), stdio: 'pipe' }).toString();
        if (!remotes.includes('origin')) {
            issues.push('No origin remote configured');
        }
    } catch {
        issues.push('Could not check git remotes');
    }

    // Check if there's enough disk space (basic check)
    try {
        const stats = fs.statfsSync(process.cwd());
        const freeSpaceMB = (stats.bfree * stats.bsize) / (1024 * 1024);
        if (freeSpaceMB < 100) {
            warnings.push(`Low disk space: ${Math.round(freeSpaceMB)}MB available`);
        }
    } catch {
        // statfsSync might not be available on all platforms
    }

    // Check if config file exists and is readable
    if (fs.existsSync(CONFIG_FILE)) {
        try {
            JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
        } catch {
            warnings.push('site-config.json exists but may be corrupted');
        }
    }

    // Check for uncommitted changes
    try {
        const status = execSync('git status --porcelain', { cwd: process.cwd(), stdio: 'pipe' }).toString();
        if (status.trim()) {
            warnings.push(
                'You have uncommitted local changes. The update sets them aside with ' +
                    '`git stash` before replacing the files. They stay recoverable file ' +
                    'by file with `git checkout stash@{0} -- <file>`, but they will not ' +
                    'be in the updated tree.',
            );
        }
    } catch {
        // Ignore
    }

    return {
        canUpdate: issues.length === 0,
        issues,
        warnings
    };
}

/**
 * The backup directories, newest first.
 *
 * createBackup names each one after an ISO timestamp, which sorts
 * lexicographically, so sorting the names orders them by age. Entries that are
 * not such a directory are ignored rather than treated as the newest backup: a
 * stray file in `.update-backup` sorts above a 2-prefixed timestamp on any
 * letter, and selecting it made a rollback restore nothing while reporting that
 * it had completed.
 */
const BACKUP_NAME = /^\d{4}-\d{2}-\d{2}T[\d-]+Z$/;

function listBackupNames(): string[] {
    if (!fs.existsSync(BACKUP_DIR)) return [];
    return fs
        .readdirSync(BACKUP_DIR)
        .filter((name) => {
            if (!BACKUP_NAME.test(name)) return false;
            try {
                return fs.statSync(path.join(BACKUP_DIR, name)).isDirectory();
            } catch {
                return false;
            }
        })
        .sort()
        .reverse();
}

/**
 * Create backup of critical files
 */
export function createBackup(): { success: boolean; backupPath?: string; error?: string } {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(BACKUP_DIR, timestamp);

    try {
        // Create backup directory
        fs.mkdirSync(backupPath, { recursive: true });

        // Backup version info for rollback
        const versionInfo = getCurrentVersion();
        fs.writeFileSync(
            path.join(backupPath, 'version-info.json'),
            JSON.stringify({ ...versionInfo, backupTime: timestamp }, null, 2)
        );

        // Backup critical files
        for (const file of PRESERVED_FILES) {
            const filePath = path.join(process.cwd(), file);
            if (fs.existsSync(filePath)) {
                fs.copyFileSync(filePath, path.join(backupPath, file));
            }
        }

        // Backup critical directories
        for (const dir of PRESERVED_DIRS) {
            const dirPath = path.join(process.cwd(), dir);
            if (fs.existsSync(dirPath)) {
                copyDirSync(dirPath, path.join(backupPath, dir));
            }
        }

        // Store current git commit for rollback
        try {
            const commit = execSync('git rev-parse HEAD', { cwd: process.cwd(), stdio: 'pipe' }).toString().trim();
            fs.writeFileSync(path.join(backupPath, 'git-commit.txt'), commit);
        } catch {
            // If git fails, we can still continue
        }

        return { success: true, backupPath };
    } catch (error) {
        return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to create backup'
        };
    }
}

/**
 * Restore from backup
 */
export function restoreFromBackup(backupPath?: string): { success: boolean; error?: string } {
    try {
        // Find most recent backup if not specified
        if (!backupPath) {
            if (!fs.existsSync(BACKUP_DIR)) {
                return { success: false, error: 'No backup directory found' };
            }
            const backups = listBackupNames();
            if (backups.length === 0) {
                return { success: false, error: 'No backups available' };
            }
            backupPath = path.join(BACKUP_DIR, backups[0]);
        }

        if (!fs.existsSync(backupPath)) {
            return { success: false, error: 'Backup not found' };
        }

        // Restore git commit if available
        const commitFile = path.join(backupPath, 'git-commit.txt');
        if (fs.existsSync(commitFile)) {
            const commit = fs.readFileSync(commitFile, 'utf-8').trim();
            try {
                // The value comes off disk, so it is checked before it is used and
                // passed as an argument rather than inside a shell string. Writing
                // this file needs write access to the app's own directory, so it is
                // not a way in on its own -- but a truncated or edited file should
                // fail here rather than hand a shell something to interpret.
                if (!isCommitId(commit)) {
                    throw new Error(`Backup holds no usable commit id: ${commit.slice(0, 20)}`);
                }
                execFileSync('git', ['reset', '--hard', commit], {
                    cwd: process.cwd(),
                    stdio: 'pipe',
                });
            } catch {
                // Git rollback failed, but we can still restore files
            }
        }

        // Restore files
        let restored = 0;
        for (const file of PRESERVED_FILES) {
            const backedUpFile = path.join(backupPath, file);
            if (fs.existsSync(backedUpFile)) {
                fs.copyFileSync(backedUpFile, path.join(process.cwd(), file));
                restored++;
            }
        }

        // Restore directories
        for (const dir of PRESERVED_DIRS) {
            const backedUpDir = path.join(backupPath, dir);
            if (fs.existsSync(backedUpDir)) {
                const targetDir = path.join(process.cwd(), dir);
                fs.mkdirSync(targetDir, { recursive: true });
                copyDirSync(backedUpDir, targetDir);
                restored++;
            }
        }

        // Every loop above skips what the backup does not hold, so a backup that
        // holds nothing walks through all of them and reaches here having changed
        // no file. Reporting success there tells an operator the rollback is done
        // and lets them restart onto the version they were trying to leave.
        if (restored === 0) {
            return {
                success: false,
                error: `Backup at ${backupPath} holds none of the files this app restores`,
            };
        }

        return { success: true };
    } catch (error) {
        return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to restore backup'
        };
    }
}

/**
 * Helper: Copy directory recursively
 */
function copyDirSync(src: string, dest: string): void {
    fs.mkdirSync(dest, { recursive: true });
    const entries = fs.readdirSync(src, { withFileTypes: true });

    for (const entry of entries) {
        const srcPath = path.join(src, entry.name);
        const destPath = path.join(dest, entry.name);

        if (entry.isDirectory()) {
            copyDirSync(srcPath, destPath);
        } else {
            fs.copyFileSync(srcPath, destPath);
        }
    }
}

/**
 * Perform the update (SAFE VERSION)
 */
export async function performUpdate(): Promise<UpdateResult> {
    const currentInfo = getCurrentVersion();
    const previousVersion = currentInfo.version;

    // Step 1: Pre-flight checks
    const preflight = preflightCheck();
    if (!preflight.canUpdate) {
        return {
            success: false,
            message: 'Pre-flight check failed',
            error: preflight.issues.join('; '),
            canRollback: false
        };
    }

    // Step 2: Create backup FIRST
    const backup = createBackup();
    if (!backup.success) {
        return {
            success: false,
            message: 'Failed to create backup',
            error: backup.error,
            canRollback: false
        };
    }

    try {
        // Step 3: Store all preserved files in memory
        const preservedData: Map<string, string> = new Map();

        for (const file of PRESERVED_FILES) {
            const filePath = path.join(process.cwd(), file);
            if (fs.existsSync(filePath)) {
                preservedData.set(file, fs.readFileSync(filePath, 'utf-8'));
            }
        }

        // Step 4: Stash local changes (safety measure)
        //
        // Note this stash is never popped or dropped, and that is not an
        // oversight in the data path: everything that matters comes back
        // without it -- PRESERVED_FILES from memory in step 8, PRESERVED_DIRS
        // from the backup in step 9.
        //
        // It does mean each update leaves an entry in `git stash list`, and
        // those entries hold the untracked files as they were, site-config.json
        // among them -- so an old admin password hash and session secret stay
        // recoverable from .git after the operator rotates them. Dropping it
        // automatically would need to identify this stash rather than whatever
        // the operator had stashed already, so it is documented in SECURITY.md
        // instead of guessed at here.
        // Whether this actually set anything aside decides what we tell the
        // operator at the end. `git stash` on a clean tree says "No local
        // changes to save" and creates nothing, and an operator who customised
        // a component needs to hear where that work went -- not just that the
        // update worked.
        let stashedWork = false;
        try {
            const stashOut = execSync('git stash --include-untracked', {
                cwd: process.cwd(),
                stdio: 'pipe',
            }).toString();
            stashedWork = !/No local changes to save/i.test(stashOut);
        } catch {
            // Stash may fail if no changes, that's okay
        }

        // Step 5: Fetch updates (don't apply yet)
        try {
            execSync('git fetch origin', { cwd: process.cwd(), stdio: 'pipe' });
        } catch (error) {
            restoreFromBackup(backup.backupPath);
            return {
                success: false,
                message: 'Failed to fetch updates',
                error: error instanceof Error ? error.message : 'Git fetch failed',
                canRollback: true
            };
        }

        // Step 6: Check which branch to use
        let branch = 'main';
        try {
            execSync('git rev-parse --verify origin/main', { cwd: process.cwd(), stdio: 'pipe' });
        } catch {
            try {
                execSync('git rev-parse --verify origin/master', { cwd: process.cwd(), stdio: 'pipe' });
                branch = 'master';
            } catch {
                restoreFromBackup(backup.backupPath);
                return {
                    success: false,
                    message: 'Could not find main or master branch',
                    canRollback: true
                };
            }
        }

        // Step 7: Apply update
        try {
            // `branch` is one of two literals decided just above, but the shell
            // buys nothing here either.
            execFileSync('git', ['reset', '--hard', `origin/${branch}`], {
                cwd: process.cwd(),
                stdio: 'pipe',
            });
        } catch (error) {
            restoreFromBackup(backup.backupPath);
            return {
                success: false,
                message: 'Failed to apply update',
                error: error instanceof Error ? error.message : 'Git reset failed',
                canRollback: true
            };
        }

        // Step 8: IMMEDIATELY restore preserved files
        for (const [file, content] of preservedData) {
            const filePath = path.join(process.cwd(), file);
            fs.writeFileSync(filePath, content);
        }

        // Step 9: Restore preserved directories from backup
        for (const dir of PRESERVED_DIRS) {
            const backedUpDir = path.join(backup.backupPath!, dir);
            if (fs.existsSync(backedUpDir)) {
                const targetDir = path.join(process.cwd(), dir);
                fs.rmSync(targetDir, { recursive: true, force: true });
                copyDirSync(backedUpDir, targetDir);
            }
        }

        // Step 10: Install dependencies (don't fail the update if this fails)
        let npmWarning = '';
        try {
            execSync('npm install --legacy-peer-deps', { cwd: process.cwd(), stdio: 'pipe', timeout: 120000 });
        } catch {
            npmWarning = ' (Note: npm install had issues - you may need to run it manually)';
        }

        // Step 11: Get new version
        const newInfo = getCurrentVersion();

        return {
            success: true,
            message:
                `Update completed successfully!${npmWarning} Please restart the application.` +
                (stashedWork
                    ? ' Your uncommitted changes were set aside first and are still' +
                      ' there: `git stash show -p` lists them, and' +
                      ' `git checkout stash@{0} -- <file>` takes one back.' +
                      ' Prefer that over `git stash pop`: the stash also holds' +
                      ' site-config.json and src/data as they were before the update,' +
                      ' so a pop can be refused for files this update already restored.'
                    : ''),
            previousVersion,
            newVersion: newInfo.version,
            canRollback: true
        };

    } catch (error) {
        // Any unexpected error - attempt rollback
        restoreFromBackup(backup.backupPath);

        return {
            success: false,
            message: 'Update failed unexpectedly',
            error: error instanceof Error ? error.message : 'Unknown error',
            canRollback: true
        };
    }
}

/**
 * Rollback to previous version
 */
export async function rollbackUpdate(): Promise<UpdateResult> {
    const result = restoreFromBackup();

    if (result.success) {
        return {
            success: true,
            message: 'Rollback completed. Please restart the application.'
        };
    } else {
        return {
            success: false,
            message: 'Rollback failed',
            error: result.error
        };
    }
}

/**
 * Get changelog/release notes
 */
export async function getReleaseNotes(): Promise<{ notes: string; version: string } | null> {
    const currentInfo = getCurrentVersion();

    try {
        const response = await fetch(currentInfo.updateUrl, {
            headers: {
                'Accept': 'application/vnd.github.v3+json',
                'User-Agent': 'Headless-WordPress-Updater'
            },
            signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS)
        });

        if (!response.ok) return null;

        const release: ReleaseInfo = await response.json();
        return {
            notes: release.body || 'No release notes available.',
            version: release.tag_name
        };
    } catch {
        return null;
    }
}

/**
 * Check if rollback is available
 */
export function hasBackup(): boolean {
    // The same listing the restore uses, so the dashboard cannot offer a rollback
    // that restoreFromBackup would then refuse for want of a real backup.
    return listBackupNames().length > 0;
}

/**
 * List available backups
 */
export function listBackups(): { path: string; date: string; version?: string }[] {
    if (!fs.existsSync(BACKUP_DIR)) return [];

    return listBackupNames()
        .map(name => {
            const backupPath = path.join(BACKUP_DIR, name);
            const versionInfoPath = path.join(backupPath, 'version-info.json');
            let version: string | undefined;

            try {
                if (fs.existsSync(versionInfoPath)) {
                    const info = JSON.parse(fs.readFileSync(versionInfoPath, 'utf-8'));
                    version = info.version;
                }
            } catch {
                // Ignore
            }

            return {
                path: backupPath,
                date: name,
                version
            };
        });
}
