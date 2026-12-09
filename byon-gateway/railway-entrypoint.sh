#!/bin/sh
set -eu
# Railway mount appears after image build. Only change the fixed mount itself.
if [ "$BYON_CLOUD_MODE" != "true" ] || { [ "$BYON_AUTH_MODE" != "kms" ] && [ "$BYON_AUTH_MODE" != "railway" ]; }; then
  echo "Railway customer gateway requires encrypted mode" >&2
  exit 1
fi
if [ "$(id -u)" = "0" ]; then
  if [ -L /data ] || [ -L /data/vault ] || [ ! -d /data/vault ]; then
    echo "Invalid vault mount" >&2
    exit 1
  fi
  chown --no-dereference node:node /data/vault
  chmod 0700 /data/vault
  exec gosu node "$@"
fi
exec "$@"
