#!/usr/bin/env bash
# Installe Hitclash sur le serveur, À CÔTÉ de TCGFoot, sans y toucher :
#  - utilisateur, dossier, service et port à part (hitclash, /srv/hitclash, port 3100)
#  - mémoire et processeur plafonnés : Hitclash ne peut pas ralentir TCGFoot
#  - Caddy : une seule ligne « import » ajoutée, et la config est vérifiée avant d'être appliquée
#  - mises à jour : le serveur regarde GitHub toutes les 2 minutes et installe la nouvelle version tout seul
# Sans danger si relancé.
set -euo pipefail
REPO="MaxouLabs/HitClash"
PORT=3100
exec </dev/null   # aucune commande ne doit attendre une saisie
step() { echo "==> $*"; }

step "1/5 Vérifications"

command -v node >/dev/null || { echo "Node.js manquant"; exit 1; }
command -v git >/dev/null || apt-get install -y git

step "2/5 Utilisateur et dossier séparés (/srv/hitclash)"
id hitclash >/dev/null 2>&1 || useradd --system --create-home --home-dir /srv/hitclash --shell /usr/sbin/nologin hitclash
mkdir -p /srv/hitclash/releases
chown -R hitclash:hitclash /srv/hitclash

step "3/5 Service hitclash (port $PORT, mémoire et processeur plafonnés)"
# ---------- Service ----------
cat > /etc/systemd/system/hitclash.service <<S
[Unit]
Description=Hitclash (tournoi de playlists)
After=network.target

[Service]
User=hitclash
WorkingDirectory=/srv/hitclash/current
Environment=NODE_ENV=production PORT=${PORT} HOST=127.0.0.1
ExecStart=/usr/bin/node server/index.js
Restart=always
RestartSec=2
TimeoutStopSec=5
# plafonds : TCGFoot reste prioritaire quoi qu'il arrive
MemoryMax=350M
CPUQuota=50%
Nice=10

[Install]
WantedBy=multi-user.target
S

# ---------- Mise à jour automatique depuis GitHub ----------
cat > /usr/local/bin/hitclash-update <<'U'
#!/usr/bin/env bash
set -euo pipefail
REPO="MaxouLabs/HitClash"
cd /srv/hitclash
SHA=$(timeout 60 git ls-remote "https://github.com/$REPO" refs/heads/main | cut -f1)
[ -n "$SHA" ] || exit 0
[ "$SHA" = "$(cat .rev 2>/dev/null || true)" ] && [ "${1:-}" != "--force" ] && exit 0
DIR=/srv/hitclash/releases/$SHA
rm -rf "$DIR.tmp" && mkdir -p "$DIR.tmp"
curl -fsSL --max-time 120 "https://codeload.github.com/$REPO/tar.gz/$SHA" | tar -xz -C "$DIR.tmp" --strip-components=1
chown -R hitclash:hitclash "$DIR.tmp"
( cd "$DIR.tmp" && runuser -u hitclash -- env HOME=/srv/hitclash nice -n 15 npm ci --omit=dev --no-audit --no-fund --silent </dev/null )
rm -rf "$DIR" && mv "$DIR.tmp" "$DIR"
PREV=$(readlink -f /srv/hitclash/current 2>/dev/null || true)
ln -sfn "$DIR" /srv/hitclash/current
systemctl restart hitclash
ok=0
for i in $(seq 1 20); do
  if curl -fs "http://127.0.0.1:3100/sante" >/dev/null; then ok=1; break; fi
  sleep 1
done
if [ "$ok" != 1 ]; then
  logger -t hitclash "nouvelle version $SHA en échec, retour à la précédente"
  [ -n "$PREV" ] && ln -sfn "$PREV" /srv/hitclash/current && systemctl restart hitclash
  exit 1
fi
echo "$SHA" > .rev
logger -t hitclash "version $SHA en ligne"
ls -1dt /srv/hitclash/releases/* | tail -n +4 | xargs -r rm -rf
U
chmod 755 /usr/local/bin/hitclash-update

cat > /etc/systemd/system/hitclash-update.service <<'S'
[Unit]
Description=Mise à jour de Hitclash depuis GitHub
[Service]
Type=oneshot
ExecStart=/usr/local/bin/hitclash-update
S
cat > /etc/systemd/system/hitclash-update.timer <<'S'
[Unit]
Description=Vérifie les nouvelles versions de Hitclash toutes les 2 minutes
[Timer]
OnBootSec=1min
OnUnitActiveSec=2min
[Install]
WantedBy=timers.target
S

step "4/5 Téléchargement et démarrage de Hitclash"
systemctl daemon-reload
systemctl enable hitclash >/dev/null 2>&1
/usr/local/bin/hitclash-update --force
systemctl is-active hitclash
systemctl enable --now hitclash-update.timer >/dev/null 2>&1

step "5/5 Adresse web (config Caddy vérifiée avant d'être appliquée)"
# ---------- Adresse web (HTTPS automatique) ----------
IP=$(hostname -I | tr ' ' '\n' | grep -E '^[0-9]+\.' | grep -vE '^(10|127|192\.168|172\.(1[6-9]|2[0-9]|3[01]))\.' | head -1)
[ -n "$IP" ] || IP=$(curl -4 -fs https://api.ipify.org)
DOMAIN="hitclash.${IP//./-}.sslip.io"
mkdir -p /etc/caddy/sites
NEW=$(mktemp)
cat > "$NEW" <<C
# Hitclash : adresse gratuite basée sur l'IP du serveur (sslip.io)
$DOMAIN {
	encode zstd gzip
	reverse_proxy 127.0.0.1:${PORT} {
		lb_try_duration 10s
	}
}
C
CADDYFILE=/etc/caddy/Caddyfile
BACKUP=$(mktemp)
cp "$CADDYFILE" "$BACKUP"
OLD_SNIPPET=""
[ -f /etc/caddy/sites/hitclash.caddy ] && OLD_SNIPPET=$(cat /etc/caddy/sites/hitclash.caddy)
cp "$NEW" /etc/caddy/sites/hitclash.caddy
grep -q '^import /etc/caddy/sites/\*.caddy' "$CADDYFILE" || printf '\n# Autres sites du serveur (ex. Hitclash), chacun dans son fichier\nimport /etc/caddy/sites/*.caddy\n' >> "$CADDYFILE"
if caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null 2>&1; then
  systemctl reload caddy
  echo "Hitclash en ligne : https://$DOMAIN"
else
  echo "::error::Config Caddy refusée : on remet tout comme avant (TCGFoot n'est pas touché)."
  cp "$BACKUP" "$CADDYFILE"
  if [ -n "$OLD_SNIPPET" ]; then printf '%s\n' "$OLD_SNIPPET" > /etc/caddy/sites/hitclash.caddy; else rm -f /etc/caddy/sites/hitclash.caddy; fi
  exit 1
fi
echo "$DOMAIN" > /srv/hitclash/adresse.txt
