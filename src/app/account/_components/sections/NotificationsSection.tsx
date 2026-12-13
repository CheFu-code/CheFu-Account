"use client";

import { useRef, useState } from "react";
import { authMutationFetch } from "../../../../lib/auth-reads";
import { apiUrl, type ChefuAppId } from "../../../../lib/chefu-account";
import type { AccountResponse, EmailPreferences } from "../account-types";
import { AccountPanel, SectionHeader } from "../AccountPrimitives";
import styles from "./notifications.module.css";

const groups = [
    {
        title: "Essential communications",
        items: [
            { key: "security", label: "Security alerts", description: "Sign-in alerts and security notifications. Always on to protect your account." },
            { key: "activity", label: "Account activity", description: "Important account-related notifications." },
        ],
    },
    {
        title: "Product communications",
        items: [
            { key: "general", label: "Product Updates", description: "New products, features and releases." },
        ],
    },
    {
        title: "Marketing communications",
        description: "Choose which marketing emails you want to receive.",
        items: [
            { key: "promotions", label: "Promotions & Offers", description: "" },
            { key: "companyNews", label: "Company News", description: "" },
            { key: "newsletters", label: "Newsletters", description: "" },
        ],
    },
] as const;

type Props = {
    account: AccountResponse;
    appId: ChefuAppId;
    emailPreferences: EmailPreferences;
    onEmailPreferencesChange: (value: (current: EmailPreferences) => EmailPreferences) => void;
};

export function NotificationsSection({ appId, emailPreferences, onEmailPreferencesChange }: Props) {
    const [saving, setSaving] = useState<string | null>(null);
    const [message, setMessage] = useState("");
    const locked = useRef(false);

    async function updatePreference(key: keyof EmailPreferences) {
        if (key === "security") return;
        if (locked.current) return;
        if (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_DEV_PREVIEW === "true") {
            setMessage("Notification changes are unavailable in preview.");
            return;
        }
        locked.current = true;
        setSaving(key);
        setMessage("");
        try {
            const response = await authMutationFetch(apiUrl("/notifications/preferences"), {
                method: "PATCH",
                credentials: "include",
                headers: { "Content-Type": "application/json", "x-chefu-app": appId },
                body: JSON.stringify({ [key]: !emailPreferences[key] }),
            });
            const data = await response.json().catch(() => null);
            if (!response.ok || typeof data?.preferences?.[key] !== "boolean") {
                throw new Error(typeof data?.message === "string" ? data.message : "Could not save your notification preference.");
            }
            onEmailPreferencesChange(current => ({ ...current, ...data.preferences }));
            setMessage(data.syncPending
                ? "Preference saved. Email subscriptions will sync shortly."
                : "Notification preference saved.");
        } catch (error) {
            setMessage(error instanceof Error ? error.message : "Please try again.");
        } finally {
            locked.current = false;
            setSaving(null);
        }
    }

    return (
        <AccountPanel className={styles.panel}>
            <SectionHeader title="Notifications" description="Choose which account and product communications you receive." />
            {groups.map(group => (
                <section className={styles.group} key={group.title} aria-label={group.title}>
                    <h2>{group.title}</h2>
                    {"description" in group ? <p className={styles.description}>{group.description}</p> : null}
                    <div className={styles.items}>
                        {group.items.map(item => (
                            <div className={styles.row} key={item.key}>
                                <div>
                                    <h3>{item.label}</h3>
                                    {item.description ? <p className={styles.description}>{item.description}</p> : null}
                                </div>
                                <button
                                    type="button"
                                    role="switch"
                                    aria-label={item.label}
                                    aria-checked={item.key === "security" || emailPreferences[item.key]}
                                    aria-busy={saving === item.key}
                                    disabled={item.key === "security" || saving !== null}
                                    title={item.key === "security" ? "Security alerts are always on and cannot be disabled." : undefined}
                                    className={styles.preference}
                                    onClick={() => void updatePreference(item.key)}
                                >
                                    <span aria-hidden="true" />
                                </button>
                            </div>
                        ))}
                    </div>
                </section>
            ))}
            <p className={styles.status} role="status">{message || "Preferences save automatically."}</p>
        </AccountPanel>
    );
}
