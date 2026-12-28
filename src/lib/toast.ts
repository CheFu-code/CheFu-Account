export type ToastKind = "success" | "error" | "info" | "warning";
export type ToastOptions = {
    description?: string;
    action?: { label: string; onClick: () => void | Promise<unknown> };
    duration?: number;
};
export type ToastMessage = ToastOptions & {
    id: number;
    kind: ToastKind;
    message: string;
    duration: number;
};

const empty: readonly ToastMessage[] = [];
let messages = empty;
let nextId = 0;
const listeners = new Set<() => void>();

function publish(kind: ToastKind, message: string, options: ToastOptions = {}) {
    // Notifications are client-only and never shared between server requests.
    if (typeof window === "undefined") return 0;
    const id = ++nextId;
    const duration = options.duration !== undefined && Number.isFinite(options.duration) && options.duration >= 0
        ? options.duration : options.action ? 0 : kind === "error" ? 10_000 : 6_000;
    messages = [...messages, { ...options, id, kind, message, duration }].slice(-5);
    for (const listener of listeners) listener();
    return id;
}

function dismiss(id?: number) {
    const remaining = id === undefined ? empty : messages.filter(message => message.id !== id);
    if (remaining.length === messages.length) return;
    messages = remaining;
    for (const listener of listeners) listener();
}

export const toast = {
    success: (message: string, options?: ToastOptions) => publish("success", message, options),
    error: (message: string, options?: ToastOptions) => publish("error", message, options),
    info: (message: string, options?: ToastOptions) => publish("info", message, options),
    warning: (message: string, options?: ToastOptions) => publish("warning", message, options),
    dismiss,
};

export const toastStore = {
    getSnapshot: () => messages,
    getServerSnapshot: () => empty,
    subscribe(listener: () => void) {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
    },
};
