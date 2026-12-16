#!/usr/bin/env bash
# Installs the hourly Orca plugin update as a systemd user timer.
#   install.sh               install and enable the timer
#   install.sh --no-enable   install the files only
#   install.sh --uninstall   stop, disable and remove it
# Logs: journalctl --user -u orca-plugin-update   Run once now: systemctl --user start orca-plugin-update
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
bin_dir="$HOME/.local/share/orca-plugin-update"
unit_dir="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"

case "${1:-}" in
  --uninstall)
    systemctl --user disable --now orca-plugin-update.timer 2>/dev/null || true
    rm -f "$unit_dir/orca-plugin-update.service" "$unit_dir/orca-plugin-update.timer"
    rm -rf "$bin_dir"
    systemctl --user daemon-reload
    echo "removed the Orca plugin update timer"
    exit 0 ;;
  ""|--no-enable) ;;
  *) echo "usage: $0 [--no-enable|--uninstall]" >&2; exit 2 ;;
esac

install -d "$bin_dir" "$unit_dir"
install -m 0755 "$here/orca-plugin-update.sh" "$bin_dir/orca-plugin-update.sh"
install -m 0644 "$here/orca-plugin-update.service" "$here/orca-plugin-update.timer" "$unit_dir/"
systemctl --user daemon-reload
if [[ "${1:-}" == "--no-enable" ]]; then
  echo "installed; enable with: systemctl --user enable --now orca-plugin-update.timer"
else
  systemctl --user enable --now orca-plugin-update.timer
  systemctl --user list-timers orca-plugin-update.timer --no-pager
fi
echo "dry run: $bin_dir/orca-plugin-update.sh --dry-run"
