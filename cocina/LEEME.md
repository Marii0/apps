# Mi Cocina

Recetario para iPhone: recetas con cantidades exactas, plan de la semana (cosas ricas, optimizar o sencillitas),
lista de compras que se arma sola, calendario de lo cocinado (con lo que sigue en el refri) y tips.

- Toda la app es `index.html`. Se arma en la sesión de Claude a partir de los datos de recetas y se copia aquí.
- Todo se guarda en el teléfono (recetas, semana, historial y fotos). En Ajustes hay respaldo para pasarlo a otro teléfono.
- La app nativa se compila sola en GitHub cuando cambia algo en esta carpeta y queda en
  <https://github.com/Marii0/apps/releases/download/cocina/MiCocina.ipa>.
- Se instala y se actualiza con SideStore, desde la misma fuente que My Gym y Mi Lector (`fuente.json`).
- Para publicar una versión nueva: sube el número en `package.json` y agrega la versión en `fuente.json`.

## Leer QR de la pantalla

- Iconito de QR junto a Ajustes (en Recetas): abre la ventana del lector (iniciar, desde una captura, historial).
- En el Centro de control: mantén presionado **Grabación de pantalla** › **Leer QR** › **Iniciar transmisión**.
- Código en `native/qr/`; `native/agregar-qr.rb` lo mete al proyecto de Xcode (ventana + extensión `LeerQR`). Usa zxing-cpp en todos los cuadros y Vision de respaldo.
- La extensión solo funciona con la app instalada en SideStore con sus extensiones, no dentro de LiveContainer.
- `native/qr/pruebas/main.swift` revisa que cada tipo de QR se entienda bien; corre antes de compilar.
