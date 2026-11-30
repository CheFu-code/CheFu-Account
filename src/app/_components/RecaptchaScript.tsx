"use client";

import Script from "next/script";
import { markRecaptchaScriptFailed, markRecaptchaScriptReady } from "../../lib/recaptcha";

export function RecaptchaScript({ nonce }: { nonce?: string }) {
    const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY?.trim();
    if (!siteKey) return null;
    return (
        <Script
            id="google-recaptcha"
            nonce={nonce}
            src={`https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(siteKey)}`}
            strategy="afterInteractive"
            onReady={markRecaptchaScriptReady}
            onError={markRecaptchaScriptFailed}
        />
    );
}
