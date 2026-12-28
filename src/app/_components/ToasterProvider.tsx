"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { toastStore } from "../../lib/toast";
import { ToastCard } from "./toast/ToastCard";
import styles from "./toast/toast.module.css";

export function ToasterProvider() {
    const messages = useSyncExternalStore(toastStore.subscribe, toastStore.getSnapshot, toastStore.getServerSnapshot);
    const [hidden, setHidden] = useState(false);
    useEffect(() => {
        const updateVisibility = () => setHidden(document.hidden);
        updateVisibility();
        document.addEventListener("visibilitychange", updateVisibility);
        return () => document.removeEventListener("visibilitychange", updateVisibility);
    }, []);
    return (
        <section className={styles.viewport} aria-label="Notifications">
            {messages.map(item => <ToastCard key={item.id} item={item} hidden={hidden} />)}
        </section>
    );
}
