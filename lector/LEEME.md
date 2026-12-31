# Mi Lector

App de iPhone que lee en voz alta tus libros (PDF, EPUB o TXT). Todo pasa dentro del teléfono: no necesita internet ni cuentas.

## Qué hace

- Biblioteca con portadas, avance de cada libro y el tiempo que falta.
- Lector con la oración actual resaltada (y la palabra, en iOS 17.2 o más nuevo). Tocas cualquier oración y empieza a leer desde ahí.
- Voz de mujer o de hombre, con las voces del propio iPhone.
- Varios idiomas: escoges si el libro está en español, inglés o francés (al agregarlo lo adivina). Las palabras y frases en otro idioma ("c'est la vie", "weekend", "The End") se detectan solas y se ven subrayadas. Con **Misma voz** (la opción de siempre) la voz del libro las dice bien pronunciadas: la app las reescribe como sonarían en español («weekend» → «uíkend», «c'est la vie» → «se la vi»). Con **Voz del idioma** las dice una voz de ese idioma. La misma voz solo aplica a libros en español; si no conoce una palabra, usa la voz del idioma. En los EPUB que marcan el idioma de un pedazo, se usa esa marca. Se puede apagar en Voz › Palabras en otros idiomas.
- Sigue leyendo con la pantalla bloqueada. Se controla desde la pantalla de bloqueo y los audífonos (pausa, ±15 segundos y capítulo siguiente o anterior).
- Velocidad de 0.5× a 3×, índice de capítulos (o de páginas en los PDF que no traen índice) y temporizador para dormir (minutos o fin del capítulo).
- Temas oscuro, sepia, claro y negro, con tamaño de letra y espacio entre líneas.
- Guarda dónde te quedaste, también si cierras la app.
- Sincroniza el avance con KOReader en el Kindle (ver abajo).

## Sincronizar con el Kindle (KOReader)

Usa la función **Sincronización de progreso** que ya viene en KOReader y su servidor gratuito (`sync.koreader.rocks`), o uno propio.

1. En Mi Lector: Ajustes › Kindle · KOReader › escribe usuario y contraseña › **Crear cuenta** (o **Iniciar sesión** si ya tienes).
2. En el Kindle: abre un libro › menú de arriba › herramientas (llave) › Sincronización de progreso › Registrarse / Iniciar sesión con el mismo usuario. Deja «Coincidencia de documentos» en **Binario**.
3. Pon el **mismo archivo** (PDF o EPUB) en los dos lados.

Al abrir un libro, si en el Kindle vas en otra parte, la app te pregunta si quieres saltar ahí. Mientras escuchas (también con la pantalla bloqueada) y al pausar, el motor nativo guarda tu avance en el servidor; si pausas sin Wi-Fi, iOS lo manda cuando vuelva. También está **Sincronizar con el Kindle** en el menú ⋯ de cada libro.

### Servidor propio (cuando el de KOReader está caído)

El servidor gratuito de KOReader se cae seguido. `servidor/` trae uno propio que habla igual (`sincro.py`, solo Python y SQLite) más Caddy para el HTTPS con un certificado gratuito de Let's Encrypt. Se instala en la máquina de Google Cloud pegando esto en **Cloud Shell** (botón `>_` de console.cloud.google.com):

```
curl -fsSL https://raw.githubusercontent.com/Marii0/apps/main/lector/servidor/instalar.sh | bash
```

Al final imprime la dirección (`https://IP-con-guiones.sslip.io` o con `:7443` si la VPN ya usa el 443). Esa dirección va en Mi Lector (Ajustes › Kindle · KOReader › Servidor) y en KOReader (Sincronización de progreso › Servidor de sincronización personalizado). Si la IP de la máquina cambia, hay que volver a correr el comando y poner la dirección nueva.

### Pasar los libros (iPhone ⇄ Kindle)

El servidor propio también guarda los archivos de los libros, en `/libros/` (WebDAV), uno por usuario.

- **iPhone → Kindle:** al agregar un libro en Mi Lector se sube solo. En KOReader: pantalla de archivos › herramientas (llave) › Almacenamiento en la nube › **+** › WebDAV, dirección `https://…sslip.io:7443/libros`, mismo usuario y contraseña. En «Sync settings» se elige la carpeta del Kindle y «Sync now» baja los nuevos.
- **Kindle → iPhone:** en ese mismo almacenamiento en la nube, «Upload file». Mi Lector baja los libros nuevos solo al abrirse (o con Ajustes › Sincronizar libros ahora).
- Al quitar un libro de Mi Lector se puede elegir si se quita también del servidor.

Como es el mismo archivo en los dos lados, la sincronización del avance lo reconoce sola.

### Colecciones del Kindle (plugin de KOReader)

`kindle/milector.koplugin` es un plugin para KOReader. Se copia la carpeta a `koreader/plugins/` del Kindle (por USB) y se reinicia KOReader. Usa la misma cuenta y servidor de «Sincronización de progreso». En herramientas › **Mi Lector** › **Sincronizar ahora**:

1. Manda las colecciones de KOReader (con lo que ya terminaste) a `/libros/.milector/colecciones.json`.
2. Sube a `/libros/kindle/` los libros de esas colecciones, para bajarlos en el iPhone cuando quieras.
3. Baja a la carpeta «Mi Lector» del Kindle los libros nuevos que mandaste desde el iPhone (hace lo mismo que «Sync now»).

4. Al abrir un libro (o al despertar el Kindle) con Wi-Fi, pregunta si quieres ir a donde vas en el iPhone. Si la «Sincronización automática» de KOReader está prendida, esa pregunta la hace KOReader.

También queda como acción «Mi Lector: sincronizar» para un gesto o un botón. Se probó con KOReader simulado contra el servidor (`luajit`).

Cómo se reconoce el libro: igual que KOReader, con el MD5 de pedazos del archivo (`js/md5.js`). La posición va como número de página en los PDF y como *xpointer* en los EPUB (`/body/DocFragment[3]/body/div/p[5]`); si no se puede ubicar exacto, se usa el porcentaje. Los TXT no se sincronizan. Los libros agregados antes de la versión 1.3 hay que volverlos a agregar.

## Voces de IA (Supertonic 3)

Desde la versión 1.6, Mi Lector trae un segundo motor de voz: **Supertonic 3** (Supertone, código MIT), que corre dentro del iPhone con [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx). Son 10 voces (Mujer 1 a 5 y Hombre 1 a 5) que funcionan sin internet. La misma voz habla 31 idiomas, así que las frases en inglés o francés se dicen con su acento sin cambiar de voz.

- Los archivos de la voz (unos 145 MB) se bajan una sola vez desde el release `voces-supertonic3` de este repositorio (lo publica el workflow la primera vez).
- `native/VozIA.swift` carga el modelo y genera el audio; `VozMotor.swift` lo toca con AVAudioEngine, dos oraciones por delante para que no haya silencios.
- Con la voz de IA se resalta la oración, pero no palabra por palabra.

## Voces del iPhone

Las voces "Básicas" suenan robóticas. En el iPhone ve a **Ajustes › Accesibilidad › Contenido leído › Voces › Español** y descarga las que digan **Mejorada** o **Premium** (por ejemplo Paulina o Mónica de mujer, y Jorge o Juan de hombre). Se bajan una vez y después funcionan sin internet; la app las muestra solas.

## Instalar

La app se compila sola en GitHub cada vez que cambia algo en `lector/` (pestaña Actions) y queda en
<https://github.com/Marii0/apps/releases/download/lector/MiLector.ipa>.

Aparece en SideStore dentro de la misma fuente de My Gym (`fuente.json`): abre SideStore › Browse, busca **Mi Lector** e instálala.
Con un Apple ID gratuito caben 3 apps a la vez (contando SideStore).

## Límites

- Los PDF escaneados (hechos de fotos) no traen texto y no se pueden leer.
- Los EPUB con candado (DRM, como los de Kindle o Apple Books) no se pueden abrir.
- En los PDF con columnas o muchas tablas, el orden del texto puede salir revuelto.

## Dónde está cada cosa

| Archivo | Para qué |
| --- | --- |
| `js/app.js` | Pantallas y botones |
| `js/importar.js` | Saca el texto, los capítulos y la portada de PDF, EPUB y TXT |
| `js/texto.js` | Divide el texto en oraciones y detecta pedazos en otro idioma |
| `js/voz.js` | Habla con el motor de voz (nativo en el iPhone, del navegador para probar) |
| `js/db.js` | Guarda los libros en el teléfono |
| `js/kosync.js`, `js/md5.js` | Sincronización con KOReader |
| `native/VozMotor.swift` | Motor de voz del iPhone: segundo plano, pantalla de bloqueo y audífonos |
| `native/VozPlugin.swift` | Puente entre la app y el motor de voz |
| `vendor/` | pdf.js (Mozilla, Apache 2.0) y JSZip (MIT) |
| `vendor/pronuncia/` | Cómo se dicen ~35 mil palabras en inglés y ~30 mil en francés, escritas «a la española». Se generan con `herramientas/pronunciacion.py` a partir de [CMUdict](https://github.com/cmusphinx/cmudict) (BSD) e [ipa-dict](https://github.com/open-dict-data/ipa-dict) (MIT) |
| `vendor/palabras/` | Las ~50 mil palabras más comunes de español, inglés y francés, para detectar el idioma ([FrequencyWords](https://github.com/hermitdave/FrequencyWords) de Hermit Dave, MIT; datos de OpenSubtitles) |

Para probarla en la compu: abre la carpeta `lector` con Live Server en VS Code (usa las voces del navegador).

## Leer QR de la pantalla

Mi Lector trae un lector de QRs de la pantalla (va aquí para no ocupar otro lugar de la firma gratuita de Apple):

- Iconito de QR junto a Ajustes: abre la ventana del lector (iniciar, leer desde una captura, historial).
- En el Centro de control, mantén presionado **Grabación de pantalla**, elige **Leer QR** e **Iniciar transmisión**. Al ver un QR llega una notificación y se detiene sola (o a los 2 minutos). Tocarla abre el enlace; mantenerla presionada deja **Copiar**.
- Código en `native/qr/`; `native/agregar-qr.rb` lo mete al proyecto de Xcode (ventana + extensión `LeerQR`).
