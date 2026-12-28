import assert from "node:assert/strict";
import { test } from "node:test";
import { load, pageCacheFixture } from "./cache-harness.mjs";

const flush = () => new Promise(setImmediate);
const identity = uid => ({ status: 200, data: {
    user: { uid, email: `${uid}@example.test` }, profile: { fullname: uid },
} });
const response = email => ({ ok: true, status: 200, json: async () => ({
    accounts: [{ slot: null, email, active: true }],
}) });

function fixture() {
    const timers = new Map(), requests = [];
    let now = 0, nextId = 0;
    const globals = {
        Error, process: { env: {} },
        setTimeout(callback, delay) {
            const id = ++nextId;
            timers.set(id, { callback, at: now + delay });
            return id;
        },
        clearTimeout: id => timers.delete(id),
        fetch(url, options) {
            return new Promise((resolve, reject) => {
                requests.push({ url, ...options, resolve });
                options.signal.addEventListener("abort", () => reject(options.signal.reason), { once: true });
            });
        },
    };
    const reads = load("lib/auth-reads.ts", {}, globals);
    const { cache, disk } = pageCacheFixture({ reads });
    const api = load("lib/chefu-account.ts", {
        "./redirect-policy": {}, "./auth-reads": reads, "./recaptcha": {},
        "./registration-metadata": {}, "./registration-acquisition": {},
    }, globals);
    const data = load("lib/account-data-api.ts", {
        "./chefu-account": api, "./account-page-cache": cache, "./auth-reads": reads,
    });
    return { api, data, reads, cache, disk, requests, timers, advance(ms) {
        now += ms;
        for (const [id, timer] of timers) {
            if (timer.at <= now) { timers.delete(id); timer.callback(); }
        }
    } };
}

test("account-page loads tolerate a response beyond three seconds and still share one request", async () => {
    const f = fixture();
    await f.cache.readAccountPage("root", async () => identity("alice"));
    const pending = Promise.all([f.data.readAccountSessions("root"), f.data.readAccountSessions("root")]);
    void pending.catch(() => {});
    await flush();
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].credentials, "include");
    assert.equal(f.requests[0].cache, "no-store");
    f.advance(4_000);
    assert.equal(f.requests[0].signal.aborted, false);
    f.requests[0].resolve(response("alice@example.test"));
    const lists = await pending;
    assert.equal(lists[0][0].email, "alice@example.test");
    assert.equal(lists[1][0].email, "alice@example.test");
    await f.data.readAccountSessions("root");
    assert.equal(f.requests.length, 1, "successful reads remain cached");
    assert.equal(f.timers.size, 0);
});

test("a timed-out account-page load has a useful error and permits one explicit retry", async () => {
    const f = fixture();
    await f.cache.readAccountPage("root", async () => identity("alice"));
    const pending = f.data.readAccountSessions("root");
    const failed = assert.rejects(pending, /Timed out.*saved accounts.*try again/);
    await flush();
    f.advance(15_000);
    await failed;
    await flush();
    assert.equal(f.requests.length, 1, "timeouts do not cause automatic requests");
    const retry = f.data.readAccountSessions("root");
    await flush();
    assert.equal(f.requests.length, 2, "rejected promises must leave the memory cache");
    f.requests[1].resolve(response("alice@example.test"));
    assert.equal((await retry)[0].email, "alice@example.test");
    assert.equal(f.timers.size, 0);
});

test("login's optional chooser retains its short deadline without automatic retries", async () => {
    const f = fixture();
    const pending = f.api.listChefuAccountSessions("root");
    const failed = assert.rejects(pending, /Timed out.*saved accounts/);
    await flush();
    f.advance(3_000);
    await failed;
    assert.equal(f.requests[0].signal.aborted, true);
    assert.equal(f.requests.length, 1);
    assert.equal(f.timers.size, 0);
});

test("switching accounts still aborts old loads and cannot cache the previous identity's list", async () => {
    const f = fixture();
    await f.cache.readAccountPage("root", async () => identity("alice"));
    const pending = f.data.readAccountSessions("root");
    const cancelled = assert.rejects(pending);
    await flush();
    f.reads.invalidateAuthReads();
    await cancelled;
    assert.equal(f.requests[0].signal.aborted, true);
    assert.equal(f.cache.accountPageIdentity(), null);
    await f.cache.readAccountPage("root", async () => identity("bob"));
    const current = f.data.readAccountSessions("root");
    await flush();
    f.requests[1].resolve(response("bob@example.test"));
    assert.equal((await current)[0].email, "bob@example.test");
    assert.equal(JSON.stringify([...f.disk.values.values()]).includes("alice@example.test"), false);
});

test("a late rejection cannot evict a newer shared read", async () => {
    const { ReadCache } = load("lib/read-cache.ts");
    const cache = new ReadCache();
    let reject;
    const old = cache.read("list", () => new Promise((_resolve, fail) => { reject = fail; }));
    const failed = assert.rejects(old);
    await flush();
    cache.invalidate();
    assert.equal(await cache.read("list", async () => "fresh"), "fresh");
    reject(new Error("Old request failed"));
    await failed;
    assert.equal(await cache.read("list", () => assert.fail("Fresh cache was evicted")), "fresh");
});

function ControllerFixture(error) {
    const notifications = [], effects = [];
    const reads = load("lib/auth-reads.ts", {}, { Error });
    let states = 0, retries = 0;
    const { useAccountController } = load("app/account/_components/useAccountController.ts", {
        react: {
            useState: value => [states++ === 0 ? identity("alice").data : value, () => {}],
            useMemo: callback => callback(), useEffect: callback => { effects.push(callback); },
        },
        "next/navigation": {
            useRouter: () => ({}), usePathname: () => "/account", useSearchParams: () => new URLSearchParams(),
        },
        "@tanstack/react-query": { useQuery: () => ({ error: error(reads), refetch: async () => { retries++; } }) },
        "../../../lib/toast": { toast: { error: (...args) => notifications.push(args) } },
        "./account-data": { navItems: [], defaultEmailPreferences: {}, defaultPrivacyPreferences: {} },
        "./preview-account": {}, "./useAccountLoad": { useAccountLoad: () => ({ status: "ready", retry() {} }) },
        "./useProfileSave": { useProfileSave: () => ({}) },
        "../../../lib/account-data-api": {},
        "../../../lib/account-page-cache": { subscribePageInvalidation: () => () => {} },
        "../../../lib/auth-reads": reads,
        "../../../lib/chefu-account": { resolveChefuApp: () => "root" },
    }, { Error, process: { env: {} } });
    useAccountController();
    for (const effect of effects) effect();
    return { notifications, retries: () => retries };
}

test("intentional cancellation does not show an account-loading failure toast", () => {
    for (const error of [() => new DOMException("Aborted without a reason", "AbortError"),
        reads => new reads.SupersededAuthReadError()]) {
        assert.equal(ControllerFixture(error).notifications.length, 0);
    }
});

test("a genuine account-loading error offers an explicit retry", async () => {
    const f = ControllerFixture(() => new Error("Timed out while loading your saved accounts. Please try again."));
    assert.equal(f.notifications.length, 1);
    const [title, options] = f.notifications[0];
    assert.equal(title, "We couldn't load your other accounts.");
    assert.equal(options.description, "You can keep using this account.");
    assert.equal(options.action.label, "Retry");
    assert.equal(f.retries(), 0);
    await options.action.onClick();
    assert.equal(f.retries(), 1);
});
