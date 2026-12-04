# GEMINI.md — Reglas del Proyecto `reproductor-radio`

Este archivo define las normas estrictas de arquitectura, seguridad web, privacidad y control de Git que deben respetarse en todas las iteraciones futuras de este repositorio.

---

## 1. Fuentes de Datos (LaQuay/TDTChannels)

- **Carga 100 % dinámica en cliente:** Todos los datos de emisoras y guía EPG se obtienen en tiempo de ejecución desde el navegador y se mantienen en caché temporal en `localStorage` con TTL corto (catálogo: 6 h; EPG: 15 min).
- **Orden del catálogo (España):**
  1. `https://raw.githubusercontent.com/LaQuay/TDTChannels/master/RADIO.md` (fuente oficial de `LaQuay/TDTChannels` con `Access-Control-Allow-Origin: *`).
  2. Fallback: `https://www.tdtchannels.com/lists/radio.json`.
  3. Fallback: `https://www.tdtchannels.com/lists/radio.m3u8`.
- **Guía EPG de radio:**
  - Usar únicamente `https://www.tdtchannels.com/epg/RADIO.json`.
  - No usar `TV.json` ni `XMLTV` de televisión como fallback.
  - Si CORS bloquea la descarga directa en el navegador, degradar limpiamente sin romper la aplicación ni mostrar errores intrusivos.
- **Prohibición absoluta de archivos descargados en el repositorio:** Nunca guardar archivos `.json` descargados de TDTChannels, `.m3u`, `.m3u8`, `.xml`, `.xml.gz` ni `.csv` dentro del repositorio.

---

## 2. Arquitectura y Stack Tecnológico

- **Zero-dependency estricto:** Usar únicamente HTML5 semántico, CSS3 moderno y JavaScript puro (Vanilla JS con ES Modules).
- **Prohibido:** frameworks (React, Vue, Svelte, etc.), bundlers (Vite, Webpack, Parcel), Node/npm, `package.json`, `node_modules` o librerías externas desde CDN.
- **Única dependencia permitida:** `vendor/hls.min.js` (copia local de `hls.js`) cargada mediante `<script>` con atributo `integrity="sha384-..."` verificado. Si se actualiza `vendor/hls.min.js`, se debe recalcular y actualizar su hash SRI en `index.html`.
- **100 % client-side:** Sin backend propio; lista para GitHub Pages usando rutas relativas (`./`).
- **PWA y Service Worker (`sw.js`):** Cachear offline únicamente los activos estáticos propios de la aplicación (App Shell: HTML, CSS, JS, `vendor/hls.min.js`, `manifest.json`, `icons/`). Nunca interceptar ni cachear streams de audio en directo, logotipos externos ni listas/EPG remotas.

---

## 3. Seguridad de la Aplicación Web (Frontend Hardening)

- **Prevención estricta de XSS:** Prohibido usar `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval()`, `new Function()` o `setTimeout(string)` en todo el código. Todo el DOM debe construirse exclusivamente con `document.createElement`, `document.createElementNS` y `textContent`.
- **Validación de URLs:** Toda URL procedente de fuentes externas (streams y logotipos) debe validarse con `new URL()`:
  - Permitir únicamente esquemas `https:` o `http:` (rechazar `javascript:`, `data:`, `blob:`, `file:` y URLs con credenciales embebidas).
  - Logotipos externos: solo `https:` y siempre con `referrerpolicy="no-referrer"`.
  - Streams: priorizar siempre opciones `https:` y gestionar de forma explícita y transparente las emisiones `http:` (Mixed Content) en entornos HTTPS.
- **Content Security Policy (CSP):** Mantener en `index.html` una etiqueta `<meta http-equiv="Content-Security-Policy">` estricta (`default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none';`), habilitando únicamente `img-src`, `media-src`, `connect-src`, `worker-src` y `manifest-src` estrictamente necesarios para la reproducción y carga de datos oficiales.
- **Cero telemetría ni rastreo:** Prohibido añadir analíticas, Google Fonts, CDNs externos, cookies de seguimiento o proxies CORS de terceros.

---

## 4. Seguridad del Repositorio, Privacidad y Flujo Git

- **Respeto absoluto a `.gitignore`:** No borrar, no sobrescribir ni añadir excepciones (`!`) en `.gitignore` para permitir la subida de `.m3u`, `.m3u8`, `.xml`, `.csv`, `.env` ni credenciales.
- **Higiene de datos y privacidad:** Prohibido incluir rutas locales del sistema, nombres de usuario, tokens, claves o datos personales en código, comentarios, commits o documentación.
- **Control manual de Git:** No ejecutar `git commit` ni `git push` de forma autónoma. Preparar los cambios, permitir la revisión de `git status` y `git diff`, y esperar siempre confirmación explícita del usuario.
