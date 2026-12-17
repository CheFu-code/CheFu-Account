export async function credentialActionError(response: Response, fallback: string) {
    const data = await response.json().catch(() => null);
    return new Error(typeof data?.message === "string" ? data.message : fallback);
}

export function recentSignInAction(message: string) {
    if (!message.includes("Sign in again before changing your sign-in methods")) return undefined;
    return { label: "Sign in again", onClick: () => {
        const url = new URL("/login", window.location.origin);
        url.searchParams.set("prompt", "login");
        url.searchParams.set("returnTo", `${window.location.pathname}${window.location.search}`);
        window.location.assign(url.toString());
    } };
}
