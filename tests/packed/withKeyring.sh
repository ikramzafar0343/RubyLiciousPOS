#!/usr/bin/env bash
# The packed app keeps the device login encrypted and has no switch to turn that off. On Linux it needs a key store
# for this, so the tests get their own empty one, which is thrown away afterwards.
set -euo pipefail
XDG_DATA_HOME="$(mktemp -d)"
export XDG_DATA_HOME
trap 'rm -rf "$XDG_DATA_HOME"' EXIT
dbus-run-session -- bash -c \
  'printf test | gnome-keyring-daemon --unlock --components=secrets >/dev/null && "$@"' withKeyring "$@"
