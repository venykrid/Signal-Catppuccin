#!/usr/bin/env bash
# Uninstall Signal Catppuccin theme, systemd units, and restore upstream app.asar.

set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Please run as root (e.g. sudo ./uninstall.sh)." >&2
  exit 1
fi

INSTALL_DIR="/usr/local/share/signal-catppuccin"
BACKUP_DIR="/var/lib/signal-catppuccin"
SYSTEMD_DIR="/etc/systemd/system"
KEEP_BACKUP=0

if [[ "${1:-}" == "--keep-backup" ]]; then
  KEEP_BACKUP=1
fi

systemctl disable --now signal-catppuccin.path 2>/dev/null || true
systemctl stop signal-catppuccin.service 2>/dev/null || true

rm -f "$SYSTEMD_DIR/signal-catppuccin.path" "$SYSTEMD_DIR/signal-catppuccin.service"
systemctl daemon-reload

if [[ -x "$INSTALL_DIR/apply-theme.sh" && -f "$BACKUP_DIR/app.asar.bak" ]]; then
  "$INSTALL_DIR/apply-theme.sh" --restore || true
fi

rm -rf "$INSTALL_DIR"
if [[ "$KEEP_BACKUP" -eq 0 ]]; then
  rm -rf "$BACKUP_DIR"
fi

echo "Signal Catppuccin uninstalled."
