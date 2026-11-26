# Auth UX — Google + email code (2026-10-03)

Status: frontend deployed; **sprint OPEN** until Production settings and real login tests pass. No commit/push. No ownership/JWT/API/schema/viewer changes.

## Confirmed audit before changes

Read Production public Frontend API environment before editing code:

- Production issuer: https://clerk.tri-labs.com; home https://app.tri-labs.com.
- App name Tri App. Password enabled and REQUIRED at sign-up; preferred sign-in strategy password. HIBP checks enabled.
- Email required, verified by email_code at sign-up; email_code already enabled as a first factor.
- Google enabled for authentication, but observed Google error reports missing client_id. Enabled does not imply credentials configured. Secret completeness cannot be audited through the public environment endpoint.
- ClerkJS 6/UI 1; existing openSignIn modal used default separate sign-up link. Names optional, phone/username disabled; no required MFA or legal consent in public settings.
- Clerk branding enabled. Active billing plan is not visible via public config; cannot assert the plan. Removal is a Pro feature, absent from Hobby; leave branding intact. [Clerk pricing](https://clerk.com/pricing).

## A. Agent code and release

Changed only cloud-auth.js runtime configuration: prebuilt openSignIn with withSignUp=true and transferable=true, consistent Sign in to Tri Labs titles, Google/email subtitle and existing app colors/font. No custom password/OTP/session handling. Clerk still enforces instance requirements; UI customization does NOT disable passwords.

Frontend version: 9f96cbb4-0c33-4f33-a844-8540ef7be881. Release compared every other served asset with production first: 17 unchanged. Wrangler uploaded only cloud-auth.js. No API deployment or D1 writes. Local dev key/config unchanged. Live browser confirms “Sign in to Tri Labs”, “Continue with Google or email.”, Google/Email/Continue and no separate sign-up footer. Clerk branding retained. Production health 200, private signed-out listing 401; deployed auth asset matches source. Last public settings audit still password enabled/required; no dashboard settings changed by agent.

Syntax PASS; auth/session/ownership integration tests 12/12 PASS. These prove session gating, logout stale response safety, same identity rediscovery, other-user denial, legacy claim safety and public access at fixture level. They do not prove real OTP delivery or Google OAuth success.

Prebuilt sign-in-or-up can transfer new identities into account creation with no separate choice. Keep only email required so no extra name/username/password collection is needed. [Clerk SignIn properties](https://clerk.com/docs/nextjs/reference/components/authentication/sign-in).

## B. User actions — Clerk Dashboard, correct Production instance

1. Open https://dashboard.clerk.com. Select the existing application and **Production**, matching clerk.tri-labs.com. Do not create another instance or delete/recreate users.
2. User & authentication → Email (or Sign-up/sign-in options): keep Sign-up with email ON, Require email ON, Verify at sign-up by **Email verification code**, Sign-in with email ON and Email verification code ON.
3. Before disabling passwords, check existing users have an accessible verified email, and test an existing password account using its email code. If an existing account has an unverified/inaccessible email or additional MFA requirements, resolve that account first; do not assume switching settings migrates it.
4. Password tab: turn OFF Sign-up with password and Sign-in with password; save. If a preferred sign-in option is shown, choose Email verification code. Do not merely disable breach/strength protections while passwords remain enabled. Keep optional names optional and phone/username off.
5. General/application settings: rename display name to **Tri Labs** for Account Portal and email branding. Embedded app title already customized. No paid upgrade needed for this sprint.
6. SSO connections (sometimes Social connections) → existing Google → Enable for sign-up and sign-in ON, Use custom credentials ON. Copy the exact **Authorized Redirect URI** shown there for the next section. Never guess or replace it with app.tri-labs.com's homepage.
7. Keep Home/after sign-in/after sign-up https://app.tri-labs.com. Account Portal accounts.tri-labs.com and FAPI clerk.tri-labs.com remain existing domains. Do not add wildcards. Server CLERK_AUTHORIZED_PARTIES remains exactly https://app.tri-labs.com; development stays separate.

After saving, report only “settings saved”; do not send passwords, OTPs, Client Secret or sk_* keys in chat. Agent can re-read public settings to verify password is off.

## C. User actions — Google Cloud Console

1. Select a Google Cloud project. Google Auth Platform → Branding (or APIs & Services → OAuth consent screen): name **Tri Labs**, support/developer email; choose External for public users. Supply real homepage/privacy/terms URLs when requested; do not invent policy pages. Use only identity scopes needed by Clerk (openid/email/profile).
2. Audience: Testing is for designated testers; add test accounts if testing. For public rollout publish **In production**, completing any Google verification requested.
3. Clients → Create client (or Credentials → Create OAuth client ID), type **Web application**.
4. Authorized JavaScript origins: **https://app.tri-labs.com**, no path/wildcard. If separately using Google One Tap on Account Portal, configure that actual origin separately. No localhost in this Production client unless genuinely required; development uses its own setup.
5. Authorized redirect URI: paste the exact value copied from Clerk Google connection. Its scheme/host/path must match exactly; app homepage is not the OAuth callback.
6. Copy generated Client ID and Client Secret **directly into Clerk Production → Google connection → Use custom credentials → corresponding fields**, Save. Never put the secret in app files, Cloudflare frontend, Git or chat.
7. Test Continue with Google from https://app.tri-labs.com in a regular Chrome/Edge browser. Embedded WebViews are not supported for Google auth; this is separate from the missing-client_id error.

[Official Clerk Google production setup](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/google).

## Existing identity and ownership

Existing password users should sign in with the **same verified email** via email code, retaining the same Clerk user ID. Google can link to an existing identity when emails match and verification requirements are met. Different emails are not automatically the same identity; do not manually merge D1 owners. Unverified email accounts can trigger extra security steps, including password-related recovery. [Clerk account linking](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/account-linking).

Owner continues to be issuer|verified JWT sub; no client-input ownership. No schema changes, reset, user deletion or data reassignment. Record the existing account's project list before transition and compare afterwards; confirm original Clerk user ID in Dashboard without sharing tokens.

## Real test matrix still required

| Test | Action / pass condition | Status |
| --- | --- | --- |
| New email user | One entry form → email → received code → My Projects; no password or separate sign-up choice | Pending settings and manual OTP |
| Existing user | Same verified email code → same user ID and existing projects | Pending |
| Google | Regular Chrome/Edge → Google consent → My Projects; no missing-client_id | Pending credentials |
| Second device | Same account on browser B/Tab S9 sees projects without localStorage copying | Pending |
| Different user | No other user's projects; management denied | Integration PASS; real pending |
| Sign out | Private projects disappear immediately; reload remains signed-out | Integration PASS; real pending |
| Public share | Signed-out incognito existing share renders read-only with no login | API smoke PASS; real render pending |
| Legacy claim | Behavior unchanged, only designated safe legacy fixture | Integration PASS |

App never stores passwords or Google OAuth secrets. Tokens remain inside Clerk session/API Authorization, not URLs or logging. Backend JWT verifier untouched. Do not declare passwordless complete while password.enabled/required is true in Production.

## Git and next work

This sprint edits cloud-auth.js, this document and PROJECT_HANDOFF_CURRENT.md only. Many earlier auth/publisher/camera files remain dirty; no stage-all, commit or push. Review/stage only this sprint's relevant hunks after explicit approval. Next sprint: **Public Share Control MVP**, only after real auth tests pass; not started.
