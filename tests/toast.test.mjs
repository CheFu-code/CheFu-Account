import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import * as jsx from "react/jsx-runtime";
import * as icons from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./cache-harness.mjs";

const client = () => load("lib/toast.ts", {}, { window: {} });

test("notifications cannot leak between server requests", () => {
    const { toast, toastStore } = load("lib/toast.ts");
    assert.equal(toast.error("Private account message"), 0);
    assert.equal(toastStore.getSnapshot().length, 0);
    assert.equal(toastStore.getSnapshot(), toastStore.getServerSnapshot());
});

test("messages publish immutable snapshots and can be dismissed independently", () => {
    const { toast, toastStore } = client();
    let notices = 0;
    const unsubscribe = toastStore.subscribe(() => { notices++; });
    const first = toast.success("Saved"), before = toastStore.getSnapshot();
    const second = toast.error("Try again", { description: "The request failed." });
    assert.notEqual(first, second);
    assert.equal(before.length, 1);
    assert.equal(toastStore.getSnapshot().length, 2);
    toast.dismiss(first);
    assert.equal(toastStore.getSnapshot()[0].id, second);
    assert.equal(notices, 3);
    toast.dismiss(first);
    assert.equal(notices, 3, "missing IDs must not notify or clear other messages");
    unsubscribe(); toast.dismiss();
    assert.equal(notices, 3);
    assert.equal(toastStore.getSnapshot().length, 0);
});

test("the queue is bounded and Retry actions persist until the user acts", () => {
    const { toast, toastStore } = client();
    for (let i = 0; i < 10; i++) toast.info(`Message ${i}`);
    assert.equal(toastStore.getSnapshot().length, 5);
    assert.equal(toastStore.getSnapshot()[0].message, "Message 5");
    let requests = 0;
    toast.error("Unable to load", { action: { label: "Retry", onClick: () => { requests++; } } });
    const message = toastStore.getSnapshot().at(-1);
    assert.equal(message.duration, 0);
    assert.equal(requests, 0, "notifications never initiate a retry themselves");
    message.action.onClick(); assert.equal(requests, 1);
    assert.equal(toastStore.getServerSnapshot().length, 0);
});

function card(react = React, api = client().toast, globals = {}) {
    const testModule = { exports: {} };
    const source = ts.transpileModule(fs.readFileSync(new URL("../src/app/_components/toast/ToastCard.tsx", import.meta.url), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const dependencies = { react, "react/jsx-runtime": jsx, "lucide-react": icons,
        "../../../lib/toast": { toast: api }, "./toast.module.css": { default: { card: "card", action: "action", close: "close" } } };
    vm.runInNewContext(source, { module: testModule, exports: testModule.exports, Error, setTimeout, clearTimeout, ...globals,
        require: name => { assert.ok(name in dependencies, name); return dependencies[name]; } });
    return testModule.exports.ToastCard;
}

test("messages are escaped text, errors are announced, and actions never become submit buttons", () => {
    const render = card();
    const html = renderToStaticMarkup(React.createElement(render, { hidden: false,
        item: { id: 1, kind: "error", message: "<script>bad()</script>", description: "<b>Details</b>", duration: 0,
            action: { label: "Retry", onClick() { assert.fail("Rendering must not run an action"); } } } }));
    assert.match(html, /role="alert"/);
    assert.match(html, /&lt;script&gt;/);
    assert.doesNotMatch(html, /<script>/);
    assert.match(html, /aria-label="Dismiss notification"/);
    assert.equal((html.match(/type="button"/g) ?? []).length, 2);
});

function hooks() {
    const cells = [], effects = [];
    let cursor = 0;
    return {
        react: {
            useState(initial) {
                const index = cursor++;
                if (!(index in cells)) cells[index] = initial;
                return [cells[index], value => { cells[index] = value; }];
            },
            useRef(initial) { const index = cursor++; return cells[index] ??= { current: initial }; },
            useEffect(effect, dependencies) {
                const index = cursor++;
                if (!cells[index] || dependencies.some((value, i) => !Object.is(cells[index].dependencies[i], value))) {
                    cells[index]?.cleanup?.(); cells[index] = { dependencies };
                    effects.push(() => { cells[index].cleanup = effect(); });
                }
            },
        },
        render(callback) { cursor = 0; const value = callback(); while (effects.length) effects.shift()(); return value; },
    };
}
function elements(node) {
    if (!node || typeof node !== "object") return [];
    if (Array.isArray(node)) return node.flatMap(elements);
    return [node, ...elements(node.props?.children)];
}

test("hover, focus and hidden tabs pause expiry without resetting the remaining reading time", () => {
    const h = hooks(), timers = new Map(), dismissed = [];
    let now = 0, nextId = 0;
    const Toast = card(h.react, { dismiss: id => dismissed.push(id) }, {
        Date: { now: () => now },
        setTimeout: (callback, delay) => { const id = ++nextId; timers.set(id, { callback, delay }); return id; },
        clearTimeout: id => timers.delete(id),
    });
    const item = { id: 1, kind: "success", message: "Saved", duration: 6000 };
    const render = (hidden = false) => h.render(() => Toast({ item, hidden }));
    render(); now = 2000;
    render().props.onMouseEnter(); render();
    assert.equal(timers.size, 0);
    now = 20000;
    render().props.onFocusCapture(); render();
    render().props.onMouseLeave(); render();
    assert.equal(timers.size, 0, "keyboard focus still pauses expiry after the pointer leaves");
    render().props.onBlurCapture({ currentTarget: { contains: () => false }, relatedTarget: null });
    render(true); assert.equal(timers.size, 0);
    render();
    const timer = [...timers.values()][0];
    assert.equal(timer.delay, 4000);
    timer.callback();
    assert.deepEqual(dismissed, [1]);
});

test("toast actions block duplicate requests and dismiss only after the action finishes", async () => {
    const h = hooks(), dismissed = [];
    let requests = 0, finish;
    const Toast = card(h.react, { dismiss: id => dismissed.push(id), error: () => assert.fail("Unexpected action failure") });
    const item = { id: 7, kind: "error", message: "Load failed", duration: 0,
        action: { label: "Retry", onClick: () => { requests++; return new Promise(resolve => { finish = resolve; }); } } };
    const render = () => h.render(() => Toast({ item, hidden: false }));
    const action = () => elements(render()).find(node => node.props.className === "action");
    action().props.onClick(); action().props.onClick();
    assert.equal(requests, 1);
    assert.equal(action().props.disabled, true);
    assert.deepEqual(dismissed, []);
    finish(); await new Promise(setImmediate);
    assert.deepEqual(dismissed, [7]);
});

test("a rejected toast action remains retryable and reports its failure", async () => {
    const h = hooks(), failures = [];
    const Toast = card(h.react, { dismiss: () => assert.fail("A failed action must stay available"),
        error: (...args) => failures.push(args) });
    const item = { id: 2, kind: "error", message: "Load failed", duration: 0,
        action: { label: "Retry", onClick: async () => { throw new Error("Still offline"); } } };
    const action = () => elements(h.render(() => Toast({ item, hidden: false }))).find(node => node.props.className === "action");
    action().props.onClick(); await new Promise(setImmediate);
    assert.equal(failures.length, 1);
    assert.equal(failures[0][1].description, "Still offline");
    assert.equal(action().props.disabled, false);
});
