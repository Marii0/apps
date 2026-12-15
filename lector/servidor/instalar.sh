#!/bin/bash
# Pégalo en Cloud Shell (el botón >_ de console.cloud.google.com):
#   curl -fsSL https://raw.githubusercontent.com/Marii0/apps/main/lector/servidor/instalar.sh | bash
# Busca tu máquina, abre los puertos que hacen falta y le instala el servidor de sincronización.
set -euo pipefail
REPO="https://raw.githubusercontent.com/Marii0/apps/main/lector/servidor"

PROYECTO="$(gcloud config get-value project 2>/dev/null || true)"
if [ -z "$PROYECTO" ] || [ "$PROYECTO" = "(unset)" ]; then
  PROYECTO="$(gcloud projects list --format='value(projectId)' --limit=1)"
  gcloud config set project "$PROYECTO" >/dev/null 2>&1
fi
echo "Proyecto: $PROYECTO"

LINEA="$(gcloud compute instances list --filter='status=RUNNING' --format='value(name,zone.basename(),networkInterfaces[0].accessConfigs[0].natIP)' | head -1)"
if [ -z "$LINEA" ]; then
  echo "No encontré ninguna máquina encendida en este proyecto. Enciéndela y vuelve a pegar el comando." >&2
  exit 1
fi
read -r NOMBRE ZONA IP <<< "$LINEA"
echo "Máquina: $NOMBRE ($ZONA), IP $IP"

gcloud compute instances add-tags "$NOMBRE" --zone "$ZONA" --tags=milector-sync >/dev/null
if ! gcloud compute firewall-rules describe milector-sync >/dev/null 2>&1; then
  RED="$(gcloud compute instances describe "$NOMBRE" --zone "$ZONA" --format='value(networkInterfaces[0].network.basename())')"
  gcloud compute firewall-rules create milector-sync --network "$RED" --allow=tcp:80,tcp:443,tcp:7443 \
    --target-tags=milector-sync --description="Sincronizacion de Mi Lector y KOReader" >/dev/null
  echo "Puertos abiertos para la sincronización."
fi

gcloud compute ssh "$NOMBRE" --zone "$ZONA" --quiet --command "curl -fsSL $REPO/en-la-vm.sh -o /tmp/en-la-vm.sh && sudo bash /tmp/en-la-vm.sh $IP"
