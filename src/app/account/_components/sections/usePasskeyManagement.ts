import {
    startRegistration
} from "@simplewebauthn/browser";
import { useCallback, useEffect, useState } from "react";
import { toast } from "../../../../lib/toast";
import { apiUrl } from "../../../../lib/chefu-account";
import { credentialActionError, recentSignInAction } from "../../../../lib/recent-sign-in";
import { readAccountData } from "../../../../lib/account-data-api";
import { authMutationFetch } from "../../../../lib/auth-reads";
import { getPasskeyDeviceName } from "../../../../lib/passkey-device";

export type PasskeyCredential = {
    credentialId: string;
    email: string;
    deviceName?: string;
    createdAt?: string;
    lastUsedAt?: string;
};

export type PasskeySetupState = {
    isLoadingCredentials: boolean;
    credentials: PasskeyCredential[];
    isRegistering: boolean;
    isDeleting: Record<string, boolean>;
    error?: string;
};

export function usePasskeyManagement() {
    const [state, setState] = useState<PasskeySetupState>({
        isLoadingCredentials: true,
        credentials: [],
        isRegistering: false,
        isDeleting: {},
    });

    const clearError = useCallback(() => {
        setState((prev) => ({ ...prev, error: undefined }));
    }, []);

    // Load existing credentials
    const loadCredentials = useCallback(async () => {
        try {
            setState((prev) => ({ ...prev, isLoadingCredentials: true, error: undefined }));

            const credentials = await readAccountData<PasskeyCredential[]>("/auth/passkey/credentials");
            setState((prev) => ({
                ...prev,
                credentials,
                isLoadingCredentials: false,
            }));
        } catch (error) {
            const message = error instanceof Error ? error.message : "Failed to load credentials";
            setState((prev) => ({
                ...prev,
                isLoadingCredentials: false,
                error: message,
            }));
            toast.error(message);
        }
    }, []);

    // Load credentials on mount
    useEffect(() => {
        loadCredentials();
    }, [loadCredentials]);

    // Start registration flow
    const startPasskeyRegistration = useCallback(async () => {
        try {
            setState((prev) => ({ ...prev, isRegistering: true, error: undefined }));

            // Step 1: Get registration options
            const optionsResponse = await fetch(apiUrl("/auth/passkey/register/options"), {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
            });

            if (!optionsResponse.ok) {
                throw await credentialActionError(optionsResponse, "Failed to get registration options");
            }

            const { challengeId, options } = await optionsResponse.json();

            // Step 2: Start registration with browser
            const attResponse = await startRegistration(options);

            // Step 3: Verify registration with server
            const verifyResponse = await authMutationFetch(apiUrl("/auth/passkey/register/verify"), {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    challengeId,
                    response: attResponse,
                    deviceName: getPasskeyDeviceName(),
                }),
            });

            if (!verifyResponse.ok) {
                throw await credentialActionError(verifyResponse, "Failed to verify registration");
            }

            toast.success("Passkey registered successfully!");
            await loadCredentials();
            setState((prev) => ({ ...prev, isRegistering: false }));
        } catch (error) {
            const message = error instanceof Error ? error.message : "Passkey registration failed";
            setState((prev) => ({
                ...prev,
                isRegistering: false,
                error: message,
            }));
            toast.error(message, { action: recentSignInAction(message) });
        }
    }, [loadCredentials]);

    // Delete a credential
    const deleteCredential = useCallback(
        async (credentialId: string) => {
            try {
                setState((prev) => ({
                    ...prev,
                    isDeleting: { ...prev.isDeleting, [credentialId]: true },
                    error: undefined,
                }));

                const response = await authMutationFetch(
                    apiUrl(`/auth/passkey/credentials/${credentialId}`),
                    {
                        method: "DELETE",
                        credentials: "include",
                    },
                );

                if (!response.ok) {
                    throw new Error("Failed to delete credential");
                }

                const result = (await response.json().catch(() => ({}))) as {
                    notificationEmailSent?: boolean;
                };
                toast.success("Passkey deleted successfully!");
                if (result.notificationEmailSent === false) {
                    toast.warning("Passkey deleted, but the security email could not be sent.");
                }
                await loadCredentials();
            } catch (error) {
                const message = error instanceof Error ? error.message : "Failed to delete passkey";
                setState((prev) => ({
                    ...prev,
                    isDeleting: { ...prev.isDeleting, [credentialId]: false },
                    error: message,
                }));
                toast.error(message);
            }
        },
        [loadCredentials],
    );

    return {
        ...state,
        clearError,
        loadCredentials,
        startPasskeyRegistration,
        deleteCredential,
    };
}
