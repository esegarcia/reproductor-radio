const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Comprueba si la página se sirve sobre HTTPS.
 * @returns {boolean}
 */
export function isSecureContextPage() {
  return window.location.protocol === 'https:';
}

/**
 * Valida una URL externa mediante `new URL()`, bloqueando esquemas peligrosos
 * (javascript:, data:, blob:, file:) y credenciales embebidas.
 *
 * @param {unknown} rawUrl
 * @param {{ httpsOnly?: boolean }} [options]
 * @returns {string | null}
 */
export function sanitizeUrl(rawUrl, { httpsOnly = false } = {}) {
  if (typeof rawUrl !== 'string') {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) {
      return null;
    }
    if (httpsOnly) {
      if (parsed.protocol !== 'https:') {
        return null;
      }
    } else if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Indica si una URL HTTP provocará Mixed Content bajo una página HTTPS.
 * @param {string} urlStr
 * @returns {boolean}
 */
export function isMixedContentUrl(urlStr) {
  return isSecureContextPage() && typeof urlStr === 'string' && urlStr.startsWith('http://');
}

/**
 * Normaliza texto para búsqueda insensible a tildes y mayúsculas.
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeSearchText(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Limpia un texto externo para renderizarlo de forma segura mediante textContent.
 * @param {unknown} value
 * @param {number} [maxLength]
 * @returns {string}
 */
export function sanitizeText(value, maxLength = 240) {
  if (typeof value !== 'string') {
    return '';
  }
  const cleaned = value.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) {
    return cleaned;
  }
  return `${cleaned.slice(0, maxLength - 1)}…`;
}

/**
 * Crea un elemento DOM de forma segura (sin innerHTML ni atributos on*).
 * @param {string} tag
 * @param {Record<string, string | boolean | null | undefined>} [attrs]
 * @param {string} [text]
 * @returns {HTMLElement}
 */
export function createEl(tag, attrs = {}, text = '') {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) {
      continue;
    }
    if (key.toLowerCase().startsWith('on')) {
      continue;
    }
    if (value === true) {
      el.setAttribute(key, '');
    } else {
      el.setAttribute(key, String(value));
    }
  }
  if (text) {
    el.textContent = text;
  }
  return el;
}

/**
 * Elimina todos los hijos de un nodo sin usar innerHTML.
 * @param {Element} node
 */
export function clearChildren(node) {
  node.replaceChildren();
}

/**
 * Crea un elemento SVG en el namespace correcto.
 * @param {string} tag
 * @param {Record<string, string>} attrs
 * @returns {SVGElement}
 */
function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, value);
  }
  return el;
}

/**
 * Construye iconos SVG limpios exclusivamente mediante createElementNS.
 * @param {'radioFallback' | 'play' | 'pause' | 'volume' | 'mute' | 'arrowUp' | 'close' | 'refresh' | 'star'} type
 * @param {string} [className]
 * @returns {SVGSVGElement}
 */
export function createSvgIcon(type, className = '') {
  const svg = /** @type {SVGSVGElement} */ (
    svgEl('svg', {
      viewBox: '0 0 24 24',
      fill: 'none',
      'aria-hidden': 'true',
      focusable: 'false',
    })
  );
  if (className) {
    svg.setAttribute('class', className);
  }

  switch (type) {
    case 'radioFallback': {
      svg.setAttribute('viewBox', '0 0 48 48');
      svg.append(
        svgEl('rect', { width: '48', height: '48', rx: '12', fill: 'currentColor', opacity: '0.1' }),
        svgEl('path', {
          d: 'M13.5 32.5a15 15 0 0 1 0-17',
          stroke: 'currentColor',
          'stroke-width': '2.6',
          'stroke-linecap': 'round',
          opacity: '0.5',
        }),
        svgEl('path', {
          d: 'M34.5 15.5a15 15 0 0 1 0 17',
          stroke: 'currentColor',
          'stroke-width': '2.6',
          'stroke-linecap': 'round',
          opacity: '0.5',
        }),
        svgEl('path', {
          d: 'M18 29a9 9 0 0 1 0-10',
          stroke: 'currentColor',
          'stroke-width': '2.6',
          'stroke-linecap': 'round',
          opacity: '0.85',
        }),
        svgEl('path', {
          d: 'M30 19a9 9 0 0 1 0 10',
          stroke: 'currentColor',
          'stroke-width': '2.6',
          'stroke-linecap': 'round',
          opacity: '0.85',
        }),
        svgEl('circle', { cx: '24', cy: '24', r: '4', fill: 'currentColor' })
      );
      break;
    }
    case 'play': {
      svg.append(
        svgEl('path', {
          d: 'M8 5.5v13l11-6.5-11-6.5z',
          fill: 'currentColor',
        })
      );
      break;
    }
    case 'pause': {
      svg.append(
        svgEl('rect', { x: '6.5', y: '5', width: '4', height: '14', rx: '1.2', fill: 'currentColor' }),
        svgEl('rect', { x: '13.5', y: '5', width: '4', height: '14', rx: '1.2', fill: 'currentColor' })
      );
      break;
    }
    case 'volume': {
      svg.append(
        svgEl('path', {
          d: 'M11 5L6 9H3v6h3l5 4V5z',
          stroke: 'currentColor',
          'stroke-width': '2',
          'stroke-linejoin': 'round',
        }),
        svgEl('path', {
          d: 'M15.5 8.5a5 5 0 0 1 0 7',
          stroke: 'currentColor',
          'stroke-width': '2',
          'stroke-linecap': 'round',
        }),
        svgEl('path', {
          d: 'M18.5 5.5a9 9 0 0 1 0 13',
          stroke: 'currentColor',
          'stroke-width': '2',
          'stroke-linecap': 'round',
        })
      );
      break;
    }
    case 'mute': {
      svg.append(
        svgEl('path', {
          d: 'M11 5L6 9H3v6h3l5 4V5z',
          stroke: 'currentColor',
          'stroke-width': '2',
          'stroke-linejoin': 'round',
        }),
        svgEl('path', {
          d: 'M16 9l5 6m0-6l-5 6',
          stroke: 'currentColor',
          'stroke-width': '2',
          'stroke-linecap': 'round',
        })
      );
      break;
    }
    case 'arrowUp': {
      svg.append(
        svgEl('path', {
          d: 'M12 19V5m0 0l-6 6m6-6l6 6',
          stroke: 'currentColor',
          'stroke-width': '2.2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        })
      );
      break;
    }
    case 'close': {
      svg.append(
        svgEl('path', {
          d: 'M18 6L6 18M6 6l12 12',
          stroke: 'currentColor',
          'stroke-width': '2.2',
          'stroke-linecap': 'round',
        })
      );
      break;
    }
    case 'refresh': {
      svg.append(
        svgEl('path', {
          d: 'M20 12a8 8 0 1 1-2.34-5.66L20 8.5M20 4v4.5h-4.5',
          stroke: 'currentColor',
          'stroke-width': '2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        })
      );
      break;
    }
    case 'star': {
      svg.append(
        svgEl('path', {
          d: 'M12 3.4l2.63 5.33 5.88.85-4.25 4.15 1 5.85L12 16.82l-5.26 2.76 1-5.85-4.25-4.15 5.88-.85L12 3.4z',
          stroke: 'currentColor',
          'stroke-width': '1.9',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        })
      );
      break;
    }
  }

  return svg;
}
