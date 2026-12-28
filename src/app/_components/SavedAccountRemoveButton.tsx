"use client";

import { useState } from "react";
import { SavedAccountRemovalDialog } from "./SavedAccountRemovalDialog";
import type { AccountSession } from "../../lib/chefu-account";

export function SavedAccountRemoveButton({
    account,
    disabled,
    onRemove,
}: {
    account: AccountSession;
    disabled: boolean;
    onRemove: (account: AccountSession) => void;
}) {
    const [confirming, setConfirming] = useState(false);
    if (account.active || account.slot === null) return null;
    return (
        <>
            <button
                type="button"
                disabled={disabled}
                onClick={() => setConfirming(true)}
                aria-label={`Remove saved account ${account.email} from this browser`}
                title="Remove this saved sign-in from this browser"
                className="min-h-11 shrink-0 rounded-lg px-3 text-xs text-[var(--fg-muted)] transition hover:bg-red-500/10 hover:text-red-600 disabled:opacity-50"
            >
                Remove
            </button>
            {confirming && (
                <SavedAccountRemovalDialog
                    account={account}
                    disabled={disabled}
                    onCancel={() => setConfirming(false)}
                    onConfirm={() => {
                        if (disabled) return;
                        setConfirming(false);
                        onRemove(account);
                    }}
                />
            )}
        </>
    );
}
