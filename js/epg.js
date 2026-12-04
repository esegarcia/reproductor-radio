import {
  EPG_CACHE_KEY,
  EPG_TTL_MS,
  EPG_URL,
  FETCH_TIMEOUT_MS,
} from './config.js';
import { readCache, writeCache } from './cache.js';
import { sanitizeText } from './security.js';

const TIME_FORMATTER = new Intl.DateTimeFormat('es-ES', {
  hour: '2-digit',
  minute: '2-digit',
});

/**
 * Convierte la estructura cruda de `epg/RADIO.json` en un mapa indexado por `epg_id`.
 * @param {unknown} payload
 * @returns {Record<string, Array<{ hi: number, hf: number, t: string, d: string }>>}
 */
function buildSerializableEpgIndex(payload) {
  if (!Array.isArray(payload)) {
    throw new Error('Formato de RADIO.json no válido');
  }

  /** @type {Record<string, Array<{ hi: number, hf: number, t: string, d: string }>>} */
  const index = Object.create(null);

  for (const entry of payload) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const channelId = sanitizeText(entry.name, 120);
    if (!channelId || !Array.isArray(entry.events)) {
      continue;
    }

    const events = [];
    for (const ev of entry.events) {
      if (!ev || typeof ev !== 'object') {
        continue;
      }
      const hi = Number(ev.hi);
      const hf = Number(ev.hf);
      const title = sanitizeText(ev.t, 160);
      if (!Number.isFinite(hi) || !Number.isFinite(hf) || hf <= hi || !title) {
        continue;
      }
      events.push({
        hi,
        hf,
        t: title,
        d: sanitizeText(ev.d || '', 240),
      });
    }

    if (events.length > 0) {
      events.sort((a, b) => a.hi - b.hi);
      index[channelId] = events;
    }
  }

  return index;
}

/**
 * Convierte un índice serializable en un Map para búsquedas rápidas.
 * @param {Record<string, Array<{ hi: number, hf: number, t: string, d: string }>>} record
 * @returns {Map<string, Array<{ hi: number, hf: number, t: string, d: string }>>}
 */
function toMap(record) {
  const map = new Map();
  if (!record || typeof record !== 'object') {
    return map;
  }
  for (const [key, value] of Object.entries(record)) {
    if (Array.isArray(value)) {
      map.set(key, value);
    }
  }
  return map;
}

/**
 * Carga la guía EPG únicamente desde `epg/RADIO.json` de TDTChannels.
 * Si el navegador bloquea la petición por CORS o falla la red, degrada limpiamente.
 *
 * @param {{ forceRefresh?: boolean }} [options]
 * @returns {Promise<{ available: boolean, fromCache: boolean, index: Map<string, Array<any>> }>}
 */
export async function loadRadioEpg({ forceRefresh = false } = {}) {
  if (!forceRefresh) {
    const cached = readCache(EPG_CACHE_KEY);
    if (cached && typeof cached === 'object') {
      const map = toMap(cached);
      if (map.size > 0) {
        return {
          available: true,
          fromCache: true,
          index: map,
        };
      }
    }
  }

  const controller = new AbortController();
  const timerId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(EPG_URL, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-cache',
      signal: controller.signal,
    });
    if (!response.ok) {
      return { available: false, fromCache: false, index: new Map() };
    }
    const payload = await response.json();
    const record = buildSerializableEpgIndex(payload);
    const map = toMap(record);
    if (map.size > 0) {
      writeCache(EPG_CACHE_KEY, record, EPG_TTL_MS);
      return { available: true, fromCache: false, index: map };
    }
    return { available: false, fromCache: false, index: new Map() };
  } catch {
    // Degradación limpia ante bloqueo CORS o fallo de red
    return { available: false, fromCache: false, index: new Map() };
  } finally {
    window.clearTimeout(timerId);
  }
}

/**
 * Formatea un timestamp Unix en segundos a HH:MM local.
 * @param {number} unixSeconds
 * @returns {string}
 */
function formatHour(unixSeconds) {
  return TIME_FORMATTER.format(new Date(unixSeconds * 1000));
}

/**
 * Obtiene el programa en emisión actual y el siguiente para un `epg_id`.
 * @param {Map<string, Array<{ hi: number, hf: number, t: string, d: string }>>} epgIndex
 * @param {string | null} epgId
 * @param {number} [nowSec]
 * @returns {{ current: { title: string, description: string, range: string } | null, next: { title: string, range: string } | null }}
 */
export function getStationEpgNow(epgIndex, epgId, nowSec = Math.floor(Date.now() / 1000)) {
  if (!epgId || !epgIndex || !epgIndex.has(epgId)) {
    return { current: null, next: null };
  }

  const events = epgIndex.get(epgId);
  if (!events || events.length === 0) {
    return { current: null, next: null };
  }

  let currentEvent = null;
  let nextEvent = null;

  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    if (ev.hi <= nowSec && nowSec < ev.hf) {
      currentEvent = ev;
      if (i + 1 < events.length) {
        nextEvent = events[i + 1];
      }
      break;
    }
    if (ev.hi > nowSec) {
      nextEvent = ev;
      break;
    }
  }

  return {
    current: currentEvent
      ? {
          title: currentEvent.t,
          description: currentEvent.d,
          range: `${formatHour(currentEvent.hi)}–${formatHour(currentEvent.hf)}`,
        }
      : null,
    next: nextEvent
      ? {
          title: nextEvent.t,
          range: `${formatHour(nextEvent.hi)}–${formatHour(nextEvent.hf)}`,
        }
      : null,
  };
}
