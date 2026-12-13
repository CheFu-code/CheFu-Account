import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(file, dependencies = {}, globals = {}) {
    const loaded = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(code, { module: loaded, exports: loaded.exports, setTimeout, clearTimeout,
        process: { env: { NEXT_PUBLIC_RECAPTCHA_SITE_KEY: 'public-key' } },
        require: name => {
            if (name === './registration-acquisition') return { clearAcquisitionSource() {} };
            if (name === './registration-metadata') return { collectRegistrationMetadata: () => ({ registrationSource: 'web', deviceType: 'mobile' }) };
            assert.ok(name in dependencies, name); return dependencies[name];
        }, ...globals });
    return loaded.exports;
}

test('tokens are generated only on demand, after readiness, fresh for every action', async () => {
    const browser = {};
    let calls = 0, ready;
    const api = load('lib/recaptcha.ts', {}, { window: browser });
    assert.equal(calls, 0);
    const pending = api.executeRecaptcha('login');
    browser.grecaptcha = {
        ready: callback => { ready = callback; },
        execute: async (key, { action }) => { assert.equal(key, 'public-key'); return `${action}-${++calls}`; },
    };
    await new Promise(resolve => setTimeout(resolve, 70));
    assert.equal(calls, 0);
    ready();
    assert.equal(await pending, 'login-1');
    browser.grecaptcha.ready = callback => callback();
    assert.equal(await api.executeRecaptcha('login'), 'login-2');
    assert.equal(await api.executeRecaptcha('register'), 'register-3');
    assert.equal(await api.executeRecaptcha('forgot_password'), 'forgot_password-4');
    assert.equal(await api.executeRecaptcha('reset_password'), 'reset_password-5');
});

test('script failures, missing key, execution errors and empty tokens reject safely', async () => {
    const noKey = load('lib/recaptcha.ts', {}, { window: {}, process: { env: {} } });
    await assert.rejects(noKey.executeRecaptcha('login'), /unavailable/);
    const script = load('lib/recaptcha.ts', {}, { window: {} });
    script.markRecaptchaScriptFailed();
    await assert.rejects(script.executeRecaptcha('login'), /failed/);
    for (const execute of [() => { throw new Error('failed'); }, async () => { throw new Error('failed'); }, async () => '', async () => ' ']) {
        const api = load('lib/recaptcha.ts', {}, { window: { grecaptcha: { ready: cb => cb(), execute } } });
        await assert.rejects(api.executeRecaptcha('login'), /failed/);
    }
});

test('readiness and execution timeouts reject and late readiness cannot mint tokens', async () => {
    for (const phase of ['script', 'ready', 'execute']) {
        let timeout, ready, executions = 0;
        const browser = phase === 'script' ? {} : { grecaptcha: {
            ready: cb => { ready = cb; if (phase === 'execute') cb(); },
            execute: () => { executions++; return new Promise(() => {}); },
        } };
        const api = load('lib/recaptcha.ts', {}, { window: browser,
            setTimeout: (cb, ms) => { if (ms === 15000) timeout = cb; return 1; }, clearTimeout() {} });
        const pending = api.executeRecaptcha('login');
        timeout();
        await assert.rejects(pending, /failed/);
        if (phase === 'ready') { ready(); assert.equal(executions, 0); }
    }
});

test('login, registration send/resend/verify and reset requests carry fresh action tokens', async () => {
    const requests = [], actions = [];
    const fetch = async (url, options) => {
        requests.push({ url, ...options, body: JSON.parse(options.body) });
        return { ok: true, json: async () => ({ cooldownSeconds: 60, resendsRemaining: 3 }) };
    };
    const api = load('lib/chefu-account.ts', {
        './redirect-policy': {}, './auth-reads': { authMutationFetch: fetch },
        './recaptcha': { executeRecaptcha: async action => { actions.push(action); return `token-${actions.length}`; } },
    }, { fetch });
    await api.loginWithPassword('alice@example.test', 'password', 'root', true);
    await api.sendEmailVerificationCode('alice@example.test', 'Alice', 'root');
    await api.sendEmailVerificationCode('alice@example.test', 'Alice', 'root');
    await api.verifyEmailVerificationCode('alice@example.test', '123456', 'password', 'Alice', 'root', 'https://chefu.co.za');
    await api.requestPasswordResetEmail('alice@example.test', 'root', '/account');
    assert.deepEqual(actions, ['login', 'register', 'register', 'register', 'forgot_password']);
    requests.forEach((request, index) => assert.equal(request.body.recaptchaToken, `token-${index + 1}`));
    assert.equal(requests[0].credentials, 'include');
    assert.equal(requests[0].body.trustDevice, true);
    assert.equal(requests[3].body.code, '123456');
    assert.equal(requests[3].body.returnTo, 'https://chefu.co.za');
    assert.deepEqual(requests[3].body.metadata, { registrationSource: 'web', deviceType: 'mobile' });
    assert.equal(requests[0].body.metadata, undefined, 'sign-in must not replace registration context');
});

test('frontend verification errors prevent API calls and backend errors reach the form', async () => {
    let requests = 0;
    const api = load('lib/chefu-account.ts', {
        './redirect-policy': {},
        './auth-reads': { authMutationFetch: async () => { requests++; return { ok: false, status: 403,
            json: async () => ({ message: 'Security verification failed. Please try again.' }) }; } },
        './recaptcha': { executeRecaptcha: async () => { throw new Error('script blocked'); } },
    });
    await assert.rejects(api.loginWithPassword('alice@example.test', 'password', 'root'), /script blocked/);
    assert.equal(requests, 0);
    const rejected = load('lib/chefu-account.ts', {
        './redirect-policy': {}, './recaptcha': { executeRecaptcha: async () => 'fresh-token' },
        './auth-reads': { authMutationFetch: async () => ({ ok: false, status: 403,
            json: async () => ({ message: 'Security verification failed. Please try again.' }) }) },
    });
    await assert.rejects(rejected.loginWithPassword('alice@example.test', 'password', 'root'), /Security verification failed/);
});
