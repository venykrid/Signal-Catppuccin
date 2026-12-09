# Antenna for Signal — Agent Guide (`AGENTS.md`)

Guide for AI coding agents working on, updating, or adapting **Antenna for Signal** (`venykrid`, `https://github.com/venykrid/antenna-for-signal`) — especially when Signal Desktop ships a UI/ASAR update.

---

## 1. Project Overview

- **Target**: Signal Desktop (v8.36.x; Axo Design System + legacy `manifest.css` + Tailwind CSS), primarily Flatpak `org.signal.Signal` on Linux (with manual patch instructions in [README.md](README.md) for Linux native binaries, Windows, and macOS).
- **What it injects into Signal's `app.asar`**:
  1. Adds `stylesheets/custom.css` and inserts `@import "custom.css";` at the top of `stylesheets/manifest.css`.
  2. Appends `catppuccin-presets.js` inside the closing tail of `bundles/preload/main.js` (so DOM hooks share the same isolated preload world as Signal's React runtime and React fibers).
- **Important**: Preserve the author's warning blockquote at the top of [README.md](README.md) (lines 3–6) unless explicitly asked to change it.

---

## 2. Repository Map

| File | Purpose |
| :--- | :--- |
| [custom.css](custom.css) | Catppuccin Latte/Mocha tokens (`html body.light-theme` / `html body.dark-theme` + `light-dark()` color fallbacks), Axo `--axo-color-*` overrides, floating frosted header/composer/sidebar, animations, exit-ghost keyframes, Chat Background patterns/picker styling, and startup welcome card/bubble styling. |
| [catppuccin-presets.js](catppuccin-presets.js) | Isolated-world DOM script injected into `bundles/preload/main.js`. Adds Catppuccin solid/gradient bubble presets (via Signal's React fiber props), global + per-chat Chat Backgrounds (`localStorage` key `antenna-for-signal-bg-v1`) stretched behind frosted `.NavTabs` / `.NavSidebar`, welcome screen card + active-mod note, Settings info card + page transition trigger, and unmounted-overlay exit-ghost clones. |
| [asar_inject.py](asar_inject.py) | Zero-dependency Python 3 ASAR reader/writer/verifier (`--check`, `--is-patched`, `--inject`, `--verify`). Recomputes Chromium Pickle headers & 4 MiB SHA-256 block integrity metadata and replaces targets atomically (`os.replace`) so OSTree hardlinks are safely broken. |
| [apply-theme.sh](apply-theme.sh) | Idempotent wrapper around `asar_inject.py`. Saves clean upstream `app.asar.bak` in `--backup-dir` (default `/var/lib/antenna-for-signal`) whenever target is unpatched, skips patching if `--check` exits `0`, and supports `--restore` and `--force`. |
| [install.sh](install.sh) | Root installer (with `--dry-run`, `--no-color`, `--help`) copying runtime files to `/usr/local/share/antenna-for-signal/`, installing systemd units to `/etc/systemd/system/`, enabling `antenna-for-signal.path`, and running `apply-theme.sh`. |
| [uninstall.sh](uninstall.sh) | Stops/removes systemd units, restores upstream `app.asar.bak` via `apply-theme.sh --restore`, and cleans `/usr/local/share/antenna-for-signal` (and `/var/lib/antenna-for-signal` unless `--keep-backup`). |
| [systemd/antenna-for-signal.path](systemd/antenna-for-signal.path) | Watches Flatpak `active` symlink and `app.asar` for upstream updates. |
| [systemd/antenna-for-signal.service](systemd/antenna-for-signal.service) | `oneshot` service (`ProtectSystem=strict`) running `/usr/local/share/antenna-for-signal/apply-theme.sh`. |
| [README.md](README.md) | User documentation (Flatpak, Linux binary, Windows, macOS). |
| [.gitignore](.gitignore) | Ignores `*.asar`, `*.asar.bak`, and `app.asar.unpacked/` — never commit Electron archives. |

---

## 3. Patching & System Architecture

- **Electron fuses**: On the Flatpak Signal binary, `EnableEmbeddedAsarIntegrityValidation = 0` and `OnlyLoadAppFromAsar = 1`. ASAR header entry `integrity` metadata is still recomputed per 4 MiB block by `compute_integrity()` in [asar_inject.py](asar_inject.py) for clean verification and cross-platform compatibility.
- **OSTree / Flatpak safety**: Files inside `/var/lib/flatpak/` are hardlinked into the OSTree repo. `asar_inject.py` and `apply-theme.sh` always write to a temp file in the destination directory and swap via `os.replace` / `mv -f` so OSTree objects are never mutated in place.
- **Systemd idempotency**: `antenna-for-signal.path` triggers whenever `app.asar` changes, so `apply-theme.sh` **must** exit early via `asar_inject.py --check` (`exit 0`) when the target already matches `custom.css` and `catppuccin-presets.js`. Otherwise systemd would loop on every run.
- **Sandbox & system rule for agents**:
  - Do **not** run `sudo` or directly modify `/var/lib/flatpak/`, `/usr/local/share/antenna-for-signal/`, `/var/lib/antenna-for-signal/`, or `/etc/systemd/system/`.
  - Always test patching against temporary copies in `/tmp/test-signal/` and remove `/tmp/test-signal/` when done. Ask the user to run `sudo ./install.sh` (or `sudo /usr/local/share/antenna-for-signal/apply-theme.sh --restore` to revert).

---

## 4. Inspecting Signal's Upstream `app.asar` (Read-Only)

Look for an unpatched reference archive in either:
1. `./app.asar` (if the user keeps an unpatched copy in the repo root, gitignored via `.gitignore`)
2. `/var/lib/antenna-for-signal/app.asar.bak` (saved automatically on install)
3. `/var/lib/flatpak/app/org.signal.Signal/current/active/files/Signal/resources/app.asar` (live patched or upstream archive; readable without root)

Use `asar_inject.py` helpers in a read-only Python command to inspect Signal's CSS classes, Tailwind utilities, HTML load order, and minified React/preload bundle (`bundles/preload/main.js`):

```bash
python3 - <<'PY'
import sys, re
sys.path.insert(0, ".")
import asar_inject

asar_path = "/var/lib/antenna-for-signal/app.asar.bak"
# Fallback if bak isn't readable:
# asar_path = "/var/lib/flatpak/app/org.signal.Signal/current/active/files/Signal/resources/app.asar"

with open(asar_path, "rb") as f:
    header, base = asar_inject.read_asar_header(f)
    bg_html = asar_inject.read_entry_bytes(f, base, asar_inject.get_entry(header, "background.html")).decode()
    manifest = asar_inject.read_entry_bytes(f, base, asar_inject.get_entry(header, "stylesheets/manifest.css")).decode()
    tailwind = asar_inject.read_entry_bytes(f, base, asar_inject.get_entry(header, "stylesheets/tailwind.css")).decode()
    preload = asar_inject.read_entry_bytes(f, base, asar_inject.get_entry(header, "bundles/preload/main.js")).decode()

print("background.html length:", len(bg_html))
for m in re.finditer(r"ConversationView__header", preload):
    print(preload[max(0, m.start() - 120):m.end() + 240])
PY
```

---

## 5. Key Invariants & Hard-Won Pitfalls

Follow these rules closely — every item below corresponds to a real regression previously diagnosed in Signal Desktop:

### CSS & Layout Invariants ([custom.css](custom.css))
1. **CSS cascade specificity**: `background.html` loads `quill.css` → `manifest.css` → `tailwind.css`, and `@import "custom.css";` is inserted at the **top** of `manifest.css`. Because `custom.css` evaluates *before* `manifest.css` rules of equal specificity, scope component rules under `html body:is(.light-theme, .dark-theme)` (or `html body.light-theme` / `html body.dark-theme`) to reliably out-rank `manifest.css`.
2. **`light-dark()` is colors-only**: CSS `light-dark(a, b)` only accepts `<color>` values. Passing unitless numbers (such as opacity `0.14` or z-index) makes the custom property invalid at computed-value time. Always declare numeric theme overrides separately under `html body.light-theme` and `html body.dark-theme`.
3. **Never put `overflow: visible` on `.ConversationView__pane`**: `.ConversationView__pane` is a flex column whose `overflow-y: auto` gives it Flexbox's automatic `min-height: 0`. Overriding it to `overflow: visible` causes the pane to expand to the full message history height, which deletes the scrollbar, triggers an infinite load-older-messages scroll-up loop, pushes `.ConversationView__composition-area` off the bottom, and scrolls `.ConversationView__header` out of view.
4. **Never put `scroll-behavior: smooth` on virtualized/scroll-anchored timelines**: Avoid `scroll-behavior: smooth` on `.module-timeline__messages__container`, `.ConversationView__timeline`, `.module-conversation-list`, and `.axo-scroll-area-mask` — smooth scrolling fights Signal's virtual scroll anchoring and makes the scrollbar jump upward.
5. **Popper / Radix positioning safety**: Always animate popups/menus/pickers using CSS individual properties (`scale`, `translate`, `rotate`) and never overwrite `transform` with `animation-fill-mode: both`, or you will wipe out Popper.js / Radix inline `transform: translate3d(...)` positioning coordinates.
6. **Reaction picker visibility**: Signal's `manifest.css` sets `opacity: 0; animation-fill-mode: forwards;` on `.module-ReactionPickerPicker--picker-style .module-ReactionPickerPicker__button`. Whenever `custom.css` overrides their `animation` with `backwards`, explicitly keep `opacity: 1;` on `.module-ReactionPickerPicker` and `.module-ReactionPickerPicker__button` so buttons do not vanish when their entrance stagger finishes.
7. **Outgoing bubble multi-message gradients (`background-attachment: fixed`)**:
   - Outgoing messages use `background: var(--module-message__container-bg, var(--axo-color-surface-message-outgoing)); background-attachment: fixed;` so gradients span smoothly across all visible outgoing bubbles.
   - CSS `background-attachment: fixed` breaks (becomes per-bubble `scroll`) whenever the element **or any ancestor** has `transform`, `translate`, or `scale`.
   - Keep `.ConversationPanel` transform-free; animate chat switches via opacity-only `ctp-fade-in` on `.ConversationView__timeline`, and animate incoming/outgoing bubbles (`ctp-msg-in-left` / `ctp-msg-in-right`) using `opacity` + `top` + `inset-inline-start` on `position: relative` bubbles (no `translate`/`scale`, and no `transform` on bubble `:hover`).
8. **Chromium Backdrop Roots (`backdrop-filter`)**: Tailwind's `@container` (`container-type: inline-size`) on `.ConversationView__header > div` creates a Chromium Backdrop Root that blocks `backdrop-filter` blur behind `.module-ConversationHeader` and pinned `<section>`. Keep `container-type: normal;` on `.ConversationView__header > div`, and keep `.ConversationView__composition-area .module-composition-input__input` low-alpha so the composer pill blur stays visible.

### Preload JS & DOM Hooks ([catppuccin-presets.js](catppuccin-presets.js))
9. **Same-world injection requirement**: `bundles/main.js` sets `contextIsolation: true`. A `<script>` in `background.html` runs in the main world and cannot read React fibers (`__reactFiber$...`). That is why [catppuccin-presets.js](catppuccin-presets.js) is injected into `bundles/preload/main.js` (and legacy `<script src="stylesheets/catppuccin-presets.js">` tags in `background.html` are stripped by `asar_inject.py`).
10. **Strict IIFE tail injection**: Signal's `bundles/preload/main.js` is evaluated as a single function expression wrapper:
    `(function(require, __dirname, exports){ ... })\n//# sourceURL=bundles:///preload/main.js`
    - Never append code after `})` (syntax/loader failure stalls Signal infinitely on startup).
    - Never use heuristic `rfind("\n})")` — minified strings inside bundles (e.g., `redux-logger` template literals) contain `\n});`, which causes syntax errors if split.
    - When stripping a prior injection block with `PRELOAD_BLOCK_RE`, never consume the newline before `})`.
11. **React reconciliation & exit-ghost clones**:
    - Never reparent or unwrap React-owned nodes (only insert siblings or apply CSS classes/properties).
    - Signal's `Lightbox` and Radix `AxoDropdownMenu` / `AxoContextMenu` unmount immediately on close (`AxoBaseLayer` does not forward `ref` to Radix `Presence`), so `[data-state="closed"]` CSS never runs natively. `handleRemovedNodes()` captures unmounting overlays synchronously in `MutationObserver` and mounts inert (`aria-hidden`, `inert`, `pointer-events: none`) `.ctp-exit-ghost` clones (stripping duplicate `id` attributes and muting/pausing cloned media) that auto-remove after animation.
    - During background crossfades, assign unique generation-based `scopeId` prefixes (`app-<gen>`, `preview-<gen>`) so outgoing and incoming `<pattern id="...">` SVG definitions never collide while both are mounted.
    - Keep `MutationObserver` scans RAF-coalesced (`scheduleScan()`) and strictly idempotent (check signatures before mutating DOM) to avoid startup lag or observer feedback loops.

---

## 6. Verification Checklist After Any Edit

Run every check on a **temporary copy in `/tmp/test-signal`** (never edit the live Flatpak `app.asar` directly from tools, and never commit `.asar` files):

```bash
set -euo pipefail
WORK="$(pwd)"
TMP="/tmp/test-signal"
rm -rf "$TMP" && mkdir -p "$TMP"

# 1. CSS & JS & Python static checks
python3 - <<'PY'
import re
text = open("custom.css", encoding="utf-8").read()
cleaned = re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)
assert cleaned.count("{") == cleaned.count("}"), "Unbalanced braces in custom.css"
assert not re.findall(r"light-dark\(\s*[0-9.]+\s*,", cleaned), "Numeric light-dark() found"
print("custom.css checks: OK")
PY
node --check catppuccin-presets.js
python3 -m py_compile asar_inject.py
bash -n apply-theme.sh install.sh uninstall.sh

# 2. Multi-pass ASAR injection, idempotency, --force re-patch, & recovery test
# Use ./app.asar if present, otherwise /var/lib/antenna-for-signal/app.asar.bak or live Flatpak app.asar
SRC_ASAR="./app.asar"
[[ -f "$SRC_ASAR" ]] || SRC_ASAR="/var/lib/antenna-for-signal/app.asar.bak"
[[ -f "$SRC_ASAR" ]] || SRC_ASAR="/var/lib/flatpak/app/org.signal.Signal/current/active/files/Signal/resources/app.asar"

cp "$SRC_ASAR" "$TMP/test.asar"
./apply-theme.sh --target "$TMP/test.asar" --backup-dir "$TMP/bak"   # Pass 1 (inject + verify)
./apply-theme.sh --target "$TMP/test.asar" --backup-dir "$TMP/bak"   # Pass 2 (must report up-to-date)
./apply-theme.sh --force --target "$TMP/test.asar" --backup-dir "$TMP/bak"  # Pass 3 (re-patch already-patched ASAR)

# 3. Verify extracted bundles/preload/main.js compiles as valid JS IIFE
python3 - <<'PY'
import sys, subprocess
from pathlib import Path
sys.path.insert(0, ".")
import asar_inject

with open("/tmp/test-signal/test.asar", "rb") as f:
    h, b = asar_inject.read_asar_header(f)
    data = asar_inject.read_entry_bytes(f, b, asar_inject.get_entry(h, "bundles/preload/main.js"))

out = Path("/tmp/test-signal/preload.js")
out.write_bytes(data)
subprocess.run(["node", "--check", str(out)], check=True)
js_check = r"""
const fs = require('fs'), vm = require('vm');
const s = fs.readFileSync(process.argv[1], 'utf8');
if (!s.startsWith('(function(')) throw new Error('Bad head');
if (!s.endsWith('/*ANTENNA_FOR_SIGNAL_END*/\n})\n//# sourceURL=bundles:///preload/main.js')) {
  throw new Error('Bad tail');
}
new vm.Script(s);
console.log('preload vm.Script: PASSED');
"""
subprocess.run(["node", "-e", js_check, str(out)], check=True)
PY

# 4. Preview installer cleanly without root & clean up
./install.sh --dry-run --no-color
rm -rf "$TMP"
```

After all checks pass, instruct the user to run `sudo ./install.sh` and restart Signal Desktop.
