#!/usr/bin/env bash
# Idempotent Antenna for Signal mod injector for Signal Desktop (Flatpak).
# Safely backs up unpatched app.asar, injects custom.css + @import into
# stylesheets/manifest.css, and atomically replaces app.asar to avoid
# corrupting OSTree hardlinks.

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"

SIGNAL_ASAR="${SIGNAL_ASAR:-/var/lib/flatpak/app/org.signal.Signal/current/active/files/Signal/resources/app.asar}"
CUSTOM_CSS="${CUSTOM_CSS:-$SCRIPT_DIR/custom.css}"
PRESETS_JS="${PRESETS_JS:-$SCRIPT_DIR/catppuccin-presets.js}"
ASAR_TOOL="${ASAR_TOOL:-$SCRIPT_DIR/asar_inject.py}"
BACKUP_DIR="${BACKUP_DIR:-/var/lib/antenna-for-signal}"
FORCE=0
RESTORE=0

usage() {
  cat <<EOF
Usage: $(basename "$0") [OPTIONS]

Options:
  --target <path>      Override target app.asar path
  --css <path>         Override custom.css path
  --presets-js <path>  Override catppuccin-presets.js path
  --backup-dir <path>  Override backup directory (default: /var/lib/antenna-for-signal)
  --force              Re-inject even if app.asar is already up to date
  --restore            Atomically restore app.asar from backup
  -h, --help           Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target)
      SIGNAL_ASAR="$2"
      shift 2
      ;;
    --css)
      CUSTOM_CSS="$2"
      shift 2
      ;;
    --presets-js)
      PRESETS_JS="$2"
      shift 2
      ;;
    --backup-dir)
      BACKUP_DIR="$2"
      shift 2
      ;;
    --force)
      FORCE=1
      shift
      ;;
    --restore)
      RESTORE=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

BACKUP_FILE="$BACKUP_DIR/app.asar.bak"

if [[ "$RESTORE" -eq 1 ]]; then
  if [[ ! -f "$BACKUP_FILE" ]]; then
    echo "Backup file not found: $BACKUP_FILE" >&2
    exit 1
  fi
  if [[ ! -d "$(dirname "$SIGNAL_ASAR")" ]]; then
    echo "Target directory does not exist: $(dirname "$SIGNAL_ASAR")" >&2
    exit 1
  fi
  tmp_restore="$(mktemp "$(dirname "$SIGNAL_ASAR")/.app.asar.restore.XXXXXX")"
  cp --preserve=mode "$BACKUP_FILE" "$tmp_restore"
  chmod 0644 "$tmp_restore"
  mv -f "$tmp_restore" "$SIGNAL_ASAR"
  echo "Restored unpatched app.asar from $BACKUP_FILE -> $SIGNAL_ASAR"
  exit 0
fi

if [[ ! -f "$SIGNAL_ASAR" ]]; then
  echo "Signal app.asar not found at $SIGNAL_ASAR; skipping."
  exit 0
fi

if [[ ! -f "$CUSTOM_CSS" ]]; then
  echo "Theme stylesheet not found: $CUSTOM_CSS" >&2
  exit 1
fi

if [[ ! -f "$ASAR_TOOL" ]]; then
  echo "ASAR injector not found: $ASAR_TOOL" >&2
  exit 1
fi

PRESETS_ARGS=()
if [[ -f "$PRESETS_JS" ]]; then
  PRESETS_ARGS=(--presets-js "$PRESETS_JS")
fi

if [[ "$FORCE" -eq 0 ]] && python3 "$ASAR_TOOL" --check "$SIGNAL_ASAR" --css "$CUSTOM_CSS" "${PRESETS_ARGS[@]}"; then
  echo "Antenna for Signal is already up to date ($SIGNAL_ASAR)."
  exit 0
fi

mkdir -p "$BACKUP_DIR"

# Save clean upstream backup whenever the current target has not been patched yet
# (e.g. first install or right after a Flatpak update replaces app.asar).
if ! python3 "$ASAR_TOOL" --is-patched "$SIGNAL_ASAR"; then
  tmp_bak="$(mktemp "$BACKUP_DIR/.app.asar.bak.XXXXXX")"
  cp --preserve=mode "$SIGNAL_ASAR" "$tmp_bak"
  chmod 0644 "$tmp_bak"
  mv -f "$tmp_bak" "$BACKUP_FILE"
  echo "Saved clean upstream backup to $BACKUP_FILE"
fi

echo "Injecting Antenna for Signal into $SIGNAL_ASAR..."
python3 "$ASAR_TOOL" --inject "$SIGNAL_ASAR" --css "$CUSTOM_CSS" "${PRESETS_ARGS[@]}"
python3 "$ASAR_TOOL" --verify "$SIGNAL_ASAR"
echo "Done. Restart Signal Desktop if it is currently running."
