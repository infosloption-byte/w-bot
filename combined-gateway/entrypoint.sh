#!/bin/sh
set -eu
umask 077
# Preserve existing shared auth files at their exact mount path.
# Never recursively chown or move the live session.
[ "$(id -u)" = "0" ] || { echo "Combined supervisor requires startup privileges" >&2; exit 1; }
[ ! -L /data ] && [ ! -L /data/auth ] && [ -d /data/auth ] || exit 1
# Root-owned mount check before any modification. No ephemeral auth fallback.
awk '$5 == "/data/auth" {found=1} END {exit !found}' /proc/self/mountinfo || {
  echo "Existing gateway auth volume missing" >&2; exit 1;
}
if [ "${COMBINED_BYON_ENABLED:-false}" = "true" ]; then
  vault=/data/auth/.byon-vault
  # Do not follow a symlink or overwrite another owner's existing directory.
  [ ! -L "$vault" ] || exit 1
  if [ ! -e "$vault" ]; then
    mkdir -m 0700 "$vault"
    chown byon:byon "$vault"
  fi
  [ -d "$vault" ] && [ "$(stat -c %u "$vault")" = "$(id -u byon)" ] || exit 1
  chmod 0700 "$vault"
  # BYON can traverse the parent but cannot list or read the shared files.
  chown --no-dereference node:byon /data/auth
  chmod 0710 /data/auth
else
  chown --no-dereference node:node /data/auth
  chmod 0700 /data/auth
fi
exec /usr/bin/tini -- node /app/combined/supervisor.mjs
