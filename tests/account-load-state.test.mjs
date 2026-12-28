import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as jsx from "react/jsx-runtime";
import { load, pageCacheFixture } from "./cache-harness.mjs";

const flush = () => new Promise(setImmediate);
const account = uid => ({ user: { uid }, profile: { fullname: uid } });

function hooks() {
    const cells = [], effects = [];
    let cursor = 0;
    return {
        react: {
            useState(initial) {
                const index = cursor++;
                if (!(index in cells)) cells[index] = initial;
                return [cells[index], next => { cells[index] = typeof next === "function" ? next(cells[index]) : next; }];
            },
            useRef(initial) { const index = cursor++; return cells[index] ??= { current: initial }; },
            useEffect(effect, dependencies) {
                const index = cursor++;
                if (!cells[index] || dependencies.some((value, i) => !Object.is(cells[index].dependencies[i], value))) {
                    cells[index]?.cleanup?.();
                    cells[index] = { dependencies };
                    effects.push(() => { cells[index].cleanup = effect(); });
                }
            },
        },
        render(callback) {
            cursor = 0;
            const result = callback();
            while (effects.length) effects.shift()();
            return result;
        },
        unmount() { for (const cell of cells) cell?.cleanup?.(); },
    };
}

function fixture() {
    const harness = hooks(), requests = [], redirects = [], hydrated = [];
    const reads = load("lib/auth-reads.ts", {}, { Error });
    const { cache } = pageCacheFixture({ reads });
    const api = load("lib/account-read.ts", {
        "./chefu-account": { apiUrl: path => path }, "./account-page-cache": cache,
    }, { Error, fetch: (url, options) => new Promise((resolve, reject) => {
        requests.push({ url, ...options, resolve });
        options.signal.addEventListener("abort", () => reject(options.signal.reason), { once: true });
    }) });
    const router = { replace: path => redirects.push(path) };
    const { useAccountLoad } = load("app/account/_components/useAccountLoad.ts", {
        react: harness.react, "next/navigation": { useRouter: () => router },
        "../../../lib/account-read": api, "../../../lib/auth-reads": reads,
        "../../../lib/account-page-cache": cache,
    }, { Error });
    let current = null;
    return {
        requests, redirects, hydrated, reads, harness,
        current: () => current,
        render: (appId = "root", preview) => harness.render(() => useAccountLoad(appId,
            data => { current = data; hydrated.push(data); }, () => "/account?section=security",
            () => { current = null; }, preview)),
        respond(index, status = 200, data = account("alice")) {
            requests[index].resolve({ ok: status >= 200 && status < 300, status, json: async () => data });
        },
    };
}

test("a pending account check stays loading and successful hydration makes it ready with one request", async () => {
    const f = fixture();
    assert.equal(f.render().status, "loading");
    await flush();
    assert.equal(f.render().status, "loading");
    assert.equal(f.requests.length, 1);
    f.respond(0);
    await flush();
    assert.equal(f.render().status, "ready");
    assert.equal(f.current().user.uid, "alice");
    assert.equal(f.requests.length, 1);
});

for (const status of [401, 403]) test(`${status} stays redirecting until navigation, without flashing a failure or retrying`, async () => {
    const f = fixture();
    f.render(); await flush();
    f.respond(0, status, null); await flush();
    assert.equal(f.render().status, "redirecting");
    assert.equal(f.current(), null);
    assert.deepEqual(f.redirects, ["/login?returnTo=%2Faccount%3Fsection%3Dsecurity"]);
    await flush();
    assert.equal(f.render().status, "redirecting");
    assert.equal(f.requests.length, 1);
});

test("session invalidation hides the rendered identity without a failure or automatic request", async () => {
    const f = fixture();
    f.render(); await flush(); f.respond(0); await flush();
    assert.equal(f.render().status, "ready");
    f.reads.invalidateAuthReads();
    assert.equal(f.current(), null);
    assert.equal(f.render().status, "interrupted");
    await flush();
    assert.equal(f.requests.length, 1);
});

test("an invalidated in-flight read cannot restore the previous account, and manual recovery loads once", async () => {
    const f = fixture();
    f.render(); await flush();
    f.reads.invalidateAuthReads(); await flush();
    assert.equal(f.requests[0].signal.aborted, true);
    assert.equal(f.render().status, "interrupted");
    assert.equal(f.requests.length, 1);
    f.respond(0, 200, account("alice")); await flush();
    assert.equal(f.hydrated.length, 0);
    f.render().retry();
    assert.equal(f.render().status, "loading");
    await flush();
    assert.equal(f.requests.length, 2);
    f.respond(1, 200, account("bob")); await flush();
    assert.equal(f.render().status, "ready");
    assert.equal(f.current().user.uid, "bob");
});

test("a genuine server failure shows an error and retries only after an explicit action", async () => {
    const f = fixture();
    f.render(); await flush(); f.respond(0, 503); await flush();
    assert.equal(f.render().status, "error");
    await flush(); assert.equal(f.requests.length, 1);
    f.render().retry();
    assert.equal(f.render().status, "loading");
    await flush(); f.respond(1); await flush();
    assert.equal(f.render().status, "ready");
    assert.equal(f.requests.length, 2);
});

test("changing app context hides old state immediately and ignores the old request's later completion", async () => {
    const f = fixture();
    f.render(); await flush();
    assert.equal(f.render("cloudence").status, "loading");
    await flush();
    f.respond(1, 200, account("bob")); await flush();
    assert.equal(f.render("cloudence").status, "ready");
    f.respond(0); await flush();
    assert.equal(f.current().user.uid, "bob");
    assert.equal(f.requests.length, 2);
});

test("preview uses no session request and unmounted consumers cannot hydrate", async () => {
    const preview = fixture(), data = account("preview");
    preview.render("root", data); await flush();
    assert.equal(preview.render("root", data).status, "ready");
    preview.reads.invalidateAuthReads();
    assert.equal(preview.current().user.uid, "preview");
    assert.equal(preview.requests.length, 0);
    const f = fixture();
    f.render(); await flush(); f.harness.unmount(); f.respond(0); await flush();
    assert.equal(f.hydrated.length, 0);
});

test("the page reserves Account unavailable for confirmed failures and exposes recovery on interruption", () => {
    const loaded = { exports: {} }, Skeleton = () => null, Failure = () => null, Frame = () => null;
    let state;
    const code = ts.transpileModule(fs.readFileSync(new URL("../src/app/account/AccountPageClient.tsx", import.meta.url), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const dependencies = {
        "react/jsx-runtime": jsx, "./_components/AccountFrame": { AccountFrame: Frame },
        "./_components/AccountHomePanel": {}, "./_components/AccountSettingsForm": {},
        "./_components/AccountHomeSkeleton": { AccountHomeSkeleton: Skeleton },
        "./_components/AccountLoadError": { AccountLoadError: Failure },
        "./_components/useAccountController": { useAccountController: () => state },
    };
    vm.runInNewContext(code, { module: loaded, exports: loaded.exports, require: name => {
        assert.ok(name in dependencies, name); return dependencies[name];
    } });
    const render = loaded.exports.AccountPageClient, retry = () => {};
    for (const status of ["loading", "redirecting", "interrupted", "ready"]) {
        state = { loadStatus: status, account: null, retryAccount: retry };
        const view = render();
        assert.equal(view.type, Skeleton);
        assert.equal(view.props.onRetry, status === "interrupted" ? retry : undefined);
    }
    state = { loadStatus: "error", account: null, retryAccount: retry };
    assert.equal(render().type, Failure);
    assert.equal(render().props.onRetry, retry);
});
