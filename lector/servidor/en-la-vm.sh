#!/bin/bash
# Se corre DENTRO de la máquina de Google Cloud (lo llama instalar.sh). Uso: sudo bash en-la-vm.sh <IP pública>
# Instala el servidor de sincronización de Mi Lector/KOReader y Caddy para que tenga HTTPS de verdad.
set -euo pipefail
IP="${1:?Falta la IP pública}"
HOST="$(echo "$IP" | tr . -).sslip.io"
REPO="https://raw.githubusercontent.com/Marii0/apps/main/lector/servidor"

echo "== Instalando la sincronización en $(hostname) =="
export DEBIAN_FRONTEND=noninteractive
command -v python3 >/dev/null || { apt-get update -qq; apt-get install -y -qq python3; }
command -v curl >/dev/null || { apt-get update -qq; apt-get install -y -qq curl; }

# 1) El servidor de sincronización (solo escucha dentro de la máquina, en el puerto 7200)
id milector >/dev/null 2>&1 || useradd --system --home /var/lib/milector-sync --shell /usr/sbin/nologin milector
mkdir -p /opt/milector-sync /var/lib/milector-sync
curl -fsSL "$REPO/sincro.py" -o /opt/milector-sync/sincro.py
chown -R milector: /var/lib/milector-sync
cat > /etc/systemd/system/milector-sync.service <<UNIT
[Unit]
Description=Sincronizacion de Mi Lector y KOReader
After=network.target

[Service]
User=milector
ExecStart=/usr/bin/python3 /opt/milector-sync/sincro.py 7200 /var/lib/milector-sync/sincro.db
Restart=always
RestartSec=3
MemoryMax=80M

[Install]
WantedBy=multi-user.target
UNIT

# 2) Caddy: pone el candado (HTTPS) con un certificado gratis de Let's Encrypt
if ! command -v caddy >/dev/null; then
  case "$(uname -m)" in x86_64) ARQ=amd64;; aarch64|arm64) ARQ=arm64;; *) ARQ=amd64;; esac
  curl -fsSL "https://caddyserver.com/api/download?os=linux&arch=$ARQ" -o /usr/local/bin/caddy
  chmod +x /usr/local/bin/caddy
fi
id caddy >/dev/null 2>&1 || useradd --system --home /var/lib/caddy --shell /usr/sbin/nologin caddy
mkdir -p /etc/caddy /var/lib/caddy && chown caddy: /var/lib/caddy

ocupado() { ss -ltnH "( sport = :$1 )" 2>/dev/null | grep -q . && ! ss -ltnpH "( sport = :$1 )" 2>/dev/null | grep -q caddy; }
if ocupado 80; then
  echo "ERROR: el puerto 80 ya lo usa otro programa; Let's Encrypt lo necesita para dar el certificado." >&2
  ss -ltnp "( sport = :80 )" >&2 || true
  exit 1
fi
if ocupado 443; then PUERTO=7443; else PUERTO=443; fi   # si la VPN usa el 443, nos vamos al 7443
URL="https://$HOST"; [ "$PUERTO" != 443 ] && URL="$URL:$PUERTO"

cat > /etc/caddy/Caddyfile <<CADDY
{
	http_port 80
	https_port $PUERTO
}
$HOST {
	reverse_proxy 127.0.0.1:7200
}
CADDY
cat > /etc/systemd/system/caddy-milector.service <<UNIT
[Unit]
Description=Caddy (HTTPS de la sincronizacion de Mi Lector)
After=network-online.target milector-sync.service
Wants=network-online.target

[Service]
User=caddy
Environment=XDG_DATA_HOME=/var/lib XDG_CONFIG_HOME=/var/lib
ExecStart=/usr/local/bin/caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
AmbientCapabilities=CAP_NET_BIND_SERVICE
Restart=always
RestartSec=5
MemoryMax=150M

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable milector-sync.service >/dev/null
systemctl restart milector-sync.service
systemctl enable caddy-milector.service >/dev/null
systemctl restart caddy-milector.service

echo "Esperando el certificado (hasta 2 minutos)…"
for i in $(seq 1 40); do
  if curl -fsS --max-time 5 "$URL/healthcheck" 2>/dev/null | grep -q OK; then
    echo
    echo "=================================================="
    echo "  LISTO. Tu servidor de sincronización:"
    echo "  $URL"
    echo "=================================================="
    exit 0
  fi
  sleep 3
done
echo "El servidor quedó instalado, pero el HTTPS todavía no responde." >&2
journalctl -u caddy-milector -n 25 --no-pager >&2 || true
echo "URL esperada: $URL" >&2
exit 1
