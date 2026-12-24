/**
 * The metadata script runs in the maintainer's terminal, with their token, after
 * a session like this one has ended -- so a mistake in it surfaces there, not
 * here. GitHub rejects the whole request when a limit is broken, which on the
 * topics endpoint means none of the twenty are applied.
 *
 * These check the script against the documented limits: at most 20 topics, each
 * at most 35 characters of lowercase alphanumerics and hyphens, and a
 * description of at most 350. The counts in the script's comments cannot be
 * re-measured without the API, so they are not checked here.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SCRIPT = 'scripts/set-github-metadata.sh';
const source = readFileSync(SCRIPT, 'utf8');

function topics(): string[] {
    return [...source.matchAll(/names\[\]=([^'"\s]+)/g)].map((m) => m[1]);
}

test('the script still carries the topics and description it is meant to apply', () => {
    assert.ok(topics().length > 0, `no topics found in ${SCRIPT}`);
    assert.match(source, /^DESCRIPTION='/m, 'no DESCRIPTION in the script');
});

test('topics fit what GitHub accepts', () => {
    const list = topics();
    assert.ok(list.length <= 20, `GitHub caps a repository at 20 topics, found ${list.length}`);
    assert.deepEqual(
        list.filter((t) => t.length > 35),
        [],
        'a topic may be at most 35 characters',
    );
    assert.deepEqual(
        list.filter((t) => !/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(t)),
        [],
        'a topic is lowercase alphanumerics and hyphens, and cannot start or end with a hyphen',
    );
    assert.deepEqual(
        list.filter((t, i) => list.indexOf(t) !== i),
        [],
        'a duplicate topic wastes one of the twenty slots',
    );
});

test('the description fits what GitHub accepts', () => {
    const match = source.match(/^DESCRIPTION='([^']*)'/m);
    assert.ok(match, 'DESCRIPTION is not a single-quoted literal');
    const description = match[1];
    assert.ok(
        description.length <= 350,
        `GitHub caps a description at 350 characters, found ${description.length}`,
    );
    assert.ok(description.length > 40, 'a description this short says nothing');
});
