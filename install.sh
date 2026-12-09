#!/usr/bin/env bash
# Install Antenna for Signal mod, injector, and systemd auto-repatch units to /usr/local.

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
INSTALL_DIR="/usr/local/share/antenna-for-signal"
BACKUP_DIR="/var/lib/antenna-for-signal"
SYSTEMD_DIR="/etc/systemd/system"
SIGNAL_ASAR="/var/lib/flatpak/app/org.signal.Signal/current/active/files/Signal/resources/app.asar"

DRY_RUN=0
USE_COLOR=1
[[ -n "${NO_COLOR:-}" || ! -t 1 ]] && USE_COLOR=0
IS_TTY=0
[[ -t 1 ]] && IS_TTY=1

# ---------------------------------------------------------------------------
# Catppuccin Mocha Truecolor Palette & Terminal Helpers
# ---------------------------------------------------------------------------
C_RESET="" C_BOLD="" C_DIM=""
C_TEAL="" C_MAUVE="" C_LAVENDER="" C_SAPPHIRE="" C_PINK="" C_PEACH=""
C_GREEN="" C_RED="" C_TEXT="" C_SUBTEXT0="" C_OVERLAY0=""

init_colors() {
  if [[ "$USE_COLOR" -eq 1 ]]; then
    C_RESET=$'\033[0m'
    C_BOLD=$'\033[1m'
    C_DIM=$'\033[2m'
    C_TEAL=$'\033[38;2;148;226;213m'
    C_MAUVE=$'\033[38;2;203;166;247m'
    C_LAVENDER=$'\033[38;2;180;190;254m'
    C_SAPPHIRE=$'\033[38;2;116;199;236m'
    C_PINK=$'\033[38;2;245;194;231m'
    C_PEACH=$'\033[38;2;250;179;135m'
    C_GREEN=$'\033[38;2;166;227;161m'
    C_RED=$'\033[38;2;243;139;168m'
    C_TEXT=$'\033[38;2;205;214;244m'
    C_SUBTEXT0=$'\033[38;2;166;173;200m'
    C_OVERLAY0=$'\033[38;2;108;112;134m'
  else
    C_RESET="" C_BOLD="" C_DIM=""
    C_TEAL="" C_MAUVE="" C_LAVENDER="" C_SAPPHIRE="" C_PINK="" C_PEACH=""
    C_GREEN="" C_RED="" C_TEXT="" C_SUBTEXT0="" C_OVERLAY0=""
  fi
}

CURRENT_TMP_LOG=""
cleanup() {
  if [[ -n "$CURRENT_TMP_LOG" && -f "$CURRENT_TMP_LOG" ]]; then
    rm -f "$CURRENT_TMP_LOG"
  fi
  if [[ "$IS_TTY" -eq 1 ]]; then
    printf '\033[?25h' || true
  fi
}
trap cleanup EXIT INT TERM

box_rule() {
  local left="$1" right="$2"
  local dashes="────────────────────────────────────────────────────────────────────"
  printf '  %s%s%s%s%s\n' "$C_LAVENDER" "$left" "$dashes" "$right" "$C_RESET"
}

box_row() {
  local content="$1"
  local inner_w=68
  local plain
  plain="$(printf '%s' "$content" | sed -E $'s/\x1b\\[[0-9;]*m//g')"
  local plain_len="${#plain}"
  local pad=$((inner_w - 1 - plain_len))
  (( pad < 0 )) && pad=0
  printf '  %s│%s %s%*s%s│%s\n' \
    "$C_LAVENDER" "$C_RESET" "$content" "$pad" "" "$C_LAVENDER" "$C_RESET"
}

print_banner() {
  echo ""
  box_rule "╭" "╮"
  box_row "${C_TEAL}    (( * ))  ${C_RESET}  ${C_BOLD}${C_TEAL}Antenna for Signal${C_RESET}"
  box_row "${C_MAUVE}   /\\__${C_TEAL}|${C_MAUVE}__/\\ ${C_RESET}  ${C_TEXT}Desktop Mod · Catppuccin Latte / Mocha${C_RESET}"
  box_row "${C_MAUVE}  (=  ${C_PINK}^.^${C_MAUVE}  =)${C_RESET}  ${C_SUBTEXT0}by ${C_SAPPHIRE}venykrid${C_SUBTEXT0} · github.com/venykrid/antenna-for-signal${C_RESET}"
  box_row "${C_MAUVE}   (\")___(\") ${C_RESET}  ${C_TEAL}● ${C_SAPPHIRE}● ${C_LAVENDER}● ${C_MAUVE}● ${C_PINK}● ${C_PEACH}● ${C_GREEN}●${C_RESET}"
  box_rule "╰" "╯"
  if [[ "$DRY_RUN" -eq 1 ]]; then
    printf '\n  %s%s[DRY RUN]%s %sPreview mode — no system files will be modified.%s\n' \
      "$C_BOLD" "$C_PEACH" "$C_RESET" "$C_SUBTEXT0" "$C_RESET"
  fi
  echo ""
}

usage() {
  cat <<EOF
${C_BOLD}${C_TEAL}Antenna for Signal Installer${C_RESET}

${C_BOLD}${C_LAVENDER}Usage:${C_RESET}
  sudo ./install.sh [OPTIONS]

${C_BOLD}${C_LAVENDER}Options:${C_RESET}
  --dry-run     Preview installer steps without requiring root or editing files
  --no-color    Disable ANSI colors
  -h, --help    Show this help message

${C_BOLD}${C_LAVENDER}Paths:${C_RESET}
  Install dir   $INSTALL_DIR
  Backup dir    $BACKUP_DIR
  Systemd dir   $SYSTEMD_DIR
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    --no-color)
      USE_COLOR=0
      shift
      ;;
    -h|--help)
      init_colors
      usage
      exit 0
      ;;
    *)
      init_colors
      printf '  %s✗ Unknown option:%s %s\n' "$C_RED" "$C_RESET" "$1" >&2
      echo "" >&2
      usage >&2
      exit 2
      ;;
  esac
done

init_colors

if [[ "$DRY_RUN" -eq 0 && "${EUID}" -ne 0 ]]; then
  print_banner
  printf '  %s✗ Please run as root%s %s(e.g. %ssudo ./install.sh%s or preview with %s./install.sh --dry-run%s)%s\n\n' \
    "$C_RED$C_BOLD" "$C_RESET" "$C_SUBTEXT0" "$C_TEAL" "$C_SUBTEXT0" "$C_SAPPHIRE" "$C_SUBTEXT0" "$C_RESET" >&2
  exit 1
fi

# ---------------------------------------------------------------------------
# Step Runner with Catppuccin Spinner
# ---------------------------------------------------------------------------
STEP4_DETAIL=""

run_step() {
  local idx="$1"
  local label="$2"
  local fn="$3"

  local start_ms end_ms elapsed rc=0
  start_ms="$(date +%s%3N 2>/dev/null || echo 0)"
  CURRENT_TMP_LOG="$(mktemp)"

  if [[ "$IS_TTY" -eq 1 ]]; then
    printf '\033[?25l'
    "$fn" >"$CURRENT_TMP_LOG" 2>&1 &
    local pid=$!
    local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
    local f=0
    while kill -0 "$pid" 2>/dev/null; do
      printf '\r  %s%s%s %s[%s]%s %s%s%s   ' \
        "$C_TEAL" "${frames[$((f % 10))]}" "$C_RESET" \
        "$C_OVERLAY0" "$idx" "$C_RESET" \
        "$C_TEXT" "$label" "$C_RESET"
      f=$((f + 1))
      sleep 0.08
    done
    wait "$pid" || rc=$?
    printf '\033[?25h'
  else
    "$fn" >"$CURRENT_TMP_LOG" 2>&1 || rc=$?
  fi

  end_ms="$(date +%s%3N 2>/dev/null || echo 0)"
  if [[ "$start_ms" -gt 0 && "$end_ms" -ge "$start_ms" ]]; then
    local diff=$((end_ms - start_ms))
    elapsed="$(printf '%d.%ds' $((diff / 1000)) $(((diff % 1000) / 100)))"
  else
    elapsed=""
  fi

  if [[ "$rc" -eq 0 ]]; then
    if [[ "$IS_TTY" -eq 1 ]]; then
      printf '\r\033[K'
    fi
    if [[ -n "$elapsed" ]]; then
      printf '  %s✓%s %s[%s]%s %s%-46s%s %s%s%s\n' \
        "$C_GREEN$C_BOLD" "$C_RESET" "$C_OVERLAY0" "$idx" "$C_RESET" \
        "$C_TEXT" "$label" "$C_RESET" "$C_OVERLAY0" "$elapsed" "$C_RESET"
    else
      printf '  %s✓%s %s[%s]%s %s%s%s\n' \
        "$C_GREEN$C_BOLD" "$C_RESET" "$C_OVERLAY0" "$idx" "$C_RESET" "$C_TEXT" "$label" "$C_RESET"
    fi
    if [[ "$fn" == "step_apply_theme" ]]; then
      STEP4_DETAIL="$(tail -n 2 "$CURRENT_TMP_LOG" | tr '\n' ' ' | sed 's/  */ /g; s/^ //; s/ $//')"
    fi
    rm -f "$CURRENT_TMP_LOG"
    CURRENT_TMP_LOG=""
    return 0
  else
    if [[ "$IS_TTY" -eq 1 ]]; then
      printf '\r\033[K'
    fi
    printf '  %s✗%s %s[%s]%s %s%s%s\n' \
      "$C_RED$C_BOLD" "$C_RESET" "$C_OVERLAY0" "$idx" "$C_RESET" "$C_RED" "$label" "$C_RESET" >&2
    if [[ -s "$CURRENT_TMP_LOG" ]]; then
      echo "" >&2
      sed 's/^/    /' "$CURRENT_TMP_LOG" >&2
      echo "" >&2
    fi
    rm -f "$CURRENT_TMP_LOG"
    CURRENT_TMP_LOG=""
    exit "$rc"
  fi
}

# ---------------------------------------------------------------------------
# Installer Steps
# ---------------------------------------------------------------------------
step_preflight() {
  local required_files=(
    "$SCRIPT_DIR/custom.css"
    "$SCRIPT_DIR/catppuccin-presets.js"
    "$SCRIPT_DIR/asar_inject.py"
    "$SCRIPT_DIR/apply-theme.sh"
    "$SCRIPT_DIR/systemd/antenna-for-signal.path"
    "$SCRIPT_DIR/systemd/antenna-for-signal.service"
  )
  for f in "${required_files[@]}"; do
    if [[ ! -f "$f" ]]; then
      echo "Missing required file: $f"
      return 1
    fi
  done
  command -v python3 >/dev/null || { echo "python3 not found in PATH"; return 1; }
  command -v systemctl >/dev/null || { echo "systemctl not found in PATH"; return 1; }
  if [[ "$DRY_RUN" -eq 1 ]]; then
    sleep 0.15
  fi
}

step_install_files() {
  if [[ "$DRY_RUN" -eq 1 ]]; then
    sleep 0.2
    return 0
  fi
  install -d -m 0755 "$INSTALL_DIR" "$BACKUP_DIR"
  if [[ ! -f "$BACKUP_DIR/app.asar.bak" && -f "/var/lib/signal-catppuccin/app.asar.bak" ]]; then
    cp -p "/var/lib/signal-catppuccin/app.asar.bak" "$BACKUP_DIR/app.asar.bak"
  fi
  rm -rf "/usr/local/share/signal-catppuccin"
  install -m 0644 "$SCRIPT_DIR/custom.css" "$INSTALL_DIR/custom.css"
  install -m 0644 "$SCRIPT_DIR/catppuccin-presets.js" "$INSTALL_DIR/catppuccin-presets.js"
  install -m 0755 "$SCRIPT_DIR/asar_inject.py" "$INSTALL_DIR/asar_inject.py"
  install -m 0755 "$SCRIPT_DIR/apply-theme.sh" "$INSTALL_DIR/apply-theme.sh"
}

step_enable_systemd() {
  if [[ "$DRY_RUN" -eq 1 ]]; then
    sleep 0.2
    return 0
  fi
  systemctl disable --now signal-catppuccin.path 2>/dev/null || true
  systemctl stop signal-catppuccin.service 2>/dev/null || true
  rm -f "$SYSTEMD_DIR/signal-catppuccin.path" "$SYSTEMD_DIR/signal-catppuccin.service"
  install -m 0644 "$SCRIPT_DIR/systemd/antenna-for-signal.path" "$SYSTEMD_DIR/antenna-for-signal.path"
  install -m 0644 "$SCRIPT_DIR/systemd/antenna-for-signal.service" "$SYSTEMD_DIR/antenna-for-signal.service"
  systemctl daemon-reload
  systemctl enable --now antenna-for-signal.path
}

step_apply_theme() {
  if [[ "$DRY_RUN" -eq 1 ]]; then
    sleep 0.25
    echo "Preview complete (target: $SIGNAL_ASAR)"
    return 0
  fi
  "$INSTALL_DIR/apply-theme.sh"
}

# ---------------------------------------------------------------------------
# Run
# ---------------------------------------------------------------------------
print_banner

run_step "1/4" "Checking prerequisites & source files" step_preflight
run_step "2/4" "Installing mod assets & ASAR injector" step_install_files
run_step "3/4" "Enabling systemd Flatpak update watcher" step_enable_systemd
run_step "4/4" "Patching & verifying Signal Desktop" step_apply_theme

if [[ -n "$STEP4_DETAIL" ]]; then
  printf '      %s↳ %s%s\n' "$C_SUBTEXT0" "$STEP4_DETAIL" "$C_RESET"
fi

echo ""
box_rule "╭" "╮"
box_row "${C_GREEN}${C_BOLD}Installation complete!${C_RESET} ${C_PINK}♥${C_RESET} ${C_SUBTEXT0}(Latte / Mocha)${C_RESET}"
box_row ""
box_row "${C_OVERLAY0}Assets:  ${C_TEXT}/usr/local/share/antenna-for-signal${C_RESET}"
box_row "${C_OVERLAY0}Backup:  ${C_TEXT}/var/lib/antenna-for-signal${C_RESET}"
box_row "${C_OVERLAY0}Watcher: ${C_TEAL}antenna-for-signal.path (auto-repatch)${C_RESET}"
box_row ""
box_row "${C_LAVENDER}Next:    ${C_TEXT}Restart Signal Desktop to apply changes.${C_RESET}"
box_row "${C_OVERLAY0}Palette: ${C_SUBTEXT0}Settings -> Appearance -> Chat Color${C_RESET}"
box_rule "╰" "╯"
echo ""
