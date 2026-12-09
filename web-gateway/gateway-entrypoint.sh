#!/bin/sh
set -eu
# Railway mounts a fresh volume after the image is built. Initialize only
# the fixed mount directory, never recursively change existing session files.
if [ "$(id -u)" = "0" ]; then
    if [ -L /data ] || [ -L /data/auth ] || [ ! -d /data/auth ]; then
        echo "Invalid gateway authentication mount" >&2
        exit 1
    fi
    chown --no-dereference node:node /data/auth
    chmod 0700 /data/auth
    exec gosu node "$@"
fi
exec "$@"
