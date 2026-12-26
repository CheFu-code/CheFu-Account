const CALLBACK_URL = "https://myaccount.chefu.co.za/sso-callback";
const ISSUER = "https://api.chefu.co.za";
const RESPONSE_KEYS = new Set(["code", "state", "iss", "error", "error_description"]);
const OPAQUE_VALUE = /^[A-Za-z0-9._~:-]{16,512}$/;

// Keep the HTTPS OAuth redirect URI unchanged. Android receives an explicit
// intent for Cloudence's existing HTTPS intent filter, never a caller's target.
export function cloudenceCallbackIntent(params: URLSearchParams): string | null {
    for (const key of params.keys()) {
        if (!RESPONSE_KEYS.has(key) || params.getAll(key).length !== 1) return null;
    }
    if (!OPAQUE_VALUE.test(params.get("state") || "")) return null;
    if (params.has("iss") && params.get("iss") !== ISSUER) return null;
    const code = params.get("code");
    const error = params.get("error");
    if (params.has("code") === params.has("error")) return null;
    if (code !== null && (!OPAQUE_VALUE.test(code) || params.has("error_description"))) return null;
    if (error !== null && !/^[a-z_]{1,64}$/.test(error)) return null;
    const description = params.get("error_description");
    if (description !== null && (description.length > 1024 || /[\u0000-\u001f\u007f]/.test(description))) return null;

    const callback = new URL(CALLBACK_URL);
    callback.search = params.toString();
    return `intent://${callback.host}${callback.pathname}${callback.search}#Intent;scheme=https;package=za.co.chefu.cloudence;end`;
}

function escapeHtml(value: string) {
    return value.replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[character] ?? character);
}

export function cloudenceCallbackHtml(intent: string | null, nonce: string) {
    const title = intent ? "Continue in Cloudence" : "Sign-in link unavailable";
    const message = intent
        ? "Open Cloudence to finish signing in. If it does not open automatically, use the button below."
        : "Close this tab and start sign-in again from the Cloudence app.";
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<meta name="referrer" content="no-referrer"><title>${title}</title>
<style nonce="${escapeHtml(nonce)}">
:root{color-scheme:light dark}*{box-sizing:border-box}
body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;background:#f5f5f5;color:#171717;font:16px/1.6 system-ui,sans-serif}
main{width:100%;max-width:420px;padding:28px;border:1px solid #ddd;border-radius:16px;background:#fff}
h1{margin:0 0 12px;font-size:24px;line-height:1.3}p{margin:0 0 20px;color:#525252}
a{display:block;padding:12px 16px;border-radius:8px;background:#171717;color:#fff;text-align:center;text-decoration:none;font-weight:600}
a:focus-visible{outline:3px solid #737373;outline-offset:4px}small{display:block;margin-top:20px;color:#525252}
@media(prefers-color-scheme:dark){body{background:#111;color:#fff}main{background:#191919;border-color:#333}p,small{color:#bbb}a{background:#fff;color:#111}}
</style></head><body><main><h1>${title}</h1><p>${message}</p>
${intent ? `<a href="${escapeHtml(intent)}" rel="noreferrer">Open Cloudence</a><small>If this stays open, allow Cloudence to open supported links in your phone's app settings, then try signing in again.</small>` : ""}
</main>${intent ? `<script nonce="${escapeHtml(nonce)}">if (/Android/i.test(navigator.userAgent)) { window.location.replace(${JSON.stringify(intent).replace(/</g, "\\u003c")}); }</script>` : ""}
</body></html>`;
}
