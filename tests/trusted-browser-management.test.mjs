import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

function load(file, dependencies) {
    const loaded = { exports: {} };
    const source = ts.transpileModule(fs.readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    vm.runInNewContext(source, { module: loaded, exports: loaded.exports,
        require: name => { assert.ok(name in dependencies, name); return dependencies[name]; } });
    return loaded.exports;
}
const section = 'app/account/_components/sections/';
const elements = node => !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(elements)];

test('trusted-browser management displays identity, trust time, last use, expiry and current browser', async () => {
    const actions = [], Button = ({ children, ...props }) => jsx.jsx('button', { ...props, children });
    const { TrustedBrowsersPanel } = load(`${section}TrustedBrowsersPanel.tsx`, {
        'react/jsx-runtime': jsx, 'lucide-react': { Loader2: () => null, MonitorSmartphone: () => null, RotateCcw: () => null, Trash2: () => null },
        '../AccountPrimitives': { AccountButton: Button, AccountPanel: ({ children }) => jsx.jsx('section', { children }) },
    });
    const security = { trustedDevices: [{ id: 'device-1', deviceName: 'Chrome on Windows', createdAt: 1700000000000,
        lastSeenAt: 1700100000000, expiresAt: 1707776000000, isCurrent: true }],
        isLoadingTrustedDevices: false, revokingTrustedDevice: false, reauthenticationOpen: false, isRevokingTrustedDevices: false,
        loadTrustedDevices: async () => { actions.push('refresh'); }, revokeTrustedDevice: async id => { actions.push(id || 'all'); } };
    const tree = TrustedBrowsersPanel({ security });
    const html = renderToStaticMarkup(tree);
    for (const text of ['Chrome on Windows', 'This browser', 'Trusted', 'Last used', 'Expires', '90 days']) assert.ok(html.includes(text), text);
    const buttons = elements(tree).filter(node => node.type === Button);
    assert.equal(buttons.length, 3);
    for (const button of buttons) await button.props.onClick();
    assert.deepEqual(actions, ['refresh', 'all', 'device-1']);
    security.reauthenticationOpen = true; security.isRevokingTrustedDevices = true;
    assert.ok(elements(TrustedBrowsersPanel({ security })).filter(node => node.type === Button).slice(1).every(node => node.props.disabled));
});

test('revocation sends the fresh reauthentication proof and refreshes only after success', async () => {
    for (const success of [true, false]) {
        const requests = [], progress = [], notices = [];
        let refreshes = 0;
        const { useTrustedDeviceRevocation: createRevocationFixture } = load(`${section}useTrustedDeviceRevocation.ts`, {
            react: { useState: () => [false, value => progress.push(value)] },
            "../../../../lib/toast": { toast: { success: message => notices.push(message) } },
            '../../../../lib/chefu-account': { apiUrl: path => path },
            '../../../../lib/auth-reads': { authMutationFetch: async (url, options) => {
                requests.push({ url, ...options, body: JSON.parse(options.body) });
                return { ok: success, json: async () => ({ message: 'Please verify again.' }) };
            } },
            './mfa-security-utils': { formatApiError: data => data.message },
        });
        const hook = createRevocationFixture('root', 'device-1', async () => { refreshes++; });
        const pending = hook.performTrustedDeviceRevocation('fresh-mfa-proof');
        if (success) await pending;
        else await assert.rejects(pending, /verify again/);
        assert.deepEqual(requests[0].body, { reauthToken: 'fresh-mfa-proof', deviceId: 'device-1' });
        assert.equal(requests[0].credentials, 'include');
        assert.equal(requests[0].method, 'DELETE');
        assert.deepEqual(progress, [true, false]);
        assert.equal(refreshes, Number(success));
        assert.equal(notices.length, Number(success));
    }
});
