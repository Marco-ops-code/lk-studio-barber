#!/usr/bin/env bash
# LK Studio — installation complète sur un serveur Ubuntu 22.04 / 24.04 (VPS en Russie).
# Usage (en root) :  bash install.sh lkstudio.ru
#   - installe Node.js 22, nginx, certbot, pare-feu
#   - télécharge le site depuis GitHub dans /opt/lk-studio
#   - demande le mot de passe admin et Telegram, crée .env (lisible par root et le service uniquement)
#   - lance le site en service (redémarre tout seul), HTTPS gratuit, sauvegarde chaque nuit
set -euo pipefail

DOMAIN="${1:-}"
REPO="https://github.com/Marco-ops-code/lk-studio-barber.git"
APP_DIR="/opt/lk-studio"
APP_USER="lkstudio"
PORT=3000

say() { printf '\n\033[1;33m▶ %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m✖ %s\033[0m\n' "$*" >&2; exit 1; }
# Serveur neuf : Ubuntu installe souvent ses mises à jour au premier démarrage. On attend qu'il ait fini
# (verrous apt/dpkg libres) au lieu d'échouer avec « Could not get lock ».
wait_apt() {
  local n=0
  while fuser /var/lib/dpkg/lock-frontend /var/lib/dpkg/lock /var/lib/apt/lists/lock >/dev/null 2>&1; do
    [ $((n % 6)) -eq 0 ] && echo "Ubuntu termine ses mises à jour, patience…"
    n=$((n + 1)); [ "$n" -gt 180 ] && die "Les mises à jour d'Ubuntu durent plus de 30 min : redémarrez le serveur puis relancez."
    sleep 10
  done
}

[ "$(id -u)" -eq 0 ] || die "Lancez ce script en root (ou avec sudo)."
[ -n "$DOMAIN" ] || die "Indiquez le domaine : bash install.sh lkstudio.ru"
echo "$DOMAIN" | grep -Eq '^[a-z0-9.-]+\.[a-z]{2,}$' || die "Domaine invalide : $DOMAIN"

say "1/8 Paquets système"
export DEBIAN_FRONTEND=noninteractive
wait_apt
apt-get update -y
apt-get install -y curl git nginx certbot python3-certbot-nginx ufw ca-certificates

say "2/8 Node.js 22"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  wait_apt
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  wait_apt
  apt-get install -y nodejs
fi
node -v

say "3/8 Utilisateur dédié et code du site"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin "$APP_USER"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull --ff-only
else
  git clone --depth 1 "$REPO" "$APP_DIR"
fi
cd "$APP_DIR"
npm ci --omit=dev --no-audit --no-fund
mkdir -p "$APP_DIR/storage" /var/backups/lk-studio

say "4/8 Configuration (.env)"
if [ ! -f "$APP_DIR/.env" ]; then
  echo "Mot de passe admin : tapez-en un (12 caractères min.), ou appuyez sur Entrée pour en générer un solide."
  while :; do
    read -r -s -p "Nouveau mot de passe admin : " ADMIN_PW; echo
    if [ -z "$ADMIN_PW" ]; then
      ADMIN_PW="$(tr -dc 'A-HJ-NP-Za-km-z2-9' < /dev/urandom | head -c 16 || true)"
      printf '\n\033[1;32mMot de passe admin généré : %s\033[0m\n' "$ADMIN_PW"
      echo "→ Notez-le MAINTENANT (gestionnaire de mots de passe). Il ne sera plus affiché."
      read -r -p "Appuyez sur Entrée une fois noté… " _
      break
    fi
    [ "${#ADMIN_PW}" -ge 12 ] && break
    echo "Trop court (12 caractères minimum)."
  done
  read -r -p "Jeton du bot Telegram (Entrée pour passer) : " TG_TOKEN
  read -r -p "TELEGRAM_CHAT_ID (Entrée pour passer) : " TG_CHAT
  echo "E-mails aux clients et au salon via Yandex Mail (voir deploy/DEPLOIEMENT.md) :"
  read -r -p "Adresse Yandex d'envoi, ex. lkstudio@yandex.ru (Entrée pour passer) : " SMTP_USER
  SMTP_PASS=""
  if [ -n "$SMTP_USER" ]; then
    read -r -s -p "Mot de passe d'application Yandex (pas celui du compte) : " SMTP_PASS; echo
  fi
  umask 077
  cat > "$APP_DIR/.env" <<ENV
PORT=$PORT
NODE_ENV=production
APP_URL=https://$DOMAIN
PUBLIC_URL=https://$DOMAIN
SALON_TZ=Europe/Moscow
ADMIN_PASSWORD=$ADMIN_PW
TELEGRAM_BOT_TOKEN=$TG_TOKEN
TELEGRAM_CHAT_ID=$TG_CHAT
ENV
  if [ -n "$SMTP_USER" ]; then
    cat >> "$APP_DIR/.env" <<ENV
SMTP_HOST=smtp.yandex.ru
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=$SMTP_USER
SMTP_PASS=$SMTP_PASS
SMTP_FROM=LK Studio <$SMTP_USER>
ADMIN_EMAIL=$SMTP_USER
ENV
  fi
  unset ADMIN_PW SMTP_PASS
else
  echo ".env déjà présent : conservé."
fi
chown -R "$APP_USER:$APP_USER" "$APP_DIR"
chmod 600 "$APP_DIR/.env"

say "5/8 Service (démarrage automatique)"
cat > /etc/systemd/system/lk-studio.service <<UNIT
[Unit]
Description=LK Studio BarberShop
After=network-online.target
Wants=network-online.target

[Service]
User=$APP_USER
WorkingDirectory=$APP_DIR
ExecStart=/usr/bin/env node server.js
Restart=always
RestartSec=3
Environment=NODE_ENV=production
# Durcissement : le service ne peut écrire que dans storage/
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$APP_DIR/storage

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now lk-studio
sleep 2
curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null && echo "Site démarré ✔" || die "Le site ne répond pas : journalctl -u lk-studio -n 50"

say "6/8 nginx (proxy)"
cat > /etc/nginx/sites-available/lk-studio <<NGINX
server {
    listen 80;
    server_name $DOMAIN www.$DOMAIN;
    client_max_body_size 5m;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
NGINX
ln -sf /etc/nginx/sites-available/lk-studio /etc/nginx/sites-enabled/lk-studio
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

say "7/8 Pare-feu + HTTPS"
ufw allow OpenSSH >/dev/null
ufw allow 'Nginx Full' >/dev/null
ufw --force enable >/dev/null
if certbot --nginx -d "$DOMAIN" -d "www.$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect; then
  echo "HTTPS actif ✔"
else
  echo "⚠ HTTPS pas encore possible (le domaine pointe-t-il vers ce serveur ?). Relancez plus tard :"
  echo "   certbot --nginx -d $DOMAIN -d www.$DOMAIN --redirect"
fi

say "8/8 Sauvegarde automatique chaque nuit (14 jours gardés)"
install -m 755 "$APP_DIR/deploy/backup.sh" /usr/local/bin/lk-studio-backup
echo "30 3 * * * root /usr/local/bin/lk-studio-backup" > /etc/cron.d/lk-studio-backup
/usr/local/bin/lk-studio-backup

printf '\n\033[1;32m✔ Terminé : https://%s\033[0m\n' "$DOMAIN"
echo "Mettre à jour plus tard :  bash $APP_DIR/deploy/update.sh"
