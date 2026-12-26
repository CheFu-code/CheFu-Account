import { NextResponse, type NextRequest } from "next/server";
import { validateAuthRedirectParams, isKnownChefuAppParam } from "./lib/redirect-policy";
import { loadAppPolicy } from './lib/load-app-policy';

function createContentSecurityPolicy(nonce: string) {
    const developmentDirective =
        process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
    return [
        `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${developmentDirective}`,
        "base-uri 'self'",
        "frame-ancestors 'none'",
        "object-src 'none'",
        "upgrade-insecure-requests",
    ].join("; ");
}

const AUTH_REDIRECT_PATHS = new Set([
    "/forgot-password",
    "/login",
    "/logout",
    "/register",
]);

export async function middleware(request: NextRequest) {
    // The credential-bearing mobile callback owns its stricter CSP, referrer
    // and cache headers. Do not replace them with the normal Account headers.
    if (request.nextUrl.pathname === "/sso-callback") return NextResponse.next();

    const app = request.nextUrl.searchParams.get('app')?.trim().toLowerCase();
    let policy = null;
    if (app && !isKnownChefuAppParam(app)) {
        try { policy = await loadAppPolicy(app); }
        catch { return NextResponse.json({ error: 'registry_unavailable', message: 'Unable to validate this application. Please try again.' }, { status: 503 }); }
    }
    if (AUTH_REDIRECT_PATHS.has(request.nextUrl.pathname)) {
        const redirectValidation = validateAuthRedirectParams(request.nextUrl.searchParams, policy);

        if (redirectValidation && !redirectValidation.ok) {
            return NextResponse.json(
                {
                    error: "invalid_return_to",
                    message: redirectValidation.message,
                    reason: redirectValidation.reason,
                },
                { status: 400 },
            );
        }
    }

    const nonceBytes = crypto.getRandomValues(new Uint8Array(16));
    const nonce = btoa(String.fromCharCode(...nonceBytes));
    const contentSecurityPolicy = createContentSecurityPolicy(nonce);
    const requestHeaders = new Headers(request.headers);
    requestHeaders.delete('x-chefu-app-policy');
    if (policy) requestHeaders.set('x-chefu-app-policy', JSON.stringify(policy));
    requestHeaders.set("x-nonce", nonce);
    requestHeaders.set("Content-Security-Policy", contentSecurityPolicy);

    const response = NextResponse.next({
        request: { headers: requestHeaders },
    });
    response.headers.set("Content-Security-Policy", contentSecurityPolicy);
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
    response.headers.set("X-Frame-Options", "DENY");
    response.headers.set(
        "x-request-id",
        crypto.randomUUID(),
    );
    return response;
}

export const config = {
    matcher: [
        "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|css|js|map|woff|woff2)).*)",
    ],
};
