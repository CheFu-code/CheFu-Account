"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { Toaster } from "../../components/ui/sonner";

export function ToasterProvider() {
    const [theme, setTheme] = useState<"light" | "dark" | "system">("system");
    useEffect(() => {
        const updateTheme = () => {
            const value = document.documentElement.getAttribute("data-theme");
            setTheme(value === "dark" || value === "light" ? value : "system");
        };
        updateTheme();
        const observer = new MutationObserver(updateTheme);
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
        return () => observer.disconnect();
    }, []);
    return <Toaster theme={theme} richColors position="top-right" style={{
        "--normal-bg": "var(--surface)",
        "--normal-text": "var(--fg)",
        "--normal-border": "var(--border)",
    } as CSSProperties} toastOptions={{ style: { border: 0 } }} />;
}
