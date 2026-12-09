#!/bin/sh
set -eu
umask 077
# Preserve existing shared auth files at their exact mount path.
# Never recursively chown or move the live session.
[ "$(id -u)" = "0" ] || { echo "Combined supervisor requires startup privileges" >&2; exit 1; }
[ ! -L /data ] && [ ! -L /data/auth ] && [ -d /data/auth ] || {
  echo "Invalid combined gateway authentication directory" >&2; exit 1;
}
awk '$5 == "/data/auth" {found=1} END {exit !found}' /proc/self/mountinfo || {
  echo "Existing gateway auth volume missing" >&2; exit 1;
}
init_byon() {
  vault=/data/auth/.byon-vault
  [ ! -L "$vault" ] || return 1
  if [ ! -e "$vault" ]; then
    mkdir -m 0700 "$vault" || return 1
    chown byon:byon "$vault" || return 1
  fi
  [ -d "$vault" ] && [ "$(stat -c %u "$vault")" = "$(id -u byon)" ] || return 1
  chmod 0700 "$vault" || return 1
  # Reject any shared records that could be read by the other UID or are
  # symlinks. Do not print filenames or change their permissions.
  # Allow only an empty, private, root-owned filesystem recovery directory.
  recovery=/data/auth/lost+found
  if [ -e "$recovery" ] || [ -L "$recovery" ]; then
    [ ! -L "$recovery" ] && [ -d "$recovery" ] || return 1
    [ "$(stat -c '%u:%g:%a' "$recovery")" = "0:0:700" ] || return 1
    recovered=$(find "$recovery" -mindepth 1 -print -quit) || return 1
    [ -z "$recovered" ] || return 1
  fi
  unsafe=$(find /data/auth -mindepth 1 \( -path "$vault" -o -path "$recovery" \) -prune -o \( -type l -o -perm /077 -o ! -user node \) -print -quit) || return 1
  [ -z "$unsafe" ] || return 1
  # BYON can traverse the parent but cannot list or read the shared files.
  chown --no-dereference node:byon /data/auth || return 1
  chmod 0710 /data/auth || return 1
}
case "${COMBINED_BYON_ENABLED:-false}" in
  true)
    if ! init_byon; then
      echo "BYON storage isolation preflight failed; starting shared gateway only" >&2
      export COMBINED_BYON_ENABLED=false
    fi ;;
  false) ;;
  *) echo "Invalid COMBINED_BYON_ENABLED" >&2; exit 1 ;;
esac
if [ "${COMBINED_BYON_ENABLED:-false}" != "true" ]; then
  chown --no-dereference node:node /data/auth
  chmod 0700 /data/auth
fi
exec /usr/bin/tini -- node /app/combined/supervisor.mjs
