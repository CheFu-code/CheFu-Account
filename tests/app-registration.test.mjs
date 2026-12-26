import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { webcrypto } from 'node:crypto';

function load(path, dependencies = {}, globals = {}) {
  const loaded = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { module: loaded, exports: loaded.exports, require: name => { assert.ok(name in dependencies, name); return dependencies[name]; }, URL, URLSearchParams, Headers, process: { env: {} }, ...globals });
  return loaded.exports;
}
const policy = { id: 'new-product', name: 'New Product', origins: ['https://new.example.test'], clients: [{ id: 'new-product-web', redirectUris: ['https://new.example.test/callback'], scopes: ['openid'] }] };

test('Account policy reads are fresh, omit credentials, and reject registry failures or mismatched identities', async () => {
  let status = 200, payload = policy, calls = 0;
  const { loadAppPolicy } = load('lib/load-app-policy.ts', {}, { AbortSignal, fetch: async (url, init) => {
    calls++; assert.equal(url, 'https://api.chefu.co.za/apps/policy/new-product');
    assert.equal(init.cache, 'no-store'); assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, undefined);
    return { status, ok: status === 200, json: async () => payload };
  } });
  assert.equal((await loadAppPolicy('new-product')).id, policy.id);
  await loadAppPolicy('new-product'); assert.equal(calls, 2);
  status = 404; assert.equal(await loadAppPolicy('new-product'), null);
  status = 503; await assert.rejects(loadAppPolicy('new-product'), /unavailable/);
  status = 200; payload = { ...policy, id: 'admin' };
  await assert.rejects(loadAppPolicy('new-product'), /Invalid application policy/);
  assert.equal(await loadAppPolicy('../admin'), null);
});

test('middleware discards caller policy headers, uses verified registry data, and fails closed on errors/revocation', async () => {
  const redirectPolicy = load('lib/redirect-policy.ts');
  let activePolicy = policy, unavailable = false;
  const NextResponse = {
    json: (body, init) => ({ body, status: init.status }),
    next: init => ({ request: init.request, headers: new Headers(), status: 200 }),
    redirect: () => assert.fail('Auth entry should not redirect'),
  };
  const { middleware } = load('middleware.ts', {
    'next/server': { NextResponse }, './lib/redirect-policy': redirectPolicy,
    './lib/load-app-policy': { loadAppPolicy: async id => { assert.equal(id, policy.id); if (unavailable) throw new Error('Offline'); return activePolicy; } },
  }, { crypto: webcrypto, btoa: value => Buffer.from(value, 'binary').toString('base64') });
  const request = app => ({ nextUrl: new URL(`https://myaccount.chefu.co.za/login?app=${app}&returnTo=${encodeURIComponent(app === 'admin' ? 'https://admin.chefu.co.za/' : 'https://new.example.test/')}`), headers: new Headers({ 'x-chefu-app-policy': JSON.stringify({ ...policy, origins: ['https://attacker.test'] }) }) });
  const registered = await middleware(request(policy.id));
  assert.equal(registered.status, 200);
  assert.deepEqual(JSON.parse(registered.request.headers.get('x-chefu-app-policy')), policy);
  const builtin = await middleware(request('admin'));
  assert.equal(builtin.request.headers.get('x-chefu-app-policy'), null);
  activePolicy = null;
  assert.equal((await middleware(request(policy.id))).status, 400);
  unavailable = true;
  assert.equal((await middleware(request(policy.id))).status, 503);
});

test('auth pages accept direct and legacy links without redirects while retaining CSP and redirect checks', async () => {
  const NextResponse = {
    json: (body, init) => ({ body, status: init.status }),
    next: init => ({ request: init.request, headers: new Headers(), status: 200 }),
    redirect: () => assert.fail('Navigation markers must not cause redirects'),
  };
  const { middleware } = load('middleware.ts', {
    'next/server': { NextResponse }, './lib/redirect-policy': load('lib/redirect-policy.ts'),
    './lib/load-app-policy': { loadAppPolicy: () => assert.fail('Built-in entry must not read the registry') },
  }, { crypto: webcrypto, btoa: value => Buffer.from(value, 'binary').toString('base64') });
  const nonces = new Set();
  for (const path of ['/login', '/register', '/forgot-password']) {
    for (const marker of ['', `&flow_id=${'a'.repeat(32)}`, '&flow_id=old-value', '&flow_id=one&flow_id=two']) {
      const nextUrl = new URL(`https://myaccount.chefu.co.za${path}?returnTo=%2Faccount&prompt=select_account${marker}`);
      const original = nextUrl.href;
      const response = await middleware({ nextUrl, headers: new Headers() });
      assert.equal(response.status, 200);
      assert.equal(response.headers.has('location'), false);
      assert.equal(nextUrl.href, original);
      const nonce = response.request.headers.get('x-nonce');
      assert.match(nonce, /^[A-Za-z0-9+/]{22}==$/);
      nonces.add(nonce);
      assert.ok(response.headers.get('Content-Security-Policy').includes(`'nonce-${nonce}'`));
      assert.equal(response.request.headers.get('Content-Security-Policy'), response.headers.get('Content-Security-Policy'));
      assert.equal(response.headers.get('X-Frame-Options'), 'DENY');
      assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
      assert.ok(response.headers.get('x-request-id'));
      const invalid = new URL(nextUrl);
      invalid.searchParams.set('returnTo', 'https://attacker.test/');
      assert.equal((await middleware({ nextUrl: invalid, headers: new Headers() })).status, 400);
    }
  }
  assert.equal(nonces.size, 12);
});

test('auth navigation drops legacy flow IDs and preserves the complete OAuth return target', () => {
  const { preserveAuthParams } = load('lib/chefu-account.ts', {
    './redirect-policy': {}, './auth-reads': {}, './recaptcha': {},
    './registration-metadata': {}, './registration-acquisition': {},
  });
  const returnTo = 'https://api.chefu.co.za/oauth/authorize?client_id=cloudence-mobile&state=original-state&nonce=original-nonce&code_challenge=original-challenge&code_challenge_method=S256';
  const expected = { app: 'cloudence', returnTo, next: '/account', prompt: 'select_account' };
  const params = new URLSearchParams({ ...expected, flow_id: 'legacy-value' });
  for (const path of ['/login', '/register', '/forgot-password']) {
    const url = new URL(preserveAuthParams(path, params), 'https://myaccount.chefu.co.za');
    assert.equal(url.pathname, path);
    assert.deepEqual(Object.fromEntries(url.searchParams), expected);
    assert.equal(preserveAuthParams(path, new URLSearchParams()), path);
  }
  assert.equal(params.get('flow_id'), 'legacy-value');
});

test('mobile callbacks keep their own strict response headers without registry reads', async () => {
  const response = { headers: new Headers({ 'Content-Security-Policy': "default-src 'none'", 'Referrer-Policy': 'no-referrer' }) };
  const { middleware } = load('middleware.ts', {
    'next/server': { NextResponse: { next: () => response } },
    './lib/redirect-policy': {},
    './lib/load-app-policy': { loadAppPolicy: () => assert.fail('Callbacks must not look up accounts or apps') },
  });
  assert.equal(await middleware({ nextUrl: new URL('https://myaccount.chefu.co.za/sso-callback?app=unknown') }), response);
  assert.equal(response.headers.get('Content-Security-Policy'), "default-src 'none'");
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
});
