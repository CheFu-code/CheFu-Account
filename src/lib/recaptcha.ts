export type RecaptchaAction = "login" | "register" | "forgot_password" | "reset_password";

let scriptFailed = false;
export function markRecaptchaScriptFailed() {
    scriptFailed = true;
}
export function markRecaptchaScriptReady() {
    scriptFailed = false;
}

export async function executeRecaptcha(action: RecaptchaAction): Promise<string> {
    const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY?.trim();
    if (!siteKey || typeof window === "undefined") {
        throw new Error("Security verification is unavailable. Please try again later.");
    }
    return new Promise((resolve, reject) => {
        let poll: ReturnType<typeof setTimeout> | undefined;
        let settled = false;
        const finish = (token?: string) => {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            clearTimeout(poll);
            if (token) resolve(token);
            else reject(new Error("Security verification failed to load or complete. Please try again."));
        };
        const timeout = setTimeout(() => finish(), 15_000);
        const wait = () => {
            if (settled) return;
            if (scriptFailed) { finish(); return; }
            const api = window.grecaptcha;
            if (!api) { poll = setTimeout(wait, 50); return; }
            try {
                api.ready(() => {
                    if (settled) return;
                    try {
                        void api.execute(siteKey, { action }).then(
                            token => finish(typeof token === "string" && token.trim() ? token : undefined),
                            () => finish(),
                        );
                    } catch { finish(); }
                });
            } catch { finish(); }
        };
        wait();
    });
}
