import fs from 'fs';
import path from 'path';

/**
 * Write a file so a reader never sees a half-written one.
 *
 * `fs.writeFileSync` truncates the target and then fills it, so an interrupted
 * write -- a crash, a container reclaimed mid-save, a disk whose allowance is
 * spent -- leaves a truncated file where the configuration used to be. For this
 * project that file IS the site: measured by truncating site-config.json, every
 * page answered 200 with the not-configured screen and /install offered to set
 * the site up again.
 *
 * Writing to a temporary file in the same directory and renaming over the target
 * makes the swap atomic on POSIX: a reader sees either the old file or the new
 * one. The temp file has to share the directory, because rename across
 * filesystems is not atomic (and fails outright on some).
 */
export function writeFileAtomicSync(filePath: string, data: string): void {
    const dir = path.dirname(filePath);
    const tmp = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);

    let fd: number | undefined;
    try {
        fd = fs.openSync(tmp, 'wx');
        fs.writeFileSync(fd, data);
        // Flush before the rename, so a power loss cannot leave the directory
        // entry pointing at a file whose contents never reached the disk.
        fs.fsyncSync(fd);
        fs.closeSync(fd);
        fd = undefined;
        fs.renameSync(tmp, filePath);
    } catch (error) {
        if (fd !== undefined) {
            try { fs.closeSync(fd); } catch { /* already closed */ }
        }
        // Leaving a stray .tmp behind would be its own small mess.
        try { fs.unlinkSync(tmp); } catch { /* never created, or already gone */ }
        throw error;
    }
}

/** Promise form of {@link writeFileAtomicSync}, for callers already using fs/promises. */
export async function writeFileAtomic(filePath: string, data: string): Promise<void> {
    const dir = path.dirname(filePath);
    const tmp = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);
    const fh = await fs.promises.open(tmp, 'wx');
    try {
        await fh.writeFile(data);
        await fh.sync();
        await fh.close();
        await fs.promises.rename(tmp, filePath);
    } catch (error) {
        try { await fh.close(); } catch { /* already closed */ }
        try { await fs.promises.unlink(tmp); } catch { /* nothing to remove */ }
        throw error;
    }
}
