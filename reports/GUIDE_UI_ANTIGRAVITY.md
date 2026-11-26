# Guide UI Phase A Report (Antigravity)

- **File edited:** `sketch.css` only (`sketch-controller.js` untouched).
- **Changed selectors:**
  - `:root` & `@media (prefers-color-scheme: dark)`: `--guide-*` glass, contrast, state, and slider tokens.
  - `.viewer-shell.viewer-shell .viewer-tool-rail`, `button`, `button[aria-pressed="true"]`, `span`: consolidated into a single Apple-glass capsule rail with 46px circular buttons and desktop-only pill tooltips.
  - `.viewer-shell.viewer-shell #planeControls.viewer-plane-controls`: 22px-radius glass card, `.plane-control-row[role="group"]` segmented Model/Guide pill, pill buttons/select (≥44px).
  - `[data-guide-menu]` & `[data-guide-source="screen"]`: compact 2-column contextual pill bar with secondary dashed `Screen` button.
  - `#planeControls[data-guide-source-active="..."] [data-guide-source="..."]`: active source highlight.
  - `#planeControls[data-guide-state="picking|drawing|edge-on|ready"]` & `[data-guide-instruction]`: state tints (amber warning on `edge-on`).
  - `.plane-guide-offset input[type="range"]` & `output`: rounded track/thumb and tabular-nums output.
  - Fallbacks: `@supports not (backdrop-filter: blur(1px))`, `prefers-reduced-transparency: reduce`, `prefers-reduced-motion: reduce`, responsive rules (`<=900px`, `<=800px`, `<=520px`, `max-height: 360px`).
- **Screenshots (`reports/guide-ui/`):**
  - `reports/guide-ui/before-desktop.png`, `reports/guide-ui/before-tablet-portrait.png`
  - `reports/guide-ui/after-desktop.png`, `reports/guide-ui/after-tablet-portrait.png`
- **Verified:** 1280×720, 1180×820, 820×1180, 390×844, 320×568 (0 errors, 0 horizontal overflow, all 18 targets ≥44px); dark mode; `edge-on` warning tint; orbit with panel open (19 frames / 400ms).
- **Not tested:** Playwright `emulateMedia` does not support `prefers-reduced-transparency` directly, and `@supports not (backdrop-filter)` was verified by inspection only.

## Follow-up: `[hidden]` override fix
- Moved `[hidden]` rule to end of Guide section in `sketch.css` as `.viewer-shell.viewer-shell #planeControls[hidden], .viewer-shell.viewer-shell #planeControls [hidden] { display: none !important; }` so native `hidden` beats `[data-guide-menu]` and `.plane-guide-offset` `display: grid`.
- Verified states on `1280×720`: `Model` (no Guide) hides menu & Offset; `New Guide` shows menu (Offset hidden); choosing `From Face` hides menu & shows instruction.
- Re-ran 5-viewport layout check (`1280×720`, `1180×820`, `820×1180`, `390×844`, `320×568`): panel height `318.98px`, `0` errors, `0` horizontal overflow, all `11` visible targets `≥44px`; retook `after-desktop.png` and `after-tablet-portrait.png`.
