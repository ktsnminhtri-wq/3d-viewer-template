# Worksheet — Antigravity: Plane/Guide UI (round, Apple-style glass)

**Level:** FAST (visual) · **Worktree:** not needed
**Runs in parallel with:** Codex worksheet (`GUIDE_P1P2_CODEX.md`). Codex owns `sketch-controller.js`; you must not edit it in Phase A.

## Rules
- Read `AGENTS.md` first. No commit, push, deploy or cloud changes. No GLB/model/lighting/camera changes.
- Phase A: edit **`sketch.css` only**.
- Phase B (only after Codex reports done and the user approves): you may adjust the HTML template strings at `sketch-controller.js:95-129` (icons/structure) without changing any `data-*`, `id`, `aria-*` or event wiring.
- Use Feather as **style reference only** (round controls, floating tool rail, contextual menu). Do not copy its icons, artwork or layout pixel-for-pixel.

## Scope
1. `.viewer-tool-rail` buttons (Pen, Plane, Section and any buttons other tools add) → **circular** buttons, 44–48 px, clear pressed state.
2. `#planeControls.viewer-plane-controls` panel → rounded glass card (radius ~20–24 px), pill-shaped segmented control for Model / Guide, round or pill buttons for the guide sources.
3. Guide source menu `[data-guide-menu]` with buttons `data-guide-source="draw|face|horizontal|wall-x|wall-z|screen"` (added by Codex). Make it a compact contextual pill bar. "Screen" should look secondary.
4. Visual states from `#planeControls[data-guide-state]`: `picking`, `drawing`, `edge-on` (warning tint on the instruction `[data-guide-instruction]`), `ready`. Highlight the button that matches `[data-guide-source-active]`.
5. Offset slider: rounded track/thumb, value output readable.

## Apple-style glass guidance
- Translucent surface, e.g. `background: rgb(255 255 255 / 0.55)`, `backdrop-filter: blur(20px) saturate(180%)` (plus `-webkit-` prefix), 1 px light inner border/highlight, soft shadow.
- Define colors as CSS custom properties at the top of the Guide section. Provide a dark variant under `prefers-color-scheme: dark`.
- Fallbacks: `@supports not (backdrop-filter: blur(1px))` → opaque surface; `prefers-reduced-transparency: reduce` → opaque; `prefers-reduced-motion` → no transitions.
- Performance: blur only on the rail and panel, never full-screen; no animated blur/filters. The viewer runs heavy WebGL on tablets (Galaxy Tab S9).
- Text contrast ≥ 4.5:1 over a bright model and over a dark model.

## Constraints
- Touch targets ≥ 44 px. No permanent sidebar; panel stays contextual (hidden unless Plane is selected).
- Note: `sketch.css` currently has three cascading `.viewer-tool-rail` blocks (approx. lines 11, 64, 97). Consolidate carefully or override in one clearly-commented final block; don't break Measure/Review/Section rail buttons.
- No new fonts or external assets. Icons stay inline SVG.

## Acceptance criteria
1. Layouts 1280×720, 1180×820, 820×1180, 390×844, 320×568: panel fits, scrolls when constrained, no horizontal overflow, targets ≥ 44 px.
2. Light/dark scheme and reduced-transparency fallback all readable.
3. All existing Plane buttons and Codex's new buttons are still clickable and their pressed/disabled states are visible.
4. With heavy model: orbit with panel open shows no visible frame-rate drop vs. before (quick visual check, one model only).
5. Screenshots: before/after for desktop + tablet portrait only (max 4 images) in `reports/guide-ui/`.

## Report (≤ 20 lines)
Changed selectors, screenshot paths, anything not tested. Save as `reports/GUIDE_UI_ANTIGRAVITY.md`.
