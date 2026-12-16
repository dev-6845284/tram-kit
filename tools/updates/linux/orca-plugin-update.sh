#!/usr/bin/env bash
# Runs `orca plugin update --all --json` for the systemd user timer and logs to the journal.
# Quiet when Orca is not running (the CLI needs the running app). Exit 3 (an update needs approval)
# and real failures (for example git_auth_failed) raise a desktop notification. After every run it
# reads `plugin list --json`: an installed plugin with status error (an Orca update that broke its
# manifest, `requires Orca …`) or needsReconsent (stopped until approved again) is logged each time
# and notified once, until the set of problems changes (state: $XDG_STATE_HOME/orca-plugin-update).
# Usage: orca-plugin-update.sh [--dry-run]   (dry run: check Orca and list installed plugins, change nothing)
set -u

log() { printf '%s\n' "$*"; }

notify() { # urgency, summary, body
  command -v notify-send >/dev/null 2>&1 || return 0
  notify-send --app-name="Orca plugin update" --urgency="$1" "$2" "$3" 2>/dev/null || true
}

# The Orca CLI: $ORCA_CLI_COMMAND, else orca-ide, else Orca's registered shim. Never bare `orca`
# (on Linux that can be the GNOME screen reader).
resolve_cli() {
  local c
  for c in "${ORCA_CLI_COMMAND:-}" "$(command -v orca-ide 2>/dev/null)" "$HOME/.local/bin/orca-ide" \
    "${XDG_CONFIG_HOME:-$HOME/.config}/orca/linux-orca-cli-shim/orca"; do
    [[ -n "$c" && -x "$c" ]] && { printf '%s' "$c"; return 0; }
  done
  return 1
}

# Prints a one-line summary of an update result (JSON on stdin); falls back to the raw text.
summary() {
  local json; json="$(cat)"
  if command -v jq >/dev/null 2>&1 && jq -e . >/dev/null 2>&1 <<<"$json"; then
    jq -r '[ "updated: " + ((.result.updates // .error.data.updates // []) | map(.pluginKey // tostring) | join(", ") | if . == "" then "none" else . end),
             "approval: " + ((.result.approvals // .error.data.approvals // []) | map(.pluginKey // tostring) | join(", ") | if . == "" then "none" else . end),
             "failed: " + ((.result.failed // .error.data.failed // []) | map((.pluginKey // "?") + " " + (.code // .error.code // "")) | join(", ") | if . == "" then "none" else . end)
           ] | join("; ")' <<<"$json"
  else
    printf '%s\n' "$json"
  fi
}

# Installed plugins (not bundled) Orca will not run, as "key: reason" lines. Needs jq. Fails when
# the list cannot be read (Orca closed meanwhile), so that is never reported as "ok".
plugin_problems() {
  local list
  list="$("$1" plugin list --json 2>/dev/null)" || return 1
  jq -er '.result.plugins | map(select((.bundled | not) and (.status == "error" or .needsReconsent == true))
    | "\(.pluginKey): " + (if .status == "error"
        then "error: " + (.error | if type == "object" then (.message // tostring) else (. // "unknown") end)
        else "needs approval again (needsReconsent)" end)) | join("\n")' <<<"$list"
}

# Logs every problem on each run; notifies only when the set differs from the last notified one.
check_plugins() {
  local cli="$1" problems state_dir state_file
  command -v jq >/dev/null 2>&1 || { log "jq not found; plugin status not checked"; return 0; }
  problems="$(plugin_problems "$cli")" || { log "plugin list unreadable; plugin status not checked"; return 0; }
  state_dir="${XDG_STATE_HOME:-$HOME/.local/state}/orca-plugin-update"; state_file="$state_dir/problems"
  if [[ -z "$problems" ]]; then
    log "plugin status ok"; [[ -s "$state_file" ]] && : >"$state_file"; return 0
  fi
  while IFS= read -r line; do log "PLUGIN NOT RUNNING: $line"; done <<<"$problems"
  [[ -f "$state_file" && "$(cat "$state_file")" == "$problems" ]] && return 0
  mkdir -p "$state_dir" && printf '%s' "$problems" >"$state_file"
  notify normal "Orca plugin not running" "$problems
See: orca-ide plugin list; orca-ide plugin logs <plugin>."
}

main() {
  local dry=0 cli status out code
  [[ "${1:-}" == "--dry-run" ]] && dry=1
  if ! cli="$(resolve_cli)"; then log "no Orca CLI found (set ORCA_CLI_COMMAND or put orca-ide on PATH); skipped"; return 0; fi
  status="$("$cli" status --json 2>/dev/null)" || { log "Orca CLI unavailable ($cli); Orca is probably not running; skipped"; return 0; }
  if ! grep -q '"reachable": *true' <<<"$status"; then log "Orca is not running; skipped"; return 0; fi
  if (( dry )); then
    log "dry run: Orca is running; would run: $cli plugin update --all --json"
    "$cli" plugin list --json 2>/dev/null | jq -r '.result.plugins[] | select((.isDev | not) and (.bundled | not))
      | "installed: \(.pluginKey) \(.version) from \(.source.reference)"' 2>/dev/null || true
    check_plugins "$cli"
    return 0
  fi
  out="$("$cli" plugin update --all --json 2>&1)"; code=$?
  case "$code" in
    0) log "ok; $(summary <<<"$out")"
       grep -q '"updates": *\[ *\]' <<<"$out" || notify low "Orca plugins updated" "$(summary <<<"$out")" ;;
    3) log "APPROVAL NEEDED (exit 3); $(summary <<<"$out")"; log "$out"
       notify normal "Orca plugin update needs approval" \
         "An update asks for new access and was not installed. Run: orca-ide plugin update --all (it prints the --approve command)." ;;
    *) if grep -q 'runtime_unavailable' <<<"$out"; then log "Orca is not running; skipped"; return 0; fi
       log "FAILED (exit $code); $(summary <<<"$out")"; log "$out"
       notify normal "Orca plugin update failed" "$(summary <<<"$out")" ;;
  esac
  check_plugins "$cli"
  return "$code"
}

main "$@"
