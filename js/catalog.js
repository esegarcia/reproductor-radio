import {
  CATALOG_CACHE_KEY,
  CATALOG_SOURCES,
  CATALOG_TTL_MS,
  FETCH_TIMEOUT_MS,
} from './config.js';
import { readCache, writeCache } from './cache.js';
import {
  isMixedContentUrl,
  normalizeSearchText,
  sanitizeText,
  sanitizeUrl,
} from './security.js';

const SPANISH_COLLATOR = new Intl.Collator('es', {
  sensitivity: 'base',
  numeric: true,
});

const FORMAT_LABELS = Object.freeze({
  aac: 'AAC',
  mp3: 'MP3',
  m3u8: 'HLS',
  stream: 'Stream',
});

/**
 * Descarga texto con timeout gestionado mediante AbortController.
 * @param {string} url
 * @returns {Promise<string>}
 */
async function fetchTextWithTimeout(url) {
  const controller = new AbortController();
  const timerId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-cache',
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.text();
  } finally {
    window.clearTimeout(timerId);
  }
}

/**
 * Deduce el formato del stream cuando no se especifica explícitamente.
 * @param {string} url
 * @param {string} [rawFormat]
 * @returns {'aac' | 'mp3' | 'm3u8' | 'stream'}
 */
function normalizeFormat(url, rawFormat = '') {
  const fmt = String(rawFormat || '').trim().toLowerCase();
  if (fmt === 'aac' || fmt === 'mp3' || fmt === 'm3u8' || fmt === 'stream') {
    return fmt;
  }
  const lowerUrl = url.toLowerCase();
  if (lowerUrl.includes('.m3u8') || lowerUrl.includes('/hls/')) {
    return 'm3u8';
  }
  if (lowerUrl.includes('.aac')) {
    return 'aac';
  }
  if (lowerUrl.includes('.mp3')) {
    return 'mp3';
  }
  return 'stream';
}

/**
 * Asigna prioridad a una opción de stream:
 * 0: HTTPS directo nativo (aac/mp3/stream)
 * 1: HTTPS HLS (m3u8)
 * 2: HTTP directo
 * 3: HTTP HLS
 * @param {{ isHttps: boolean, format: string }} opt
 * @returns {number}
 */
function optionPriority(opt) {
  const isHls = opt.format === 'm3u8';
  if (opt.isHttps) {
    return isHls ? 1 : 0;
  }
  return isHls ? 3 : 2;
}

/**
 * Normaliza, valida y ordena las opciones de stream de una emisora.
 * @param {Array<{ url?: string, format?: string }>} rawOptions
 */
function normalizeOptions(rawOptions) {
  const seen = new Set();
  const cleaned = [];

  for (const item of rawOptions) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const safeUrl = sanitizeUrl(item.url, { httpsOnly: false });
    if (!safeUrl || seen.has(safeUrl)) {
      continue;
    }
    seen.add(safeUrl);
    const format = normalizeFormat(safeUrl, item.format);
    const isHttps = safeUrl.startsWith('https://');
    cleaned.push({
      url: safeUrl,
      format,
      isHttps,
      isMixedContent: isMixedContentUrl(safeUrl),
      label: '',
    });
  }

  cleaned.sort((a, b) => optionPriority(a) - optionPriority(b));

  return cleaned.map((opt, idx) => {
    const formatText = FORMAT_LABELS[opt.format] || 'Stream';
    const suffix = opt.isMixedContent ? ' · HTTP' : '';
    return {
      ...opt,
      label: `Fuente ${idx + 1} · ${formatText}${suffix}`,
    };
  });
}

/**
 * Genera un identificador estable a partir del nombre y ámbito.
 * @param {string} name
 * @param {number} index
 * @returns {string}
 */
function createStationId(name, index) {
  const slug = normalizeSearchText(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug ? `${slug}-${index}` : `emisora-${index}`;
}

/**
 * Normaliza y ordena alfabéticamente de la A a la Z la lista de emisoras.
 * @param {Array<{ name: string, ambit?: string, logo?: string | null, epgId?: string | null, options: Array<{ url: string, format?: string }> }>} rawStations
 */
function finalizeStations(rawStations) {
  const merged = new Map();

  for (const raw of rawStations) {
    const name = sanitizeText(raw.name, 120);
    if (!name) {
      continue;
    }
    const key = normalizeSearchText(name);
    const existing = merged.get(key);
    if (existing) {
      existing.options.push(...raw.options);
      if (!existing.logo && raw.logo) {
        existing.logo = raw.logo;
      }
      if (!existing.epgId && raw.epgId) {
        existing.epgId = raw.epgId;
      }
      continue;
    }
    merged.set(key, {
      name,
      ambit: sanitizeText(raw.ambit || '', 80),
      logo: raw.logo || null,
      epgId: raw.epgId ? sanitizeText(raw.epgId, 120) : null,
      options: [...raw.options],
    });
  }

  const stations = [];
  for (const entry of merged.values()) {
    const options = normalizeOptions(entry.options);
    if (options.length === 0) {
      continue;
    }
    stations.push({
      id: '',
      name: entry.name,
      searchKey: normalizeSearchText(entry.name),
      ambit: entry.ambit,
      logo: sanitizeUrl(entry.logo, { httpsOnly: true }),
      epgId: entry.epgId && entry.epgId !== '-' ? entry.epgId : null,
      options,
    });
  }

  stations.sort((a, b) => SPANISH_COLLATOR.compare(a.name, b.name));

  return stations.map((station, idx) => ({
    ...station,
    id: createStationId(station.name, idx),
  }));
}

/**
 * Parsea `RADIO.md` del repositorio oficial LaQuay/TDTChannels extrayendo España.
 * @param {string} markdownText
 */
export function parseRadioMarkdown(markdownText) {
  const lines = markdownText.split(/\r?\n/);
  const rawStations = [];
  let currentAmbit = '';
  let inInternational = false;

  const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    if (trimmed.startsWith('#')) {
      const heading = trimmed.replace(/^#+\s*/, '').trim();
      const lower = heading.toLowerCase();
      if (lower.includes('internacional')) {
        inInternational = true;
      } else if (trimmed.startsWith('# ')) {
        inInternational = false;
      } else if (!inInternational && heading !== 'Autonómicas') {
        currentAmbit = heading;
      }
      continue;
    }

    if (inInternational || !trimmed.startsWith('|')) {
      continue;
    }
    if (trimmed.startsWith('| Emisoras') || trimmed.startsWith('| -')) {
      continue;
    }

    const cols = trimmed
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());

    if (cols.length < 5) {
      continue;
    }

    const [name, streamsCol, , logoCol, epgCol] = cols;
    const options = [];
    linkRegex.lastIndex = 0;
    let match;
    while ((match = linkRegex.exec(streamsCol)) !== null) {
      const rawFormat = match[1].split('#')[0].trim().toLowerCase();
      options.push({ format: rawFormat, url: match[2].trim() });
    }

    let logo = null;
    if (logoCol && logoCol !== '-') {
      const logoMatch = /\((https?:\/\/[^)]+)\)/.exec(logoCol);
      if (logoMatch) {
        logo = logoMatch[1].trim();
      }
    }

    const epgId = epgCol && epgCol !== '-' ? epgCol.trim() : null;

    rawStations.push({
      name,
      ambit: currentAmbit,
      logo,
      epgId,
      options,
    });
  }

  return finalizeStations(rawStations);
}

/**
 * Parsea `radio.json` oficial de TDTChannels extrayendo el país Spain.
 * @param {string} jsonText
 */
export function parseRadioJson(jsonText) {
  const data = JSON.parse(jsonText);
  if (!data || !Array.isArray(data.countries)) {
    throw new Error('Formato de radio.json no válido');
  }
  const spain = data.countries.find(
    (country) => country && typeof country.name === 'string' && country.name.toLowerCase() === 'spain'
  );
  if (!spain || !Array.isArray(spain.ambits)) {
    throw new Error('No se encontró la sección Spain en radio.json');
  }

  const rawStations = [];
  for (const ambit of spain.ambits) {
    if (!ambit || !Array.isArray(ambit.channels)) {
      continue;
    }
    const ambitName = typeof ambit.name === 'string' ? ambit.name : '';
    for (const channel of ambit.channels) {
      if (!channel || typeof channel !== 'object') {
        continue;
      }
      rawStations.push({
        name: channel.name,
        ambit: ambitName,
        logo: channel.logo || null,
        epgId: channel.epg_id || null,
        options: Array.isArray(channel.options) ? channel.options : [],
      });
    }
  }

  return finalizeStations(rawStations);
}

/**
 * Parsea `radio.m3u8` oficial de TDTChannels excluyendo emisoras internacionales.
 * @param {string} m3uText
 */
export function parseRadioM3u8(m3uText) {
  const lines = m3uText.split(/\r?\n/);
  const rawStations = [];
  let pendingMeta = null;

  const attrRegex = /([a-zA-Z0-9_-]+)="([^"]*)"/g;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    if (line.startsWith('#EXTINF:')) {
      const attrs = {};
      attrRegex.lastIndex = 0;
      let match;
      while ((match = attrRegex.exec(line)) !== null) {
        attrs[match[1]] = match[2];
      }
      const commaIdx = line.lastIndexOf(',');
      const displayName = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : '';
      pendingMeta = {
        name: attrs['tvg-name'] || displayName,
        logo: attrs['tvg-logo'] || null,
        epgId: attrs['tvg-id'] || null,
        group: attrs['group-title'] || '',
      };
      continue;
    }

    if (line.startsWith('#')) {
      continue;
    }

    if (pendingMeta) {
      const groupLower = pendingMeta.group.toLowerCase();
      if (!groupLower.includes('internacional')) {
        rawStations.push({
          name: pendingMeta.name,
          ambit: pendingMeta.group.replace(/^Radio_/i, ''),
          logo: pendingMeta.logo,
          epgId: pendingMeta.epgId,
          options: [{ url: line, format: '' }],
        });
      }
      pendingMeta = null;
    }
  }

  return finalizeStations(rawStations);
}

/**
 * Carga el catálogo de emisoras de España usando caché temporal y cascada de fuentes.
 * @param {{ forceRefresh?: boolean }} [options]
 * @returns {Promise<{ stations: Array<any>, sourceLabel: string, fromCache: boolean }>}
 */
export async function loadRadioCatalog({ forceRefresh = false } = {}) {
  if (!forceRefresh) {
    const cached = readCache(CATALOG_CACHE_KEY);
    if (cached && Array.isArray(cached.stations) && cached.stations.length > 0) {
      // Recalcular isMixedContent por si cambió el protocolo actual
      const stations = cached.stations.map((station) => ({
        ...station,
        options: Array.isArray(station.options)
          ? station.options.map((opt) => ({
              ...opt,
              isMixedContent: isMixedContentUrl(opt.url),
            }))
          : [],
      }));
      return {
        stations,
        sourceLabel: typeof cached.sourceLabel === 'string' ? cached.sourceLabel : 'Caché local',
        fromCache: true,
      };
    }
  }

  const errors = [];
  for (const source of CATALOG_SOURCES) {
    try {
      const body = await fetchTextWithTimeout(source.url);
      let stations = [];
      if (source.type === 'markdown') {
        stations = parseRadioMarkdown(body);
      } else if (source.type === 'json') {
        stations = parseRadioJson(body);
      } else if (source.type === 'm3u8') {
        stations = parseRadioM3u8(body);
      }
      if (stations.length > 0) {
        writeCache(
          CATALOG_CACHE_KEY,
          { stations, sourceLabel: source.label },
          CATALOG_TTL_MS
        );
        return {
          stations,
          sourceLabel: source.label,
          fromCache: false,
        };
      }
      errors.push(`${source.label}: catálogo vacío`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error de red';
      errors.push(`${source.label}: ${message}`);
    }
  }

  throw new Error(`No se pudo cargar el catálogo de emisoras (${errors.join(' | ')})`);
}
