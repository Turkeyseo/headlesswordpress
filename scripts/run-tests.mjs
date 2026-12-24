#!/usr/bin/env node
/**
 * Runs the test suite and fails when the runner says something went wrong,
 * including the one case where it does not say so in its exit code.
 *
 * Node's test runner exits 0 and reports "# fail 0" when the error is thrown
 * inside a `describe` callback rather than inside a test. The tests registered
 * in that callback never run, every other test is still counted as passing,
 * and the only trace is a `not ok ... type: 'suite'` line in the output.
 * Measured on this project: a describe body calling an undefined function gave
 * exit code 0, "# pass 212", "# fail 0" and one `not ok`. An ordinary failing
 * assertion, and a file that throws while loading, both exit 1 correctly -- it
 * is only the describe-callback case that slips through, and CI runs this
 * command and trusts its exit code.
 *
 * So: stream the runner's output through unchanged, and if a `not ok` line
 * appears while the runner still claims success, exit non-zero and say why.
 */
import { spawn } from 'node:child_process';

const args = [
    '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
    '--test',
    ...(process.argv.slice(2).length ? process.argv.slice(2) : ['tests/**/*.test.ts']),
];

const child = spawn(process.execPath, args, { stdio: ['inherit', 'pipe', 'inherit'] });

let tail = '';
const notOk = [];

child.stdout.on('data', (chunk) => {
    process.stdout.write(chunk);
    const text = tail + chunk.toString();
    const lines = text.split('\n');
    tail = lines.pop() ?? '';
    for (const line of lines) {
        if (/^not ok /.test(line)) notOk.push(line.trim());
    }
});

child.on('close', (code) => {
    if (/^not ok /.test(tail)) notOk.push(tail.trim());

    if (code === 0 && notOk.length > 0) {
        process.stdout.write(
            `\nThe runner exited 0, but reported ${notOk.length} failure(s) it did not count:\n` +
                notOk.map((l) => `  ${l}\n`).join('') +
                'A failure inside a describe callback is not counted in "# fail" and does not\n' +
                'change the exit code, and the tests in that callback never ran.\n',
        );
        process.exit(1);
    }

    process.exit(code ?? 1);
});
