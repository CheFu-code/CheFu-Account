type BuiltInAppId = "root" | "admin" | "merchant" | "quantum" | "infinity" | "logix" | "logix-dash" | "cloudence" | "nook" | "liftwise" | "shopyethu";
export type ChefuAppId = BuiltInAppId | (string & {});
export type RuntimeAppPolicy = { id: string; name: string; origins: string[]; clients: { id: string; redirectUris: string[]; scopes: string[] }[] };
let runtimePolicy: RuntimeAppPolicy | null = null;
export function installRuntimePolicy(policy: RuntimeAppPolicy | null) { runtimePolicy = policy; }
export function currentRuntimePolicy() { return runtimePolicy; }

export type RedirectTargetKind = "relative" | "app-origin" | "oauth-authorize";

export type RedirectValidationResult =
    | {
        ok: true;
        target: string;
        kind: RedirectTargetKind;
    }
    | {
        ok: false;
        reason: RedirectValidationReason;
        message: string;
    };

export type RedirectValidationReason =
    | "duplicate_param"
    | "invalid_app"
    | "invalid_oauth_authorize"
    | "invalid_relative_path"
    | "missing_value"
    | "too_long"
    | "untrusted_origin"
    | "unsafe_url";

type AppRedirectPolicy = {
    allowedOrigins: readonly string[];
    oauthClientIds: readonly string[];
};

type OauthClientRedirectPolicy = {
    appId: ChefuAppId;
    redirectUris: readonly string[];
};

const MAX_RETURN_TO_LENGTH = 2048;

const CHEFU_APP_RETURN_TO_POLICY: Record<BuiltInAppId, AppRedirectPolicy> = {
    shopyethu: {
        allowedOrigins: ["https://shopyethu-admin.chefu.co.za"],
        oauthClientIds: ["shopyethu-mobile"],
    },
    root: {
        allowedOrigins: [
            "https://chefu.co.za",
            "https://www.chefu.co.za",
            "https://myaccount.chefu.co.za",
        ],
        oauthClientIds: ["chefu-technologies"],
    },
    admin: {
        allowedOrigins: [
            "https://internal.chefu.co.za",
            "https://admin.chefu.co.za",
        ],
        oauthClientIds: ["chefu-admin-web"],
    },
    merchant: {
        allowedOrigins: [
            "https://merchant.chefu.co.za",
        ],
        oauthClientIds: ["chefu-merchant-web"],
    },
    quantum: {
        allowedOrigins: [
            "https://quantum.chefu.co.za",
        ],
        oauthClientIds: ["quantum-mobile", "quantum-web"],
    },
    infinity: {
        allowedOrigins: ["https://infinity.chefu.co.za"],
        oauthClientIds: ["infinity-mobile", "infinity-web"],
    },

    logix: {
        allowedOrigins: [
            "https://logix.chefu.co.za",
        ],
        oauthClientIds: [],
    },
    "logix-dash": {
        allowedOrigins: [
            "https://dashboard.logix.chefu.co.za",
        ],
        oauthClientIds: [],
    },
    cloudence: {
        allowedOrigins: ["https://cloudence.chefu.co.za"],
        oauthClientIds: ["cloudence-web", "cloudence-mobile"],
    },
    nook: {
        allowedOrigins: [],
        oauthClientIds: ["nook-mobile"],
    },
    liftwise: {
        allowedOrigins: [],
        oauthClientIds: ["liftwise-mobile", "liftwise-web"],
    },
};

const OAUTH_AUTHORIZE_ORIGINS = [
    "https://api.chefu.co.za",
];

const OAUTH_CLIENT_RETURN_TO_POLICY: Record<string, OauthClientRedirectPolicy> = {
    "shopyethu-mobile": {
        appId: "shopyethu",
        redirectUris: ["shopyethu://sso-callback"],
    },
    "chefu-admin-web": {
        appId: "admin",
        redirectUris: [
            "https://internal.chefu.co.za/auth/callback",
        ],
    },
    "chefu-merchant-web": {
        appId: "merchant",
        redirectUris: [
            "https://merchant.chefu.co.za/auth/callback",
        ],
    },
    "quantum-mobile": {
        appId: "quantum",
        redirectUris: ["quantum://auth"],
    },
    "quantum-web": {
        appId: "quantum",
        redirectUris: [
            "https://quantum.chefu.co.za/auth/callback",
        ],
    },
    "infinity-mobile": {
        appId: "infinity",
        redirectUris: ["infinity://auth"],
    },
    "nook-mobile": {
        appId: "nook",
        redirectUris: ["nook://sso-callback"],
    },
    "liftwise-mobile": {
        appId: "liftwise",
        redirectUris: [
            "liftwise://sso-callback",
            "https://myaccount.chefu.co.za/app/liftwise/sso-callback",
        ],
    },
    "cloudence-mobile": {
        appId: "cloudence",
        redirectUris: [
            "cloudence://sso-callback",
            "https://myaccount.chefu.co.za/sso-callback",
        ],
    },
    "liftwise-web": {
        appId: "liftwise",
        redirectUris: ["https://liftwise.chefu.co.za/sso-callback"],
    },
    "infinity-web": {
        appId: "infinity",
        redirectUris: ["https://infinity.chefu.co.za/auth/callback"],
    },
};

const OAUTH_AUTHORIZE_QUERY_KEYS = new Set([
    "client_id",
    "code_challenge",
    "code_challenge_method",
    "nonce",
    "prompt",
    "redirect_uri",
    "response_mode",
    "response_type",
    "scope",
    "state",
]);

const OAUTH_OPAQUE_PARAM_PATTERN = /^[A-Za-z0-9._~:-]+$/;
const ENCODED_UNSAFE_CHARACTER_PATTERN = /%(?:00|0a|0d|5c)/i;

export function resolveChefuAppId(value?: string | null, registry = runtimePolicy): ChefuAppId {
    const normalized = value?.trim().toLowerCase();

    if (normalized === "root") return "root";
    if (normalized === "admin" || normalized === "internal") return "admin";
    if (normalized === "quantum") return "quantum";
    if (normalized === "infinity") return "infinity";
    if (normalized === "logix") return "logix";
    if (normalized === "logix-dash") return "logix-dash";
    if (normalized === "cloudence") return "cloudence";
    if (normalized === "nook") return "nook";
    if (normalized === "liftwise") return "liftwise";
    if (normalized === "shopyethu") return "shopyethu";
    if (normalized === "merchant") return "merchant";
    if (normalized && registry?.id === normalized) return normalized;
    return "root";
}

export function isKnownChefuAppParam(value?: string | null, registry = runtimePolicy) {
    if (!value) return true;

    const normalized = value.trim().toLowerCase();
    return (
        registry?.id === normalized ||
        normalized === "root" ||
        normalized === "admin" ||
        normalized === "internal" ||
        normalized === "quantum" ||
        normalized === "infinity" ||
        normalized === "logix" ||
        normalized === "logix-dash" ||
        normalized === "cloudence" ||
        normalized === "nook" ||
        normalized === "liftwise" ||
        normalized === "shopyethu" ||
        normalized === "merchant"
    );
}

export function isChefuAppId(value: string, registry = runtimePolicy): value is ChefuAppId {
    return registry?.id === value || Object.prototype.hasOwnProperty.call(CHEFU_APP_RETURN_TO_POLICY, value);
}

export function validateReturnToForApp(
    value: string | null | undefined,
    appId: ChefuAppId,
    registry = runtimePolicy,
): RedirectValidationResult {
    if (!isChefuAppId(appId, registry)) {
        return rejectRedirect("invalid_app", "The requested app is not valid.");
    }

    if (!value) {
        return rejectRedirect("missing_value", "A return target is required.");
    }

    if (value.length > MAX_RETURN_TO_LENGTH) {
        return rejectRedirect("too_long", "The return target is too long.");
    }

    if (hasUnsafeCharacters(value)) {
        return rejectRedirect("unsafe_url", "The return target contains unsafe characters.");
    }

    if (isSafeRelativePath(value)) {
        return {
            ok: true,
            target: value,
            kind: "relative",
        };
    }

    if (looksLikeRelativePath(value)) {
        return rejectRedirect("invalid_relative_path", "The relative return path is invalid.");
    }

    const url = parseAbsoluteUrl(value);
    if (!url || hasUnsafeAbsoluteUrlParts(url)) {
        return rejectRedirect("unsafe_url", "The return target must be a safe absolute URL.");
    }

    const policy = registry?.id === appId ? { allowedOrigins: registry.origins, oauthClientIds: registry.clients.map(client => client.id) } : CHEFU_APP_RETURN_TO_POLICY[appId as BuiltInAppId];

    if (isAllowedAppOriginReturn(url, policy)) {
        return {
            ok: true,
            target: url.toString(),
            kind: "app-origin",
        };
    }

    if (isAllowedOauthAuthorizeReturn(url, appId, policy, registry)) {
        return {
            ok: true,
            target: url.toString(),
            kind: "oauth-authorize",
        };
    }

    return rejectRedirect(
        "untrusted_origin",
        "The return target is not allowed for this app.",
    );
}

export function validateAuthRedirectParams(searchParams: URLSearchParams, registry = runtimePolicy) {
    if (searchParams.getAll("app").length > 1) {
        return rejectRedirect(
            "duplicate_param",
            "The app parameter must appear only once.",
        );
    }

    const appParam = searchParams.get("app");
    const appId = resolveChefuAppId(appParam, registry);

    if (!isKnownChefuAppParam(appParam, registry)) {
        return rejectRedirect("invalid_app", "The requested app is not valid.");
    }

    for (const key of ["returnTo", "next"] as const) {
        const values = searchParams.getAll(key);

        if (values.length > 1) {
            return rejectRedirect(
                "duplicate_param",
                `The ${key} parameter must appear only once.`,
            );
        }

        if (values.length === 1) {
            const result = validateReturnToForApp(values[0], appId, registry);
            if (!result.ok) return result;
        }
    }

    return null;
}

function isAllowedAppOriginReturn(url: URL, policy: AppRedirectPolicy) {
    return (
        policy.allowedOrigins.includes(url.origin) &&
        isAllowedWebProtocol(url) &&
        isSafeUrlPath(url)
    );
}

function isAllowedOauthAuthorizeReturn(
    url: URL,
    appId: ChefuAppId,
    policy: AppRedirectPolicy,
    registry: RuntimeAppPolicy | null,
) {
    if (!OAUTH_AUTHORIZE_ORIGINS.includes(url.origin)) return false;
    if (url.pathname !== "/oauth/authorize") return false;
    if (!isAllowedWebProtocol(url)) return false;

    for (const key of url.searchParams.keys()) {
        if (!OAUTH_AUTHORIZE_QUERY_KEYS.has(key)) return false;
        if (url.searchParams.getAll(key).length > 1) return false;
    }

    const clientId = url.searchParams.get("client_id");
    if (!clientId) return false;

    const dynamicClient = registry?.id === appId ? registry.clients.find(client => client.id === clientId) : null;
    const clientPolicy = dynamicClient ? { appId, redirectUris: dynamicClient.redirectUris } : OAUTH_CLIENT_RETURN_TO_POLICY[clientId];

    if (!clientPolicy || clientPolicy.appId !== appId) return false;
    if (!policy.oauthClientIds.includes(clientId)) return false;

    const redirectUri = url.searchParams.get("redirect_uri");
    if (!redirectUri || !clientPolicy.redirectUris.includes(redirectUri)) return false;

    if (url.searchParams.get("response_type") !== "code") return false;
    if (url.searchParams.get("code_challenge_method") !== "S256") return false;
    if (!isPkceCodeChallenge(url.searchParams.get("code_challenge"))) return false;
    if (!isOauthOpaqueParam(url.searchParams.get("state"), 16, 512)) return false;
    if (!isOauthOpaqueParam(url.searchParams.get("nonce"), 16, 512)) return false;

    const prompt = url.searchParams.get("prompt");
    if (prompt && !["login", "consent", "select_account", "none"].includes(prompt)) return false;

    const responseMode = url.searchParams.get("response_mode");
    return !responseMode || responseMode === "jwt" || responseMode === "query";
}

function parseAbsoluteUrl(value: string) {
    try {
        return new URL(value);
    } catch {
        return null;
    }
}

function isSafeRelativePath(value: string) {
    if (!value.startsWith("/") || value.startsWith("//") || hasUnsafeCharacters(value)) return false;
    const path = value.split(/[?#]/, 1)[0];
    if (/%(?:2f|3f|23|25)/i.test(path)) return false;
    try {
        const base = "https://myaccount.chefu.co.za";
        const parsed = new URL(value, base);
        // URL parsing can normalize dot segments, encoded dots and authority separators.
        // Reject ambiguous paths instead of silently changing their destination.
        if (parsed.origin !== base || !parsed.pathname.startsWith("/")) return false;
        if (path.split("/").some(segment => /^(?:\.|%2e){1,2}$/i.test(segment))) return false;
        return true;
    } catch {
        return false;
    }
}

function looksLikeRelativePath(value: string) {
    return value.startsWith("/") || value.startsWith("\\");
}

function hasUnsafeAbsoluteUrlParts(url: URL) {
    return Boolean(url.username || url.password || url.hash) || !isSafeUrlPath(url);
}

function isSafeUrlPath(url: URL) {
    return !hasUnsafeCharacters(`${url.pathname}${url.search}`);
}

function hasUnsafeCharacters(value: string) {
    return (
        ENCODED_UNSAFE_CHARACTER_PATTERN.test(value) ||
        Array.from(value).some(
            character => character === "\\" || character.charCodeAt(0) < 0x20 || character.charCodeAt(0) === 0x7f,
        )
    );
}

function isAllowedWebProtocol(url: URL) {
    return url.protocol === "https:" || isLocalDevOrigin(url);
}

function isLocalDevOrigin(url: URL) {
    return (
        url.protocol === "http:" &&
        (url.hostname === "localhost" || url.hostname === "127.0.0.1")
    );
}

function isOauthOpaqueParam(
    value: string | null,
    minLength: number,
    maxLength: number,
) {
    return (
        typeof value === "string" &&
        value.length >= minLength &&
        value.length <= maxLength &&
        OAUTH_OPAQUE_PARAM_PATTERN.test(value)
    );
}

function isPkceCodeChallenge(value: string | null) {
    return (
        typeof value === "string" &&
        value.length === 43 &&
        /^[A-Za-z0-9_-]+$/.test(value)
    );
}

function rejectRedirect(
    reason: RedirectValidationReason,
    message: string,
): RedirectValidationResult {
    return {
        ok: false,
        reason,
        message,
    };
}
