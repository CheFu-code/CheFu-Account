"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
    defaultEmailPreferences,
    defaultPrivacyPreferences,
    navItems,
} from "./account-data";
import { mockAccount } from "./preview-account";
import { useAccountLoad } from "./useAccountLoad";
import { useProfileSave } from "./useProfileSave";
import { readAccountSessions } from "../../../lib/account-data-api";
import { subscribePageInvalidation } from "../../../lib/account-page-cache";
import { authMutationFetch, SupersededAuthReadError } from "../../../lib/auth-reads";
import type {
    AccountResponse,
    EmailPreferences,
    PrivacyPreferences,
} from "./account-types";
import {
    apiUrl,
    clearChefuAccountSession,
    requestPasswordResetEmail,
    resolveChefuApp,
    switchChefuAccount,
} from "../../../lib/chefu-account";

const isDevPreview =
    process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_DEV_PREVIEW === "true";

export function useAccountController() {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const appId = resolveChefuApp(searchParams.get("app"));
    const sectionParam = searchParams.get("section");
    const [account, setAccount] = useState<AccountResponse | null>(null);
    const [name, setName] = useState("");
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [phone, setPhone] = useState("");
    const [bio, setBio] = useState("");
    const [website, setWebsite] = useState("");
    const [location, setLocation] = useState("");
    const [language, setLanguage] = useState("en");
    const [privacy, setPrivacy] = useState<PrivacyPreferences>(
        defaultPrivacyPreferences,
    );
    const [emailPreferences, setEmailPreferences] = useState<EmailPreferences>(
        defaultEmailPreferences,
    );
    const [securityEmailsEnabled, setSecurityEmailsEnabled] = useState(true);
    const [accountSearch, setAccountSearch] = useState("");
    const [activeSection, setActiveSection] = useState(() =>
        resolveAccountSection(sectionParam),
    );
    const [isSendingReset, setIsSendingReset] = useState(false);
    const [isSigningOut, setIsSigningOut] = useState(false);
    const [isSwitchingAccount, setIsSwitchingAccount] = useState(false);

    const isLoading = useAccountLoad(appId, hydrateAccount, getCurrentAccountPath, isDevPreview ? mockAccount : undefined);
    const { isSaving, saveProfile, savePersonalInfo } = useProfileSave({
        account, appId, activeSection, privacy, onSaved: hydrateAccount, isDevPreview,
    });

    const { data: accountSessions, error: accountsError, refetch: retryAccounts } = useQuery({
        queryKey: ["account-sessions", appId, account?.user.uid],
        queryFn: () => readAccountSessions(appId),
        enabled: Boolean(account) && !isDevPreview,
    });
    useEffect(() => subscribePageInvalidation(identityChanged => {
        if (identityChanged && !isDevPreview) setAccount(null);
    }), []);

    useEffect(() => {
        if (!account || isDevPreview) return;
        if (!accountsError || accountsError instanceof SupersededAuthReadError || accountsError.name === "AbortError") return;
        toast.error("We couldn't load your other accounts.", {
            description: "You can keep using this account.",
            action: { label: "Retry", onClick: () => { void retryAccounts(); } },
        });
    }, [account, accountsError, retryAccounts]);

    const accounts = useMemo(() => {
        if (!account) return [];
        if (!accountSessions) {
            return [{
                slot: null,
                email: account.user.email,
                active: true,
            }];
        }
        return accountSessions.map((session) =>
            session.active
                ? {
                    ...session,
                    fullName: account.profile.fullname || undefined,
                    profilePicture: account.profile.profilePicture || undefined,
                }
                : session,
        );
    }, [account, accountSessions]);

    async function switchAccount(slot: number) {
        setIsSwitchingAccount(true);
        try {
            await switchChefuAccount(slot);
            window.location.reload();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Unable to switch account.");
            setIsSwitchingAccount(false);
        }
    }

    useEffect(() => {
        setActiveSection(resolveAccountSection(sectionParam));
    }, [sectionParam]);

    const initials = useMemo(() => {
        const label = name || account?.user.email || "My Account";
        return label
            .split(/\s|@/)
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase())
            .join("");
    }, [account?.user.email, name]);

    const filteredSections = useMemo(() => {
        const query = accountSearch.trim().toLowerCase();
        if (!query) return [];

        return navItems.filter((item) =>
            `${item.label} ${item.description}`.toLowerCase().includes(query),
        );
    }, [accountSearch]);

    async function sendResetEmail() {
        if (!account?.user.email) return;
        if (isDevPreview) {
            toast.success("Preview mode: password reset email skipped.");
            return;
        }
        setIsSendingReset(true);

        try {
            await requestPasswordResetEmail(
                account.user.email,
                appId,
                "/account",
            );
            try {
                const activityResponse = await authMutationFetch(apiUrl("/auth/security-activity"), {
                    method: "POST",
                    credentials: "include",
                    headers: {
                        "Content-Type": "application/json",
                        "x-chefu-app": appId,
                    },
                    body: JSON.stringify({
                        eventType: "password_reset_email_sent",
                    }),
                });
                if (!activityResponse.ok) {
                    throw new Error("The reset email activity could not be recorded.");
                }
            } catch (error) {
                toast.warning("Reset email sent, but its activity could not be recorded.", {
                    description:
                        error instanceof Error ? error.message : "Please refresh and try again.",
                });
            }
            toast.success("Password reset request processed.", {
                description: `If a password reset is available for ${account.user.email}, an email is on its way. Check your inbox and spam folder.`,
            });
        } catch (error) {
            toast.error("Unable to send password reset email.", {
                description:
                    error instanceof Error ? error.message : "Please try again.",
            });
        } finally {
            setIsSendingReset(false);
        }
    }

    async function handleSignOut() {
        if (isDevPreview) {
            window.location.replace("/login");
            return;
        }

        setIsSigningOut(true);

        try {
            const [serverResult] = await Promise.allSettled([
                clearChefuAccountSession(),
            ]);
            if (serverResult.status === "rejected") {
                throw serverResult.reason;
            }
            window.location.replace("/login?returnTo=/account");
        } catch (error) {
            toast.error("Unable to sign out.", {
                description:
                    error instanceof Error ? error.message : "Please try again.",
            });
            setIsSigningOut(false);
        }
    }

    function handleProfilePictureSuccess(imageUrl: string) {
        setAccount((prev) => {
            if (!prev) return prev;
            return {
                ...prev,
                user: {
                    ...prev.user,
                    photoURL: imageUrl,
                },
                profile: {
                    ...prev.profile,
                    profilePicture: imageUrl,
                },
            };
        });
    }

    function handleConnectedAppRevoked(appId: string) {
        setAccount(current => current ? {
            ...current,
            profile: { ...current.profile, apps: Object.fromEntries(
                Object.entries(current.profile.apps).map(([id, entry]) =>
                    [id, id === appId ? { ...entry, enabled: false } : entry]),
            ) },
        } : current);
    }

    function hydrateAccount(data: AccountResponse) {
        setAccount(data);
        setFirstName(readText(data.profile.firstName));
        setLastName(readText(data.profile.lastName));
        setPhone(readText(data.profile.phone));
        setName(readText(data.profile.fullname) || readText(data.user.displayName));
        setBio(readText(data.profile.bio));
        setWebsite(readText(data.profile.website));
        setLocation(readText(data.profile.location));
        setLanguage(readText(data.profile.language) || "en");
        setPrivacy({ ...defaultPrivacyPreferences, ...(data.profile.privacy || {}) });
        setEmailPreferences({
            ...defaultEmailPreferences,
            ...(data.profile.emailPreferences || {}),
        });
        setSecurityEmailsEnabled(data.profile.securityEmailsEnabled);
    }

    function readText(value: unknown) {
        if (typeof value === "string") return value;
        if (value && typeof value === "object") {
            const candidate = value as { message?: unknown; code?: unknown; name?: unknown };
            if (typeof candidate.message === "string") return candidate.message;
            if (typeof candidate.code === "string") return candidate.code;
            if (typeof candidate.name === "string") return candidate.name;
        }
        return "";
    }

    function goToSection(id: string) {
        const section = resolveAccountSection(id);
        setActiveSection(section);
        setAccountSearch("");

        const params = new URLSearchParams(searchParams.toString());
        if (section === "home") {
            params.delete("section");
        } else {
            params.set("section", section);
        }

        const query = params.toString();
        const nextUrl = query ? `${pathname}?${query}` : pathname;
        const currentUrl = `${pathname}${searchParams.size ? `?${searchParams.toString()}` : ""}`;
        if (nextUrl !== currentUrl) {
            router.push(nextUrl, { scroll: false });
        }
    }

    return {
        account,
        accounts,
        accountSearch,
        activeSection,
        appId,
        bio,
        emailPreferences,
        firstName,
        filteredSections,
        goToSection,
        handleProfilePictureSuccess,
        handleConnectedAppRevoked,
        handleSignOut,
        initials,
        isLoading,
        isSaving,
        isSendingReset,
        isSigningOut,
        isSwitchingAccount,
        language,
        lastName,
        name,
        phone,
        website,
        location,
        privacy,
        saveProfile,
        savePersonalInfo,
        securityEmailsEnabled,
        sendResetEmail,
        setAccountSearch,
        setBio,
        setWebsite,
        setLocation,
        setEmailPreferences,
        setFirstName,
        setLanguage,
        setLastName,
        setName,
        setPhone,
        setPrivacy,
        setSecurityEmailsEnabled,
        switchAccount,
    };
}

function resolveAccountSection(value: string | null) {
    if (value === "profile") return "home";
    if (value === "passkeys" || value === "passkey") return "security";
    return value && navItems.some((item) => item.id === value) ? value : "home";
}

function getCurrentAccountPath() {
    if (typeof window === "undefined") return "/account";
    return `${window.location.pathname}${window.location.search}`;
}
