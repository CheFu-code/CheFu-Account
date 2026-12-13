import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
function collect(browser, intl = Intl) {
    const loaded = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(new URL('../src/lib/registration-metadata.ts', import.meta.url), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    vm.runInNewContext(code, { exports: loaded.exports, module: loaded, navigator: browser, Intl: intl,
        require: name => {
            if (name === './registration-acquisition') return { captureAcquisitionSource: () => undefined };
            assert.equal(name, '../../package.json'); return pkg;
        } });
    return loaded.exports.collectRegistrationMetadata();
}

test('captures the account app version, browser locale and timezone without sample values', () => {
    const result = collect({ userAgent: 'Mozilla Android Mobile', language: 'fr-CA' }, {
        DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: 'America/Toronto' }) }),
    });
    assert.equal(result.registrationSource, 'web');
    assert.equal(result.registrationVersion, pkg.version);
    assert.equal(result.deviceType, 'mobile');
    assert.equal(result.preferredLanguage, 'fr-CA');
    assert.equal(result.timezone, 'America/Toronto');
});

test('distinguishes desktop, Android tablets and iPads reporting a desktop platform', () => {
    for (const [browser, expected] of [
        [{ userAgent: 'Windows Chrome', language: 'en' }, 'desktop'],
        [{ userAgent: 'Android Chrome', language: 'en-ZA' }, 'tablet'],
        [{ userAgent: 'Macintosh', platform: 'MacIntel', maxTouchPoints: 5 }, 'tablet'],
        [{ userAgent: 'iPhone Mobile' }, 'mobile'],
    ]) assert.equal(collect(browser).deviceType, expected);
});

test('missing browser APIs do not prevent registration or invent a language/timezone', () => {
    const result = collect(undefined, { DateTimeFormat: () => { throw new Error('unsupported'); } });
    assert.equal(result.preferredLanguage, undefined);
    assert.equal(result.timezone, undefined);
    assert.equal(result.registrationSource, 'web');
});
