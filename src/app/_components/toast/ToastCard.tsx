"use client";

import { CheckCircle2, CircleAlert, Info, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast, type ToastMessage } from "../../../lib/toast";
import styles from "./toast.module.css";

const icons = { success: CheckCircle2, error: CircleAlert, info: Info, warning: TriangleAlert };

export function ToastCard({ item, hidden }: { item: ToastMessage; hidden: boolean }) {
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    const [busy, setBusy] = useState(false);
    const locked = useRef(false);
    const remaining = useRef(item.duration);
    const Icon = icons[item.kind];

    useEffect(() => {
        if (!item.duration || hidden || hovered || focused || busy) return;
        const started = Date.now();
        const timeout = remaining.current;
        const timer = setTimeout(() => toast.dismiss(item.id), timeout);
        return () => {
            clearTimeout(timer);
            remaining.current = Math.max(0, timeout - (Date.now() - started));
        };
    }, [item.id, item.duration, hidden, hovered, focused, busy]);

    async function act() {
        if (locked.current || !item.action) return;
        locked.current = true;
        setBusy(true);
        try {
            await item.action.onClick();
            toast.dismiss(item.id);
        } catch (error) {
            toast.error("The action could not be completed.", {
                description: error instanceof Error ? error.message : "Please try again.",
            });
        } finally {
            locked.current = false;
            setBusy(false);
        }
    }

    return (
        <div className={`${styles.card} ${styles[item.kind]}`} data-toast={item.kind}
            onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
            onFocusCapture={() => setFocused(true)}
            onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
            <Icon className={styles.icon} size={20} aria-hidden="true" />
            <div className={styles.content}>
                <div role={item.kind === "error" ? "alert" : "status"} aria-atomic="true">
                    <p className={styles.title}>{item.message}</p>
                    {item.description ? <p className={styles.description}>{item.description}</p> : null}
                </div>
                {item.action ? (
                    <button type="button" className={styles.action} onClick={() => void act()} disabled={busy} aria-busy={busy}>
                        {busy ? "Please wait…" : item.action.label}
                    </button>
                ) : null}
            </div>
            <button type="button" className={styles.close} aria-label="Dismiss notification" onClick={() => toast.dismiss(item.id)}>
                <X size={16} aria-hidden="true" />
            </button>
        </div>
    );
}
