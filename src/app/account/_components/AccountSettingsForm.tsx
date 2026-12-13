"use client";

import {
    ActivitySection,
    ContactSection,
} from "./AdditionalSections";
import { NotificationsSection } from "./sections/NotificationsSection";
import type { AccountSettingsFormProps } from "./account-form-types";
import { PersonalInfoSection } from "./sections/PersonalInfoSection";
import { PrivacySection } from "./sections/PrivacySection";
import { SecuritySection } from "./sections/SecuritySection";

export function AccountSettingsForm(props: AccountSettingsFormProps) {
    if (props.activeSection === "personal-info") {
        return <PersonalInfoSection key={props.account.user.uid} {...props} />;
    }
    return (
        <form id="account-settings-form" onSubmit={props.onSubmit} className="space-y-5">
            {props.activeSection === "security" ? <SecuritySection {...props} /> : null}
            {props.activeSection === "privacy" ? <PrivacySection {...props} /> : null}

            {props.activeSection === "contact" ? <ContactSection account={props.account} /> : null}
            {props.activeSection === "notifications" ? (
                <NotificationsSection
                    account={props.account}
                    appId={props.appId}
                    emailPreferences={props.emailPreferences}
                    onEmailPreferencesChange={props.onEmailPreferencesChange}
                />
            ) : null}
            {props.activeSection === "activity" ? (
                <ActivitySection account={props.account} appId={props.appId} />
            ) : null}
        </form>
    );
}
