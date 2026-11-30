# Authentication reCAPTCHA v3

This integration requires configuration in both CheFu-Account and chefu-inc-backend before deployment. Missing configuration fails closed; there is no development bypass.

## Keys and domains

1. Open the [Google reCAPTCHA Admin console](https://www.google.com/recaptcha/admin/create) and register a **reCAPTCHA v3 (score based)** site compatible with `grecaptcha.execute` and the `siteverify` API. Do not use a v2 key or an Enterprise-only assessment key.
2. Register the account application's domains, such as `myaccount.chefu.co.za`. Use hostnames without schemes, ports, paths, or wildcards. Register `localhost` for local development. Separate development/staging and production key pairs are recommended.
3. Copy the **site key** to the frontend's `NEXT_PUBLIC_RECAPTCHA_SITE_KEY`. Copy the matching **secret key** to the backend's `RECAPTCHA_SECRET_KEY` using the deployment secret manager. Never commit keys or put the secret in a `NEXT_PUBLIC_` variable.
4. Set backend `RECAPTCHA_ALLOWED_HOSTNAMES` to a comma-separated list of exact frontend hostnames accepted in that environment. Example development value: `localhost`. Example production value: `myaccount.chefu.co.za`. Google domain registration may include subdomains; the backend deliberately requires each allowed hostname explicitly.
5. Set backend `RECAPTCHA_MIN_SCORE=0.5` initially, then review real traffic scores and adjust within 0–1. Invalid configuration returns HTTP 503.
6. Rebuild/redeploy the frontend after setting its public key, and restart/redeploy the backend after setting its variables. Coordinate the rollout: old password clients without tokens will be rejected, including legacy `/auth/login` API clients. Native clients should continue using the existing hosted OAuth/PKCE flow.

## Protected operations

| Backend POST endpoint | Action |
| --- | --- |
| `/auth/login` | `login` |
| `/auth/session/password` | `login` |
| `/auth/device/complete` | `login` |
| `/auth/email-verification/send` (including resends) | `register` |
| `/auth/email-verification/verify` | `register` |
| `/auth/password-reset/request` | `forgot_password` |

The controller guard verifies before handlers run, removes `recaptchaToken` from the request body, and preserves the existing auth response and user document formats. Google verifies single use and rejects expired/replayed tokens across server instances. The verifier additionally checks challenge age, action, exact hostname, and score with a five-second network deadline. Tokens are generated at submission, never during rendering, cached, logged, or persisted.

Password reset completion is currently hosted by Firebase via `generatePasswordResetLink`; there is no local reset-password form or API to protect. `reset_password` is supported by the utility and verifier for a future local completion flow, which must add its guard mapping and fresh frontend token before shipping. MFA continuation, passkeys, and existing ID-token/session endpoints retain their existing credential verification and rate limits.

The guard applies a shared budget of 20 protected authentication attempts per IP per minute before calling Google, in addition to the existing endpoint/email limits. For multiple backend replicas configure the existing `RUNTIME_LIMIT_STORE=redis` and its connection settings so budgets are shared without storing CAPTCHA tokens in Firestore. The existing Firestore limiter is also supported. Keep the Google badge visible. The current nonce-based CSP permits the trusted script and its dynamically loaded dependencies; any additional hosting CSP must also permit Google's reCAPTCHA frames and network requests.

## Validation

Frontend: `npm run test:recaptcha`, `npm run test:sso`, `npm run check`, `npm run build`.

Backend (from chefu-inc-backend): `npm run test:recaptcha`, `npm run test:security`, `npm run build`.

Automated verification tests mock Google; they never use production credentials. They exercise success, missing/invalid/expired/replayed tokens, mismatched actions/hosts, low scores, invalid configuration, HTTP/JSON/network failures and actual abort timeouts. Frontend tests check readiness, script failures, execution timeouts, fresh tokens and request bodies. Existing auth tests cover Firestore/session behavior.

Before production, use real development keys to submit login, device login, registration, resends, verification, and forgot-password in a browser; confirm existing loading, MFA, redirects, and generic reset messaging. Follow the Firebase reset email to complete the hosted reset. Block Google's script/network to verify visible recoverable errors, and confirm rejected CAPTCHA requests do not create users or sessions. Inspect staging Firestore records and session cookies before/after successful authentication. Confirm the secret is absent from browser requests and built frontend assets. No live Firestore or Google verification is performed by the automated suite.

Protocol references: [Google v3 integration](https://developers.google.com/recaptcha/docs/v3), [server verification and token restrictions](https://developers.google.com/recaptcha/docs/verify).

## Implementation files

Created in CheFu-Account:

- `src/lib/recaptcha.ts`
- `src/types/recaptcha.d.ts`
- `src/app/_components/RecaptchaScript.tsx`
- `tests/recaptcha.test.mjs`
- `docs/recaptcha.md`

Modified in CheFu-Account:

- `src/lib/chefu-account.ts` (fresh token per protected request)
- `src/app/device/page.tsx` (device password login token)
- `src/app/layout.tsx` (nonce-bearing Next.js Script component)
- `tests/account-entry.test.mjs`, `tests/saved-accounts.test.mjs` (new utility dependency in existing test fixtures)
- `.env.example`, `package.json` (configuration and test command)

Created in chefu-inc-backend:

- `src/modules/auth/recaptcha.service.ts`
- `src/modules/auth/recaptcha.guard.ts`
- `src/modules/auth/recaptcha.spec.ts`
- `src/modules/auth/recaptcha-http.spec.ts`

Modified in chefu-inc-backend:

- `src/modules/auth/auth.controller.ts` (controller guard)
- `src/modules/auth/auth.module.ts` (dependency registration)
- `.env.example`, `package.json` (configuration and test command)

Existing privacy edits and the existing backend auth-security test edit were left untouched. All new files are below 500 lines. No Firestore schema, password hashing, session signing, or UI redesign was introduced.

## Executed verification (2026-11-30)

- Backend production build: passed.
- Frontend production build: passed.
- Frontend type checking and lint: passed.
- Backend lint on all changed/new TypeScript files: passed.
- CAPTCHA tests: 22 backend tests and 5 frontend tests passed. The backend suite includes real HTTP requests through the existing Nest controller, with Google mocked.
- Existing backend security suite: 69 tests passed, including mocked Firestore profile writes, registration, sessions, credential revocation and MFA.
- Existing frontend SSO suite: 43 passed, 3 failed. The same three saved-account loading-feedback assertions reproduce when loading `AccountChooser.tsx` from Git HEAD. Those failures are outside the CAPTCHA changes.
- Full backend type checking remains blocked by existing errors in `app-registration.spec.ts` and `cloudence.service.spec.ts`. Full backend lint also reports existing errors in unrelated files.
- Scanned 127 frontend source and built static asset files: no backend secret variable references. No backend CAPTCHA secret was configured for a literal secret-value scan.
- Live Google verification, real browser submissions and live Firestore validation remain manual checks after keys/domains are configured. No real secrets were added.
