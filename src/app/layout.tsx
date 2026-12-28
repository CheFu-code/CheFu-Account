import { Analytics } from "@vercel/analytics/next";
import { RecaptchaScript } from "./_components/RecaptchaScript";
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { ToasterProvider } from "./_components/ToasterProvider";
import { QueryProvider } from "./_components/QueryProvider";
import { ServiceWorkerRegistration } from "./_components/ServiceWorkerRegistration";
import { AcquisitionCapture } from "./_components/AcquisitionCapture";
import "./globals.css";
import { RegisteredAppGate } from './_components/RegisteredAppGate';
import type { RuntimeAppPolicy } from '../lib/redirect-policy';
import { Geist } from "next/font/google";
import { cn } from "@/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-geist-sans'});

const appUrl =
    process.env.NEXT_PUBLIC_ACCOUNT_APP_URL || "https://myaccount.chefu.co.za";
const apiOrigin = new URL(
    process.env.NEXT_PUBLIC_API_BASE_URL || "https://api.chefu.co.za",
).origin;

export const metadata: Metadata = {
    metadataBase: new URL(appUrl),
    applicationName: "My Account",
    title: {
        default: "My Account",
        template: "%s | My Account",
    },
    description:
        "Sign in, manage profile settings, review connected apps, and control your account preferences.",
    alternates: {
        canonical: "/",
    },
    robots: {
        index: false,
        follow: false,
        nocache: true,
        noarchive: true,
        nosnippet: true,
        noimageindex: true,
        googleBot: {
            index: false,
            follow: false,
            noarchive: true,
            nosnippet: true,
            noimageindex: true,
        },
    },
    referrer: "strict-origin-when-cross-origin",
    formatDetection: {
        telephone: false,
        email: false,
        address: false,
    },
    openGraph: {
        title: "My Account",
        description: "One secure account for all your products.",
        url: appUrl,
        siteName: "My Account",
        locale: "en_ZA",
        type: "website",
    },
    twitter: {
        card: "summary",
        title: "My Account",
        description: "One secure account for all your products.",
    },
    icons: {
        icon: "/favicon.ico",
    },
};

export const viewport: Viewport = {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    colorScheme: "light dark",
    themeColor: [
        { media: "(prefers-color-scheme: light)", color: "#ffffff" },
        { media: "(prefers-color-scheme: dark)", color: "#000000" },
    ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
    const requestHeaders = await headers();
    const nonce = requestHeaders.get("x-nonce") || undefined;
    const policy = JSON.parse(requestHeaders.get('x-chefu-app-policy') || 'null') as RuntimeAppPolicy | null;

    return (
        <html lang="en" suppressHydrationWarning className={cn("font-sans", geist.variable)}>
            <head>
                {/* DNS/TLS handshake can begin before the browser's first auth fetch. */}
                <link rel="preconnect" href={apiOrigin} crossOrigin="anonymous" />
            </head>
            <body>
                <script
                    nonce={nonce}
                    dangerouslySetInnerHTML={{
                        __html: `try {
  var theme = window.localStorage.getItem("chefu-account-theme");
  if (theme === "dark" || theme === "light") {
    document.documentElement.setAttribute("data-theme", theme);
  }
} catch (_) {}`,
                    }}
                />
                <QueryProvider>
                    <AcquisitionCapture />
                    <ServiceWorkerRegistration />
                    <RegisteredAppGate policy={policy}>{children}</RegisteredAppGate>
                </QueryProvider>
                <Analytics />
                <RecaptchaScript nonce={nonce} />
                <ToasterProvider />
            </body>
        </html>
    );
}
