import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { readCurrentAccount } from "../../../lib/account-read";
import { subscribePageInvalidation } from "../../../lib/account-page-cache";
import { SupersededAuthReadError } from "../../../lib/auth-reads";
import type { ChefuAppId } from "../../../lib/chefu-account";
import type { AccountResponse } from "./account-types";

type LoadStatus = "loading" | "ready" | "redirecting" | "interrupted" | "error";

export function useAccountLoad(
    appId: ChefuAppId,
    hydrate: (data: AccountResponse) => void,
    currentPath: () => string,
    clearAccount: () => void,
    preview?: AccountResponse,
) {
    const router = useRouter();
    const [attempt, setAttempt] = useState(0);
    const [state, setState] = useState<{ appId: ChefuAppId; attempt: number; status: LoadStatus }>({ appId, attempt, status: "loading" });
    const callbacks = useRef({ hydrate, currentPath, clearAccount });
    callbacks.current = { hydrate, currentPath, clearAccount };
    useEffect(() => {
        let cancelled = false;
        const update = (status: LoadStatus) => {
            if (!cancelled) setState({ appId, attempt, status });
        };
        update("loading");
        const unsubscribe = subscribePageInvalidation(identityChanged => {
            if (!identityChanged || preview || cancelled) return;
            // Keep old identity data hidden while the existing navigation or
            // reload finishes. Invalidations must not start extra API requests.
            callbacks.current.clearAccount();
            update("interrupted");
        });
        async function load() {
            try {
                if (preview) {
                    if (!cancelled) callbacks.current.hydrate(preview);
                    update("ready");
                    return;
                }
                const result = await readCurrentAccount(appId);
                if (cancelled) return;
                if (result.status === 401 || result.status === 403) {
                    update("redirecting");
                    router.replace(`/login?returnTo=${encodeURIComponent(callbacks.current.currentPath())}`);
                    return;
                }
                if (!result.data) throw new Error("The server returned an empty account.");
                callbacks.current.hydrate(result.data);
                update("ready");
            } catch (error) {
                if (cancelled) return;
                const interrupted = error instanceof SupersededAuthReadError ||
                    (error instanceof Error && error.name === "AbortError");
                update(interrupted ? "interrupted" : "error");
            }
        }
        void load();
        return () => { cancelled = true; unsubscribe(); };
    }, [appId, router, preview, attempt]);
    // Hide the previous app's state before the new effect starts, too.
    const status = state.appId === appId && state.attempt === attempt ? state.status : "loading";
    return { status, retry: () => setAttempt(current => current + 1) };
}
