#!/usr/bin/env bash
# LK Studio — mise à jour du site depuis GitHub (les réservations dans storage/ ne sont pas touchées).
set -euo pipefail
APP_DIR="/opt/lk-studio"
[ "$(id -u)" -eq 0 ] || { echo "Lancez en root (sudo)."; exit 1; }
/usr/local/bin/lk-studio-backup || true          # sauvegarde avant mise à jour
# Le dépôt appartient à l'utilisateur du site, pas à root : sans ça, git refuse (« dubious ownership »).
git config --global --get-all safe.directory 2>/dev/null | grep -qx "$APP_DIR" || git config --global --add safe.directory "$APP_DIR"
git -C "$APP_DIR" pull --ff-only
cd "$APP_DIR" && npm ci --omit=dev --no-audit --no-fund
chown -R lkstudio:lkstudio "$APP_DIR"
systemctl restart lk-studio
sleep 2
curl -fsS http://127.0.0.1:3000/api/health >/dev/null && echo "✔ Site à jour et en ligne" || { echo "✖ Problème : journalctl -u lk-studio -n 50"; exit 1; }
