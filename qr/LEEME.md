# Mi QR

Lee QRs que están **en la pantalla** del iPhone (un video, una foto, una página), sin usar la cámara.

## Cómo se usa

1. Agrega **Grabación de pantalla** al Centro de control (mantén presionado un espacio vacío del Centro de control > Agregar un control; en iOS 17 o anterior: Ajustes > Centro de control).
2. Deja el QR a la vista en cualquier app.
3. Abre el Centro de control, **mantén presionado** el botón de grabar, elige **Mi QR** y toca **Iniciar transmisión**.
4. Al ver el QR llega una notificación y la transmisión se detiene sola. Tócala para abrir el enlace o mantenla presionada para **Copiar**.

También se puede iniciar desde el botón grande de la app, o leer un QR **desde una captura** de la galería.
Si en 2 minutos no encuentra ningún QR, se apaga sola. No graba ni envía nada.

## Cómo funciona

- `Transmision/SampleHandler.swift`: extensión de transmisión de pantalla (la misma que usan las apps de streaming). Recibe la pantalla, busca QRs con Vision 4 veces por segundo y avisa con una notificación.
- `App/`: la app (SwiftUI). Botón para iniciar, lectura desde una captura, historial de lo leído y abrir/copiar/compartir.
- `Compartido/Codigo.swift`: reconoce enlaces y QRs de Wi-Fi.
- `project.yml`: el proyecto de Xcode se genera con XcodeGen en GitHub Actions (`.github/workflows/qr.yml`).

## Instalar y actualizar

Se compila sola en GitHub cuando cambia algo en esta carpeta y queda en
<https://github.com/Marii0/apps/releases/download/qr/MiQR.ipa>.
Se instala con SideStore desde la misma fuente que las demás apps (`fuente.json`).

Ocupa **dos** lugares de los que permite la firma gratuita de Apple (la app y su extensión).

Para publicar una versión nueva: sube `MARKETING_VERSION` en `project.yml` y agrega la versión en `fuente.json`.
