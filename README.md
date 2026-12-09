# Antenna for Signal
![Application screenshot](screenshot.png)

> [!WARNING]
> This was largely vibecoded. It works well for me, but use it at your own risk. I may or may not continue to maintain this work. The good news is, Signal's UI hasn't changed much and your agent could probably easily convert this over to work with a new update. 
> This app is also not affiliated with the Signal Foundation or Catppuccin and is provided exclusively as a 3rd party project with no warranty from either Signal nor myself. I, nor Signal, am responsible for damages that might be caused by the installation of this plugin nor any privacy risks it could possibly bring. 
> This app is only tested to work with the Flatpak version of Signal on Fedora 45.

Desktop mod for **Signal Desktop (Flatpak `org.signal.Signal`)** featuring a system-synced **Catppuccin Latte** (light) and **Catppuccin Mocha** (dark) color theme by default, custom chat backgrounds, frosted floating bars, modernized animations, and an automatic `systemd` re-injection setup that survives `flatpak update`.

## What's Included

- [custom.css](custom.css) — Catppuccin Latte/Mocha color tokens via CSS `light-dark()`, full Axo design-system (`--axo-color-*`) overrides, legacy `manifest.css` selector fixes, frosted floating headers/composer, custom scrollbars, and smooth spring/ease animations (`prefers-reduced-motion` aware).
- [catppuccin-presets.js](catppuccin-presets.js) — Injected into Signal's preload bundle so **Catppuccin Presets** (solids & gradients) work natively inside Signal's Chat Color settings while preserving per-chat user color/gradient overrides, plus custom chat backgrounds, component color settings, and mod info cards.
- [asar_inject.py](asar_inject.py) — Zero-dependency Python ASAR parser, injector, and SHA-256 verifier. Preserves unpacked/symlink entries and replaces `app.asar` atomically so OSTree hardlinks in `/var/lib/flatpak` are never corrupted.
- [apply-theme.sh](apply-theme.sh) — Idempotent injector script with clean upstream backup & `--restore` support.
- [systemd/antenna-for-signal.path](systemd/antenna-for-signal.path) & [systemd/antenna-for-signal.service](systemd/antenna-for-signal.service) — System units watching Flatpak's `active` symlink and `app.asar` to re-apply the mod automatically after updates.
- [install.sh](install.sh) & [uninstall.sh](uninstall.sh) — Installs into `/usr/local/share/antenna-for-signal/` and enables the systemd path watcher.

## Installation

### Linux — Flatpak (Recommended / Automated)

For a system-wide Flatpak install (`/var/lib/flatpak/app/org.signal.Signal`):

```bash
chmod +x install.sh uninstall.sh apply-theme.sh asar_inject.py
sudo ./install.sh
```

Restart Signal Desktop if it is already running.

For a user-scoped Flatpak install (`flatpak install --user`), run `apply-theme.sh` directly without `sudo`:

```bash
./apply-theme.sh \
  --target "$HOME/.local/share/flatpak/app/org.signal.Signal/current/active/files/Signal/resources/app.asar" \
  --backup-dir "$HOME/.local/share/antenna-for-signal"
```

---

### Linux — Native Binary (`.deb`, `.rpm`, Arch, etc.)

Signal Desktop's `app.asar` location depends on your distro/package:

| Package / Distro | Typical `app.asar` Path |
| --- | --- |
| Debian / Ubuntu (`.deb` / `apt`), Fedora (`.rpm`) | `/opt/Signal/resources/app.asar` |
| Arch Linux (`signal-desktop` / AUR) | `/usr/lib/signal-desktop/resources/app.asar` |

#### One-time apply

Close Signal Desktop and pass `--target` to [apply-theme.sh](apply-theme.sh) (replace `/opt/Signal/...` if your distro uses `/usr/lib/signal-desktop/...`):

```bash
chmod +x apply-theme.sh asar_inject.py
sudo ./apply-theme.sh --target /opt/Signal/resources/app.asar
```

To revert back to the original unpatched `app.asar`:

```bash
sudo ./apply-theme.sh --target /opt/Signal/resources/app.asar --restore
```

#### Automatic re-patching after `apt` / `dnf` / `pacman` updates

1. Copy the files to `/usr/local/share/antenna-for-signal/`:
   ```bash
   sudo install -d -m 0755 /usr/local/share/antenna-for-signal /var/lib/antenna-for-signal
   sudo install -m 0644 custom.css catppuccin-presets.js /usr/local/share/antenna-for-signal/
   sudo install -m 0755 asar_inject.py apply-theme.sh /usr/local/share/antenna-for-signal/
   ```
2. Install the systemd units and add a drop-in override pointing to your native binary path (example for `/opt/Signal`):
   ```bash
   sudo install -m 0644 systemd/antenna-for-signal.path systemd/antenna-for-signal.service /etc/systemd/system/
   sudo mkdir -p /etc/systemd/system/antenna-for-signal.path.d /etc/systemd/system/antenna-for-signal.service.d

   printf '[Path]\nPathChanged=\nPathChanged=/opt/Signal/resources/app.asar\n' | \
     sudo tee /etc/systemd/system/antenna-for-signal.path.d/native.conf >/dev/null

   printf '[Service]\nEnvironment=SIGNAL_ASAR=/opt/Signal/resources/app.asar\nReadWritePaths=/opt/Signal /var/lib/antenna-for-signal\n' | \
     sudo tee /etc/systemd/system/antenna-for-signal.service.d/native.conf >/dev/null

   sudo systemctl daemon-reload
   sudo systemctl enable --now antenna-for-signal.path
   sudo systemctl start antenna-for-signal.service
   ```

---

### Windows (Experimental / Manual)

Because [asar_inject.py](asar_inject.py) uses only the Python 3 standard library (no Node.js or `@electron/asar` required), it can run directly on Windows.

> [!WARNING]
> **Windows Caveats (Untested):**
> - **Electron ASAR Integrity (`EnableEmbeddedAsarIntegrityValidation`)**: Electron 30+ on Windows supports embedded ASAR header hash validation. If Signal's Windows binary ships with this fuse enabled (`1`), modifying `app.asar` will cause Signal to terminate immediately on launch unless the integrity check is disabled or bypassed.
> - **Auto-updates**: Signal's Windows updater overwrites `app.asar` on update, so you will need to re-run the injector (or schedule it via Windows Task Scheduler).

1. Install **Python 3.10+** and clone/download this repository.
2. Fully close Signal Desktop (check the system tray), then open **PowerShell** in the repository folder:

```powershell
$Asar = "$env:LOCALAPPDATA\Programs\signal-desktop\resources\app.asar"
$Backup = "$env:LOCALAPPDATA\antenna-for-signal\app.asar.bak"

# 1. Save a clean backup if not already backed up
New-Item -ItemType Directory -Force -Path (Split-Path $Backup) | Out-Null
if (-not (Test-Path $Backup)) {
  Copy-Item $Asar $Backup
}

# 2. Inject custom.css + catppuccin-presets.js and verify
python .\asar_inject.py --inject $Asar --css .\custom.css --presets-js .\catppuccin-presets.js
python .\asar_inject.py --verify $Asar
```

To restore the original `app.asar`:

```powershell
Copy-Item "$env:LOCALAPPDATA\antenna-for-signal\app.asar.bak" "$env:LOCALAPPDATA\Programs\signal-desktop\resources\app.asar" -Force
```

To re-apply automatically after updates, you can create a **Windows Task Scheduler** task (triggered at logon) that runs `python asar_inject.py --check ...` and only calls `--inject` when `--check` returns non-zero.

---

### macOS (Experimental / Manual)

Signal Desktop on macOS stores its archive at `/Applications/Signal.app/Contents/Resources/app.asar`.

> [!WARNING]
> **macOS Caveats (Untested):**
> - **Apple Code Signing / AMFI**: Modifying `app.asar` inside `Signal.app` invalidates Signal's official Apple code signature, causing macOS to kill the app (`SIGKILL`) on launch unless you ad-hoc re-sign the bundle (`codesign --force --deep --sign - /Applications/Signal.app`).
> - **Permissions & Updates**: Ad-hoc re-signing changes the app's code-signing identity, which can reset macOS TCC permissions (Camera, Microphone, Screen Recording, Notifications) and break built-in Squirrel auto-updates.
> - **Electron ASAR Integrity (`ElectronAsarIntegrity`)**: Electron on macOS supports `ElectronAsarIntegrity` in `Info.plist`. If Signal enables this check on macOS, `Info.plist` must also reflect the updated ASAR header hash (which requires re-signing afterward) or Electron will refuse to start.

1. Quit Signal Desktop completely (`Cmd+Q`).
2. Run in **Terminal** inside the repository folder:

```bash
ASAR="/Applications/Signal.app/Contents/Resources/app.asar"
BACKUP_DIR="$HOME/Library/Application Support/antenna-for-signal"
mkdir -p "$BACKUP_DIR"

# 1. Save clean backup (if current app.asar is unpatched)
if ! python3 ./asar_inject.py --is-patched "$ASAR"; then
  cp "$ASAR" "$BACKUP_DIR/app.asar.bak"
fi

# 2. Inject theme + presets and verify
python3 ./asar_inject.py --inject "$ASAR" --css ./custom.css --presets-js ./catppuccin-presets.js
python3 ./asar_inject.py --verify "$ASAR"

# 3. (If macOS refuses to open due to invalid signature) Ad-hoc re-sign:
# codesign --force --deep --sign - /Applications/Signal.app
```

To automate re-patching after updates on macOS, a `launchd` user agent (`~/Library/LaunchAgents/com.venykrid.antenna-for-signal.plist`) using `WatchPaths` on `/Applications/Signal.app/Contents/Resources/app.asar` can run the same idempotent check/inject script.

## Customizing Colors

Edit `/usr/local/share/antenna-for-signal/custom.css` (or edit `custom.css` in this repo and re-run `sudo ./install.sh`), then apply immediately:

```bash
sudo /usr/local/share/antenna-for-signal/apply-theme.sh
```

To switch accents (e.g., from `--ctp-teal` to `--ctp-mauve` or `--ctp-blue`), update `--ctp-accent` and the `--ctp-accent-surface*` variables at the top of `custom.css`.

## Verifying & Troubleshooting

Check watcher and service status:

```bash
systemctl status antenna-for-signal.path
journalctl -u antenna-for-signal.service -n 30
```

Verify archive integrity:

```bash
python3 /usr/local/share/antenna-for-signal/asar_inject.py --verify \
  /var/lib/flatpak/app/org.signal.Signal/current/active/files/Signal/resources/app.asar
```

## Uninstalling

```bash
sudo ./uninstall.sh
```

This disables the systemd watcher, restores the clean upstream `app.asar` from `/var/lib/antenna-for-signal/app.asar.bak`, and removes `/usr/local/share/antenna-for-signal/`.
