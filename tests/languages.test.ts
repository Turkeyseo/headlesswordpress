import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { isRTL, supportedLanguages, getLanguageByCode } from '../src/lib/languages.ts';

describe('language list', () => {
    test('every code is a well-formed BCP-47 tag and appears once', () => {
        const codes = supportedLanguages.map((l) => l.code);
        assert.equal(new Set(codes).size, codes.length, 'duplicate language codes');
        for (const code of codes) {
            assert.match(code, /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, `bad tag: ${code}`);
        }
    });

    test('lookup works and is undefined for unknown codes', () => {
        assert.equal(getLanguageByCode('tr')?.name, 'Turkish');
        assert.equal(getLanguageByCode('zz'), undefined);
    });
});

describe('isRTL', () => {
    test('flags the right-to-left scripts the list offers', () => {
        for (const code of ['ar', 'he', 'fa', 'ur']) {
            assert.equal(isRTL(code), true, `${code} should be RTL`);
        }
    });

    test('leaves left-to-right languages alone', () => {
        for (const code of ['en', 'tr', 'de', 'ja', 'zh', 'ru']) {
            assert.equal(isRTL(code), false, `${code} should not be RTL`);
        }
    });

    test('does not flag Latin-script Kurmanji', () => {
        // The list offers Kurdish as "Kurdî" — Latin script, left-to-right.
        // Sorani (ckb) is the RTL variant and is not offered.
        assert.equal(isRTL('ku'), false);
        assert.equal(getLanguageByCode('ku')?.nativeName, 'Kurdî');
    });
});
