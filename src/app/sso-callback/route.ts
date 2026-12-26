import { cloudenceCallbackHtml, cloudenceCallbackIntent } from "../../lib/cloudence-callback";

export const dynamic = "force-dynamic";

// A route response avoids the Account layout's analytics, reCAPTCHA and other
// scripts on a URL carrying a short-lived authorization response. No exchange,
// account lookup, logging or persistent storage happens in this recovery page.
export function GET(request: Request) {
    const intent = cloudenceCallbackIntent(new URL(request.url).searchParams);
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    return new Response(cloudenceCallbackHtml(intent, nonce), {
        status: intent ? 200 : 400,
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store, max-age=0",
            "CDN-Cache-Control": "no-store",
            "Vercel-CDN-Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
            "X-Robots-Tag": "noindex, nofollow, noarchive",
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "x-request-id": crypto.randomUUID(),
            "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'`,
        },
    });
}
