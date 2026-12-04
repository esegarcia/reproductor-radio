# reproductor-radio

Progressive Web App (PWA) minimalista, ligera y sin dependencias para escuchar las emisoras de radio de España en directo directamente desde el navegador, lista para desplegarse en GitHub Pages.

## Características

- **Catálogo oficial actualizado en vivo:** Carga dinámicamente las emisoras de radio de España publicadas por [LaQuay/TDTChannels](https://github.com/LaQuay/TDTChannels), ordenadas alfabéticamente de la A a la Z, con caché temporal local (TTL de 6 horas).
- **Buscador instantáneo:** Filtra emisoras en tiempo real ignorando mayúsculas y tildes, con botón rápido para limpiar la búsqueda.
- **Guía EPG de radio:** Consulta `epg/RADIO.json` de TDTChannels para mostrar el programa actual y el siguiente con horario cuando el navegador permite la petición, degradando limpiamente si el servidor remoto restringe CORS.
- **Reproductor persistente (Now Playing):** Barra inferior fija con logotipo, nombre, programa actual, Play/Pause, control de volumen y silencio, selector de fuente alternativa cuando una emisora dispone de múltiples streams (AAC, MP3, HLS `.m3u8` o stream directo) e integración con Media Session API.
- **Soporte HLS local:** Incluye `hls.js` en local dentro de `vendor/hls.min.js` con verificación Subresource Integrity (SRI SHA-384) para navegadores sin soporte HLS nativo.
- **PWA instalable:** Incluye `manifest.json`, iconos propios y un Service Worker (`sw.js`) que cachea únicamente los archivos estáticos de la aplicación (sin cachear emisiones de audio ni listas dinámicas).
- **Botón flotante «Volver arriba»** y diseño responsive adaptable a modo oscuro y claro (`prefers-color-scheme`).

## Fuentes de Datos y Atribución

Los datos públicos de emisoras y programación pertenecen al proyecto comunitario **[LaQuay/TDTChannels](https://github.com/LaQuay/TDTChannels)** y se consultan dinámicamente desde el navegador del usuario (este repositorio no redistribuye ni almacena listas `.json`, `.m3u`, `.m3u8` ni `.xml` descargadas):

- **Catálogo de emisoras (España):**
  1. `https://raw.githubusercontent.com/LaQuay/TDTChannels/master/RADIO.md` (fuente oficial en GitHub con soporte CORS).
  2. Respaldo: `https://www.tdtchannels.com/lists/radio.json` y `https://www.tdtchannels.com/lists/radio.m3u8`.
- **Guía EPG de radio:**
  - `https://www.tdtchannels.com/epg/RADIO.json` (si el servidor remoto no envía cabeceras CORS en despliegues estáticos como GitHub Pages, la aplicación omite la programación de forma silenciosa y muestra un aviso discreto en el pie).

Consulta los términos de uso y aviso legal del proyecto original en [tdtchannels.com](https://www.tdtchannels.com/).

## Seguridad y Privacidad

- **Zero-dependency:** HTML5 semántico, CSS3 y Vanilla JS puro (ES Modules), sin frameworks ni herramientas de compilación.
- **Prevención estricta de XSS:** Todo el DOM se genera con `document.createElement`, `document.createElementNS` y `textContent` (cero `innerHTML` ni `eval`).
- **Validación de URLs y Mixed Content:** Todas las URLs externas se validan con `new URL()`, priorizando emisiones `https:` y avisando cuando una emisora solo dispone de emisión `http:` en un entorno HTTPS.
- **Content Security Policy (CSP):** Política estricta en `index.html` bloqueando scripts y estilos inline, objetos y formularios externos.
- **Cero rastreo:** Sin analíticas, sin cookies, sin Google Fonts, sin CDNs externos ni proxies de terceros. Logotipos cargados con `referrerpolicy="no-referrer"`.

## Desarrollo Local y Despliegue en GitHub Pages

### Prueba en local

Al utilizar ES Modules y Service Worker, sirve la carpeta raíz con cualquier servidor estático local:

```bash
python3 -m http.server 8000
```

Después abre `http://localhost:8000/` en tu navegador.

### Despliegue en GitHub Pages

1. Sube el contenido del repositorio a tu rama principal en GitHub (`main`).
2. En **Settings → Pages**, selecciona **Deploy from a branch**, rama `main` y carpeta `/ (root)`.
3. Todas las rutas de la aplicación, del manifiesto y del Service Worker son relativas (`./`), por lo que funciona tanto en dominios raíz como en subrutas (`/<repositorio>/`).

## Estructura del Proyecto

```text
├── index.html          # Documento principal con CSP estricta y carga SRI de hls.js
├── manifest.json       # Manifiesto PWA
├── sw.js               # Service Worker (solo caché de activos estáticos)
├── css/styles.css      # Estilos responsive (modo oscuro/claro adaptable)
├── js/
│   ├── app.js          # Punto de entrada y coordinación de estado
│   ├── config.js       # Endpoints oficiales y parámetros de caché
│   ├── security.js     # Validación de URLs, Mixed Content y helpers DOM seguros
│   ├── cache.js        # Caché temporal en localStorage con TTL
│   ├── catalog.js      # Carga en cascada y parsers de emisoras (España)
│   ├── epg.js          # Carga y consulta de EPG de radio (RADIO.json)
│   ├── player.js       # Motor de audio HTML5 + hls.js + Media Session API
│   └── ui.js           # Renderizado seguro de tarjetas, buscador y Now Playing
├── vendor/hls.min.js   # hls.js v1.7.4 en local (verificado con SRI SHA-384)
├── icons/              # Iconos SVG y PNG de la PWA
├── GEMINI.md           # Normas técnicas y de seguridad del repositorio
└── README.md           # Documentación del proyecto
```
