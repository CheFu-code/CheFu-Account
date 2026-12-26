import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import ts from "typescript";

const helperPath = "lib/cloudence-callback.ts";
function load(path) {
    const loaded = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(code, {
        module: loaded, exports: loaded.exports, URL, URLSearchParams, Response,
        crypto: webcrypto, btoa: value => Buffer.from(value, "binary").toString("base64"),
        require: name => { assert.equal(name, "../../lib/cloudence-callback"); return load(helperPath); },
    });
    return loaded.exports;
}
const { cloudenceCallbackIntent } = load(helperPath);
const { GET } = load("app/sso-callback/route.ts");
const success = () => new URLSearchParams({
    code: "a".repeat(43), state: "00000001-1111-4222-8333-444444444444", iss: "https://api.chefu.co.za",
});
function callbackRequest(params, headers) {
    return new Request(`https://myaccount.chefu.co.za/sso-callback?${params}`, { headers });
}

test("Cloudence recovery binds the original HTTPS response to only its Android package", () => {
    for (const legacy of [false, true]) {
        const params = success();
        if (legacy) params.delete("iss");
        const intent = cloudenceCallbackIntent(params);
        assert.ok(intent.startsWith("intent://myaccount.chefu.co.za/sso-callback?"));
        assert.ok(intent.endsWith("#Intent;scheme=https;package=za.co.chefu.cloudence;end"));
        const callback = new URL(intent.replace(/^intent:/, "https:").split("#Intent;")[0]);
        assert.deepEqual([...callback.searchParams], [...params]);
        assert.equal(callback.origin, "https://myaccount.chefu.co.za");
        assert.equal(callback.pathname, "/sso-callback");
    }
});

test("duplicate fields, unexpected targets and malformed responses never produce an app intent", () => {
    const invalid = [new URLSearchParams()];
    for (const key of ["code", "state", "iss", "error", "error_description"]) {
        const params = success(); params.append(key, "one"); params.append(key, "two"); invalid.push(params);
    }
    for (const [key, value] of [
        ["returnTo", "https://attacker.test/"], ["redirect_uri", "attacker://callback"],
        ["package", "attacker.app"], ["iss", "https://api.chefu.co.za.attacker.test"],
        ["iss", "https://api.chefu.co.za/"], ["state", "short"], ["state", "a".repeat(513)],
        ["code", ""], ["error", "access_denied"], ["error_description", "unexpected"],
    ]) {
        const params = success(); params.set(key, value); invalid.push(params);
    }
    const malformedError = success(); malformedError.delete("code"); malformedError.set("error", "invalid error"); invalid.push(malformedError);
    for (const params of invalid) assert.equal(cloudenceCallbackIntent(params), null, params.toString());
});

test("the recovery route is private, uncached and contains no Account layout or third-party scripts", async () => {
    const suppliedNonce = Buffer.alloc(16, 1).toString("base64");
    const response = GET(callbackRequest(success(), { "x-nonce": suppliedNonce }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
    assert.equal(response.headers.get("cdn-cache-control"), "no-store");
    assert.equal(response.headers.get("vercel-cdn-cache-control"), "no-store");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.match(response.headers.get("x-robots-tag"), /noindex/);
    const nonce = response.headers.get("content-security-policy").match(/script-src 'nonce-([^']+)'/)[1];
    assert.notEqual(nonce, suppliedNonce);
    assert.match(nonce, /^[A-Za-z0-9+/]{22}==$/);
    assert.ok(response.headers.get("content-security-policy").includes("default-src 'none'"));
    assert.equal(response.headers.has("set-cookie"), false);
    assert.equal(response.headers.has("location"), false);
    assert.ok(response.headers.get("x-request-id"));
    const html = await response.text();
    assert.ok(html.includes("Open Cloudence"));
    assert.ok(html.includes(`nonce="${nonce}"`));
    assert.match(html, /window\.location\.replace\(/);
    assert.doesNotMatch(html, /<script[^>]+src=|analytics|recaptcha|localStorage|sessionStorage|fetch\(/i);
});

test("OAuth errors retain state and issuer and cannot inject markup or intent fields", async () => {
    const params = success(); params.delete("code"); params.set("error", "access_denied");
    const description = '</script><img src=x onerror=alert(1)>#Intent;package=attacker.app;end';
    params.set("error_description", description);
    const response = GET(callbackRequest(params));
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.doesNotMatch(html, /<img|<script[^>]*src=|#Intent;package=attacker/);
    const intent = cloudenceCallbackIntent(params);
    assert.equal((intent.match(/#Intent;/g) || []).length, 1);
    const restored = new URL(intent.replace(/^intent:/, "https:").split("#Intent;")[0]);
    assert.deepEqual([...restored.searchParams], [...params]);
    params.set("error_description", "a".repeat(1025));
    assert.equal(cloudenceCallbackIntent(params), null);
    params.set("error_description", "line\nbreak");
    assert.equal(cloudenceCallbackIntent(params), null);
});

test("missing or invalid callbacks show a recovery message without reflecting input", async () => {
    const params = success(); params.set("state", "SENSITIVE-invalid-value<");
    const response = GET(callbackRequest(params));
    assert.equal(response.status, 400);
    const html = await response.text();
    assert.ok(html.includes("start sign-in again"));
    assert.doesNotMatch(html, /SENSITIVE|<script|intent:|<a /);
});

test("automatic opening uses the same fixed app intent on Android and leaves desktop browsers alone", async () => {
    const html = await GET(callbackRequest(success())).text();
    const script = html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
    for (const userAgent of ["Android Chrome", "Windows Chrome"]) {
        const opened = [];
        vm.runInNewContext(script, { navigator: { userAgent }, window: { location: { replace: href => opened.push(href) } } });
        assert.deepEqual(opened, userAgent.includes("Android") ? [cloudenceCallbackIntent(success())] : []);
    }
});
