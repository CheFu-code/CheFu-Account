import { ArrowRight } from "lucide-react";
import Link from "next/link";

export function AccountLoadError({ onRetry }: { onRetry: () => void }) {
    return (
        <section className="account-public-state flex min-h-dvh items-center justify-center px-5">
            <div className="max-w-md rounded bg-[var(--surface)] p-7 text-center text-[var(--fg)] shadow-sm">
                <h1 className="text-2xl font-semibold tracking-[-0.03em]">Account unavailable</h1>
                <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]" role="alert">
                    We could not load your account session. Please try again.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-4">
                    <button type="button" onClick={onRetry}
                        className="min-h-11 rounded bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]">
                        Try again
                    </button>
                    <Link href="/login?returnTo=/account" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold">
                        Sign in <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                </div>
            </div>
        </section>
    );
}
