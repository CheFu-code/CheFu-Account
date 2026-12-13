export type AcquisitionSource = {
    source: string;
    medium?: string;
    campaign?: string;
    term?: string;
    content?: string;
    referrerDomain?: string;
};

const STORAGE_KEY = "chefu-registration-acquisition-v1";

export function buildAcquisitionSource(href: string, referrer: string): AcquisitionSource {
    const url = new URL(href);
    const result: Partial<AcquisitionSource> = {};
    for (const key of ["source", "medium", "campaign", "term", "content"] as const) {
        const value = url.searchParams.get(`utm_${key}`)?.trim().replace(/[\u0000-\u001f\u007f<>]/g, "").slice(0, 100);
        if (value) result[key] = value;
    }
    try {
        const previous = new URL(referrer);
        if (["http:", "https:"].includes(previous.protocol) && previous.hostname !== url.hostname) {
            result.referrerDomain = previous.hostname;
        }
    } catch {}
    return { ...result, source: result.source || (result.referrerDomain ? "referral" : "direct") };
}

export function captureAcquisitionSource(): AcquisitionSource | undefined {
    if (typeof window === "undefined" || typeof document === "undefined") return undefined;
    try {
        const existing = window.sessionStorage.getItem(STORAGE_KEY);
        if (existing) {
            const parsed = JSON.parse(existing) as AcquisitionSource;
            if (parsed && typeof parsed.source === "string") return parsed;
        }
    } catch {}
    const acquisition = buildAcquisitionSource(window.location.href, document.referrer);
    try { window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(acquisition)); } catch {}
    return acquisition;
}

export function clearAcquisitionSource() {
    try { window.sessionStorage.removeItem(STORAGE_KEY); } catch {}
}
