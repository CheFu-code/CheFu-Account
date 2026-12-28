import { useState } from "react";
import { toast } from "../../../../lib/toast";
import { apiUrl } from "../../../../lib/chefu-account";
import { authMutationFetch } from "../../../../lib/auth-reads";
import { formatApiError, type ApiError } from "./mfa-security-utils";

export function useTrustedDeviceRevocation(appId: string, deviceId: string | undefined, reload: () => Promise<unknown>) {
    const [revokingTrustedDevice, setRevokingTrustedDevice] = useState(false);
    async function performTrustedDeviceRevocation(token: string) {
        setRevokingTrustedDevice(true);
        try {
            const response = await authMutationFetch(apiUrl("/auth/trusted-devices"), {
                method: "DELETE", credentials: "include",
                headers: { "Content-Type": "application/json", "x-chefu-app": appId },
                body: JSON.stringify({ reauthToken: token, ...(deviceId ? { deviceId } : { all: true }) }),
            });
            const data = (await response.json().catch(() => null)) as ApiError | null;
            if (!response.ok) throw new Error(formatApiError(data, "Could not revoke browser trust."));
            toast.success(deviceId ? "Browser trust revoked." : "All browser trust revoked.");
            await reload();
        } finally {
            setRevokingTrustedDevice(false);
        }
    }
    return { revokingTrustedDevice, performTrustedDeviceRevocation };
}
