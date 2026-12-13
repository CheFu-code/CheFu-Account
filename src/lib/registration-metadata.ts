import accountPackage from "../../package.json";
import { captureAcquisitionSource } from "./registration-acquisition";

export function collectRegistrationMetadata() {
    const browser = typeof navigator === "undefined" ? undefined : navigator;
    const userAgent = browser?.userAgent ?? "";
    const isTablet = /iPad|Tablet|Android(?!.*Mobile)/i.test(userAgent)
        || (browser?.platform === "MacIntel" && browser.maxTouchPoints > 1);
    const deviceType = isTablet ? "tablet" : /Mobi|iPhone|iPod/i.test(userAgent) ? "mobile" : "desktop";
    let timezone: string | undefined;
    try {
        timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
        // Missing browser locale support must not prevent registration.
    }
    return {
        acquisition: captureAcquisitionSource(),
        registrationSource: "web",
        registrationVersion: accountPackage.version,
        deviceType,
        ...(browser?.language ? { preferredLanguage: browser.language } : {}),
        ...(timezone ? { timezone } : {}),
    };
}
