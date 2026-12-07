#!/usr/bin/env bash
# LK Studio — sauvegarde des réservations, réglages et photos (storage/), 14 jours gardés.
set -euo pipefail
SRC="/opt/lk-studio/storage"
DEST="/var/backups/lk-studio"
mkdir -p "$DEST"
chmod 700 "$DEST"
tar -czf "$DEST/storage-$(date +%F_%H%M).tar.gz" -C "$(dirname "$SRC")" "$(basename "$SRC")"
find "$DEST" -name 'storage-*.tar.gz' -mtime +14 -delete
echo "Sauvegarde OK : $(ls -1t "$DEST" | head -1)"
