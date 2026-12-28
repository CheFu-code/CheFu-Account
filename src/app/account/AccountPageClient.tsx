"use client";

import { AccountFrame } from "./_components/AccountFrame";
import { AccountHomePanel } from "./_components/AccountHomePanel";
import { AccountSettingsForm } from "./_components/AccountSettingsForm";
import { AccountHomeSkeleton } from "./_components/AccountHomeSkeleton";
import { AccountLoadError } from "./_components/AccountLoadError";
import { useAccountController } from "./_components/useAccountController";

export function AccountPageClient() {
    const account = useAccountController();

    if (account.loadStatus === "error") {
        return <AccountLoadError onRetry={account.retryAccount} />;
    }

    if (account.loadStatus !== "ready" || !account.account) {
        return <AccountHomeSkeleton onRetry={account.loadStatus === "interrupted" ? account.retryAccount : undefined} />;
    }

    return (
        <>
            <AccountFrame
            activeSection={account.activeSection}
            isSigningOut={account.isSigningOut}
            onSelectSection={account.goToSection}
            onSignOut={account.handleSignOut}
            accounts={account.accounts}
            onSwitchAccount={account.switchAccount}
            isSwitchingAccount={account.isSwitchingAccount}
        >
            {account.activeSection === "home" ? (
                <AccountHomePanel
                    account={account.account}
                    initials={account.initials}
                    name={account.name}
                    onProfilePictureSuccess={account.handleProfilePictureSuccess}
                />
            ) : (
                <AccountSettingsForm
                    account={account.account}
                    activeSection={account.activeSection}
                    appId={account.appId}
                    bio={account.bio}
                    emailPreferences={account.emailPreferences}
                    firstName={account.firstName}
                    isSaving={account.isSaving}
                    isSendingReset={account.isSendingReset}
                    language={account.language}
                    lastName={account.lastName}
                    name={account.name}
                    onEmailPreferencesChange={account.setEmailPreferences}
                    onPrivacyChange={account.setPrivacy}
                    onProfilePictureSuccess={account.handleProfilePictureSuccess}
                    onSavePersonalInfo={account.savePersonalInfo}
                    onConnectedAppRevoked={account.handleConnectedAppRevoked}
                    phone={account.phone}
                    onSendResetEmail={account.sendResetEmail}
                    onSubmit={account.saveProfile}
                    privacy={account.privacy}
                    securityEmailsEnabled={account.securityEmailsEnabled}
                    setLanguage={account.setLanguage}
                    setFirstName={account.setFirstName}
                    setLastName={account.setLastName}
                    setName={account.setName}
                    setPhone={account.setPhone}
                    setBio={account.setBio}
                    setSecurityEmailsEnabled={account.setSecurityEmailsEnabled}
                    website={account.website}
                    location={account.location}
                    setWebsite={account.setWebsite}
                    setLocation={account.setLocation}
                />
            )}
            </AccountFrame>
        </>
    );
}
