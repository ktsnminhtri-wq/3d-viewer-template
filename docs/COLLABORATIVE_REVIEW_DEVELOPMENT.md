# Collaborative review: development checkpoint

This is an incomplete development checkpoint, not a release or deployment.

The additive `0005_review.sql` migration defines per-project reviewer grants, comments and replies. Apply it only to an isolated development database. The owner grants or revokes a reviewer by verified Clerk subject via `POST /api/projects/:id/reviewers` (`{action, subject}`); the API derives the identity namespace from its configured issuer. The owner and explicitly granted reviewers can access `/api/projects/:id/comments`. Existing public share routes confer no review permission. Reviewer management and review operations use the existing verified session authentication.

Comments have a project ID, current job ID as revision, local position, optional arrow flag, server-derived author, timestamp, status and version. A different current job marks the saved anchor `requires_review`; there is no automatic remapping. Job IDs deliberately err on the side of requiring review even when two artifacts are geometrically compatible. No mesh identity is assumed. Optimized artifacts cannot yet be asserted compatible across jobs.

Comment and reply IDs are client-generated UUIDs with unique database constraints; duplicate submissions return conflict. Status updates require the version previously read and use a conditional update. Text is limited to 2,000 characters and request bodies to 8 KiB. Rendering and client-side text safety remain to be implemented and tested.

The development viewer now contains a review panel, reviewer controls, four-second polling, surface picking, local-position markers and an optional leader. Project links carry the project ID and revision. The model endpoint rejects a pinned revision if the current job differs. Markers are hidden while Section is active; clipping-aware visibility is not implemented. The UI uses text nodes for user content. Picking currently supports mouse input only.

The coordinate contract still needs independent validation across transforms, instancing, orbit, zoom, resize and reload. Real authenticated two-user browser synchronization, full tool arbitration, camera regressions and multiple-model tests remain unverified. The local browser fixture replaces authentication and API responses; it is not an end-to-end authorization test. The implementation must not be deployed as a finished feature until these checks and any resulting fixes are complete.
