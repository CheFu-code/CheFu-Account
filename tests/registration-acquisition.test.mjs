import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(context = {}) {
    const loaded = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(new URL('../src/lib/registration-acquisition.ts', import.meta.url), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(code, { module: loaded, exports: loaded.exports, URL, ...context });
    return loaded.exports;
}

test('captures campaign tags and only the referrer domain, excluding tokens and paths', () => {
    const result = load().buildAcquisitionSource('https://myaccount.example/register?utm_source=newsletter&utm_medium=email&utm_campaign=launch&token=secret',
        'https://example.org/private/path?email=private@example.org');
    assert.equal(JSON.stringify(result), JSON.stringify({ source: 'newsletter', medium: 'email', campaign: 'launch', referrerDomain: 'example.org' }));
});

test('keeps first-touch attribution through navigation to registration', () => {
    const storage = new Map();
    const browser = { location: { href: 'https://account.example/?utm_source=instagram' }, sessionStorage: {
        getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key),
    } };
    const api = load({ window: browser, document: { referrer: '' } });
    assert.equal(api.captureAcquisitionSource().source, 'instagram');
    browser.location.href = 'https://account.example/register?utm_source=other';
    assert.equal(api.captureAcquisitionSource().source, 'instagram');
    api.clearAcquisitionSource();
    assert.equal(api.captureAcquisitionSource().source, 'other');
});

test('handles missing or blocked storage and distinguishes referral from direct', () => {
    assert.equal(load().captureAcquisitionSource(), undefined);
    const api = load({ window: { location: { href: 'https://account.example/register' },
        get sessionStorage() { throw new Error('blocked'); } }, document: { referrer: 'https://search.example/results?private=1' } });
    assert.equal(api.captureAcquisitionSource().source, 'referral');
    assert.equal(api.buildAcquisitionSource('https://account.example/register', 'https://account.example/login').source, 'direct');
});
