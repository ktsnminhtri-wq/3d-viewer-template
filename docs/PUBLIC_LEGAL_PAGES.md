# Public legal pages — 2026-10-03

Status: **deployed**, version 6af348f6-8336-485a-a500-d35ce1c6ec04. Public contact authorized by user: kts.nguyentri@gmail.com. No commit/push/staging.

Live signed-out checks PASS: / returns 200; /privacy.html and /terms.html use existing Cloudflare HTML canonicalization (307 to /privacy and /terms), then return 200 without login. Live legal HTML matches source and contains the correct mailto address, no scripts or private project data; homepage footer has both links. Existing routing configuration retained. Only legal.css, privacy.html, terms.html, cloud.html/index.html and cloud.css assets changed; auth/viewer/backend retained. Evidence: ignored .wrangler/auth-closeout/legal-live-checks.json. Local 360/800/1280px reviews PASS as recorded below.

## Scope

Created privacy.html, terms.html and legal.css; updated cloud.html public footer/brand/product description, cloud.css footer styles, and build-cloud-frontend.mjs static copy list. PROJECT_HANDOFF_CURRENT.md and this document record the checkpoint. No changes to auth/JWT/backend/D1/viewer/publisher/processing.

Privacy text cross-checked against current auth docs and Worker implementation: Clerk account/session handling, verified account identifier in D1, private source/optimized files in R2, developer-operated model processing, public project name/READY artifacts by link, no current share expiry/revocation, no self-service project deletion or published automatic retention schedule. No absolute security or GDPR/CCPA claims; no ungrounded selling claims. User IP rights retained; permission to process/store/display is limited to service provision. No invented corporate identity.

Contact email is configured directly in both static HTML pages (mailto and visible text), currently kts.nguyentri@gmail.com. User explicitly supplied this public contact; no address inferred from Git author identity.

## Verification and isolated release

Build and Wrangler frontend dry-run PASS. Legal pages contain no scripts, auth dependency or project data. Browser review: 360px mobile, 800px tablet, 1280px desktop with no horizontal overflow; desktop visual review PASS. Public shell footer links target /privacy.html and /terms.html and remain visible while signed out.

Prepared dist/cloud-pages using Production public key; overlaid the 12 production viewer/share assets from ignored baseline snapshot and excluded camera-framing.js. Compared other served static files with live production: only index.html/cloud.html/cloud.css differ; new privacy.html/terms.html/legal.css. Current auth script remains byte-identical to production.

Deployment used the prepared isolated artifact directly with Wrangler frontend config; no generic rebuild/deploy wrapper was used. Draft tokens removed and release isolation confirmed before deployment. Canonical redirect and final signed-out HTTP 200 recorded separately above.

## Google Auth Platform values

| Field | Value |
| --- | --- |
| Application name | Tri Labs |
| Application home page | https://app.tri-labs.com |
| Privacy policy | https://app.tri-labs.com/privacy.html |
| Terms of service | https://app.tri-labs.com/terms.html |
| Authorized domain | tri-labs.com |
| OAuth client JavaScript origin | https://app.tri-labs.com |
| OAuth redirect URI | https://clerk.tri-labs.com/v1/oauth_callback |

Use the redirect URI above only if it exactly matches the Authorized Redirect URI shown by the Production Clerk Google connection. These are client settings, separate from branding URLs. Public pages do not by themselves complete Google verification or configure OAuth credentials. [Google OAuth policies](https://developers.google.com/identity/protocols/oauth2/policies), [Clerk Google setup](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/google).

Do not start another sprint. Earlier dirty auth/camera/publisher files remain untouched; review only this sprint's file/hunk set after explicit commit authorization.
