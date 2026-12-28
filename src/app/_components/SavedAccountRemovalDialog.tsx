"use client";

import { useEffect, useId, useRef } from "react";
import type { AccountSession } from "../../lib/chefu-account";

export function SavedAccountRemovalDialog({
    account,
    disabled,
    onCancel,
    onConfirm,
}: {
    account: AccountSession;
    disabled: boolean;
    onCancel: () => void;
    onConfirm: () => void;
}) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    const descriptionId = useId();
    useEffect(() => {
        const dialog = dialogRef.current;
        dialog?.showModal();
        return () => {
            dialog?.close();
        };
    }, []);

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            onCancel={(event) => {
                event.preventDefault();
                onCancel();
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) onCancel();
            }}
            className="m-auto w-[calc(100%-2rem)] max-w-md border-0 bg-transparent p-0 text-[var(--fg)] backdrop:bg-black/60 account-modal"
        >
            <div className="rounded-xl bg-[var(--bg)] p-6 shadow-xl">
                <h2 id={titleId} className="text-lg font-semibold">
                    Remove saved account?
                </h2>
                <p className="mt-2 break-all text-sm font-medium">
                    {account.email}
                </p>
                <p
                    id={descriptionId}
                    className="mt-3 text-sm leading-6 text-[var(--fg-muted)]"
                >
                    This removes the saved sign-in from this browser. Your
                    account and its data will stay intact, and your current
                    account will stay signed in. You can add this account again
                    anytime.
                </p>
                <div className="mt-6 flex flex-wrap justify-end gap-3">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="min-h-11 rounded-lg bg-[var(--surface)] px-4 text-sm font-medium hover:bg-[var(--surface-alt)]"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={disabled}
                        onClick={onConfirm}
                        className="min-h-11 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                        Remove account
                    </button>
                </div>
            </div>
        </dialog>
    );
}
