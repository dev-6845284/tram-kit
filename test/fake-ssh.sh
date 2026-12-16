#!/bin/sh
# Stand-in for `ssh` in worker tests: checks the options the worker must pass, drops them and the
# host, and runs the remote `sh -s` locally with the worker's script on stdin, so the quoting the
# worker builds is exercised for real. Any other remote command fails: a real login shell (fish,
# csh) would parse it with its own rules.
for last in "$@"; do :; done
case "$*" in *" -- "*) ;; *) echo "fake ssh: no -- before the host" >&2; exit 255 ;; esac
case "$*" in *"StrictHostKeyChecking=yes"*) ;; *) echo "fake ssh: no StrictHostKeyChecking=yes" >&2; exit 255 ;; esac
[ "$last" = "sh -s" ] || { echo "fake ssh: the remote command is not 'sh -s': $last" >&2; exit 255; }
exec sh -s
