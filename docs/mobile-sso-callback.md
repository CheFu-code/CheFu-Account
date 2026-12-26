# Cloudence mobile callback recovery

Cloudence mobile requests the registered HTTPS OAuth redirect
`https://myaccount.chefu.co.za/sso-callback`. The Android app declares that
host/path in its verified intent filter. The Account site's existing
`public/.well-known/assetlinks.json` lists the Cloudence package and signing
certificate fingerprints.

The HTTPS callback returned 404 on the live Account site during investigation.
When Android or the browser does not hand the link to the installed app, users
therefore saw Account's missing-page screen after successful sign-in.

The new GET route serves a small recovery page outside the React layout. It
attempts to open the existing HTTPS callback in the fixed Android package
`za.co.chefu.cloudence`. If the browser requires a user gesture, an **Open
Cloudence** button uses the same package-bound HTTPS intent. There is no custom
scheme downgrade, arbitrary return target, token exchange, account lookup or
database operation in this route. Existing app state/issuer validation, PKCE,
authorization-code expiry and one-time redemption remain unchanged.

Only a bounded authorization code or OAuth error, state and the expected issuer
are forwarded. Duplicate/unknown parameters and malformed responses show a
generic restart message without reflecting the supplied values. The response
uses no-store, no-referrer, a fresh nonce-based CSP, no external resources and
no Account analytics, reCAPTCHA or browser storage. The middleware lets this
route retain its own stricter headers instead of applying normal page headers.

## Verification and rollout

Run `npm run test:sso` and `npm run check` in Account, plus
`node --test tests/authorization.test.cjs tests/session-sign-in.test.cjs` in
Cloudence mobile. HTTP checks must verify a valid synthetic callback returns
200 with its strict headers, and a missing/invalid callback returns 400.

Deploy Account to make the route available. No backend or mobile code change,
new app build, session migration or sign-out is required for this recovery page.
Real-device verification is still required: start sign-in in the installed app,
complete Account sign-in, and confirm automatic return or tap **Open Cloudence**.
If Android has disabled supported links for Cloudence, enable them in the
phone's app settings. If a different signing key is used, verify its public
SHA-256 fingerprint against the existing association file before changing it.

Rollback only this route, helper, middleware exception and their tests. Restoring
the previous deployment restores the original 404 fallback; cookies, signing
keys, existing sessions and stored app tokens are unaffected.
