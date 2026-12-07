#!/usr/bin/env bash
# Install Signal Catppuccin theme, injector, and systemd auto-repatch units to /usr/local.

set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Please run as root (e.g. sudo ./install.sh)." >&2
  exit 1
fi

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
INSTALL_DIR="/usr/local/share/signal-catppuccin"
BACKUP_DIR="/var/lib/signal-catppuccin"
SYSTEMD_DIR="/etc/systemd/system"

install -d -m 0755 "$INSTALL_DIR" "$BACKUP_DIR"
install -m 0644 "$SCRIPT_DIR/custom.css" "$INSTALL_DIR/custom.css"
install -m 0644 "$SCRIPT_DIR/catppuccin-presets.js" "$INSTALL_DIR/catppuccin-presets.js"
install -m 0755 "$SCRIPT_DIR/asar_inject.py" "$INSTALL_DIR/asar_inject.py"
install -m 0755 "$SCRIPT_DIR/apply-theme.sh" "$INSTALL_DIR/apply-theme.sh"

install -m 0644 "$SCRIPT_DIR/systemd/signal-catppuccin.path" "$SYSTEMD_DIR/signal-catppuccin.path"
install -m 0644 "$SCRIPT_DIR/systemd/signal-catppuccin.service" "$SYSTEMD_DIR/signal-catppuccin.service"

systemctl daemon-reload
systemctl enable --now signal-catppuccin.path

"$INSTALL_DIR/apply-theme.sh"

echo ""
echo "Installed to $INSTALL_DIR and enabled signal-catppuccin.path."
echo "Signal Desktop updates via Flatpak will now be re-themed automatically."
