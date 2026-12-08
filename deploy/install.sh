#!/usr/bin/env bash
# Installation de HitVersus sur un VPS Ubuntu neuf (OVH).
# À lancer une seule fois, en root :
#   curl -fsSL https://raw.githubusercontent.com/MaxouLabs/hitclash/main/deploy/install.sh | sudo bash
# Ce que ça installe : Node.js 22, le jeu dans /opt/hitversus, un service qui redémarre tout seul,
# Caddy (HTTPS automatique pour hitversus.com et www.hitversus.com) et un pare-feu (SSH, HTTP, HTTPS).
set -euo pipefail

DOMAIN="hitversus.com"
REPO="https://github.com/MaxouLabs/hitclash.git"
DIR="/opt/hitversus"
APP_USER="hitversus"

if [ "$(id -u)" -ne 0 ]; then echo "Lance ce script avec sudo."; exit 1; fi
export DEBIAN_FRONTEND=noninteractive

echo "==> Mise à jour du système"
apt-get update -y
apt-get upgrade -y
apt-get install -y curl git ufw ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https unattended-upgrades

echo "==> Node.js 22"
if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1)" != "v22" ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "==> Caddy (HTTPS automatique)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

echo "==> Utilisateur dédié et code du jeu"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin "$APP_USER"
git config --system --add safe.directory "$DIR" 2>/dev/null || true
if [ -d "$DIR/.git" ]; then
  chown -R "$APP_USER:$APP_USER" "$DIR"
  sudo -H -u "$APP_USER" git -C "$DIR" pull --ff-only
else
  git clone "$REPO" "$DIR"
fi
chown -R "$APP_USER:$APP_USER" "$DIR"
sudo -H -u "$APP_USER" bash -c "cd $DIR && npm ci --omit=dev"

echo "==> Service HitVersus (redémarrage automatique)"
cat > /etc/systemd/system/hitversus.service <<EOF
[Unit]
Description=HitVersus
After=network.target

[Service]
User=$APP_USER
WorkingDirectory=$DIR
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=HOST=127.0.0.1
ExecStart=/usr/bin/node server/index.js
Restart=always
RestartSec=2
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now hitversus
systemctl restart hitversus

echo "==> Caddy : $DOMAIN"
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3000
}

www.$DOMAIN {
	redir https://$DOMAIN{uri} permanent
}
EOF
systemctl enable caddy
systemctl reload caddy || systemctl restart caddy

echo "==> Commande de mise à jour : hitversus-update"
cat > /usr/local/bin/hitversus-update <<EOF
#!/usr/bin/env bash
# Récupère la dernière version sur GitHub et redémarre le jeu.
# Les parties en cours sont coupées : à lancer quand personne ne joue.
set -euo pipefail
cd $DIR
sudo -H -u $APP_USER git pull --ff-only
sudo -H -u $APP_USER npm ci --omit=dev
systemctl restart hitversus
sleep 2
systemctl is-active --quiet hitversus && echo "HitVersus est à jour et tourne." || { echo "Problème : voir journalctl -u hitversus -n 50"; exit 1; }
EOF
chmod +x /usr/local/bin/hitversus-update

echo "==> Mise à jour automatique depuis GitHub (seulement quand personne ne joue)"
cat > /usr/local/bin/hitversus-auto-update <<EOF
#!/usr/bin/env bash
# Toutes les 2 minutes : si une nouvelle version est sur GitHub et qu'aucune partie n'est en cours, on l'installe.
set -uo pipefail
cd $DIR
sudo -H -u $APP_USER git fetch -q origin main || exit 0
[ "\$(sudo -H -u $APP_USER git rev-parse HEAD)" = "\$(sudo -H -u $APP_USER git rev-parse origin/main)" ] && exit 0
N=\$(curl -fsS --max-time 5 http://127.0.0.1:3000/interne/parties-en-cours || echo 0)
if [ "\$N" != "0" ]; then echo "Nouvelle version en attente : \$N partie(s) en cours"; exit 0; fi
/usr/local/bin/hitversus-update
EOF
chmod +x /usr/local/bin/hitversus-auto-update
cat > /etc/systemd/system/hitversus-auto-update.service <<EOF
[Unit]
Description=Mise à jour automatique de HitVersus

[Service]
Type=oneshot
ExecStart=/usr/local/bin/hitversus-auto-update
EOF
cat > /etc/systemd/system/hitversus-auto-update.timer <<EOF
[Unit]
Description=Vérifie les mises à jour de HitVersus toutes les 2 minutes

[Timer]
OnActiveSec=20s
OnBootSec=1min
OnUnitActiveSec=2min

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable hitversus-auto-update.timer
systemctl restart hitversus-auto-update.timer

echo "==> Pare-feu"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo "==> Mises à jour de sécurité automatiques"
dpkg-reconfigure -f noninteractive unattended-upgrades || true

sleep 2
if curl -fsS http://127.0.0.1:3000/sante >/dev/null; then
  echo ""
  echo "Installation terminée : le jeu tourne."
  echo "Dès que hitversus.com pointe vers ce serveur, Caddy obtient le certificat HTTPS tout seul."
  echo "Mises à jour : automatiques depuis GitHub, dès qu'aucune partie n'est en cours."
  echo ""
  echo "--- Vérification de la mise à jour automatique ---"
  systemctl list-timers hitversus-auto-update.timer --no-pager | head -3
  sleep 25
  journalctl -u hitversus-auto-update.service -n 6 --no-pager -o cat || true
else
  echo "Le jeu ne répond pas encore. Voir : journalctl -u hitversus -n 50"
fi
