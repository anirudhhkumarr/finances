# Finances Project Guidelines

## Testing & Verification
Before committing or pushing UI changes, verify on **both web (desktop) and mobile** layouts:

1. **Build & Lint:**
   - Run `npm run lint` and `npm run build` and ensure both pass cleanly.

2. **Web (Desktop) layout:**
   - Check at a standard desktop viewport (e.g., `1280×800`) with a fine pointer (`pointer: fine`).
   - Confirm no console or page errors, proper alignment, and native keyboard input behavior (e.g., `inputMode="decimal"`, not `readOnly`).

3. **Mobile layout (touch):**
   - Check at both a standard phone viewport (`390×844`) and a compact phone viewport (`375×667`) with touch enabled (`has_touch=True` and `(pointer: coarse)` matching `true`).
   - Verify scrolling to the **top, middle, and bottom-most rows** so no inputs or buttons are hidden behind the fixed bottom navigation bar (`.app-sidebar-minimal`).
   - Verify interactive overlays/sheets (such as `.number-pad-sheet`) do not obscure the active input — confirm the input remains fully visible between any sticky headers and the top edge of the bottom bar/sheet.
   - Visually inspect screenshots from both desktop and mobile checks before reporting completion or pushing.
