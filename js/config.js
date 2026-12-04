export const CATALOG_SOURCES = Object.freeze([
  Object.freeze({
    type: 'markdown',
    label: 'TDTChannels (GitHub RADIO.md)',
    url: 'https://raw.githubusercontent.com/LaQuay/TDTChannels/master/RADIO.md',
  }),
  Object.freeze({
    type: 'json',
    label: 'TDTChannels (radio.json)',
    url: 'https://www.tdtchannels.com/lists/radio.json',
  }),
  Object.freeze({
    type: 'm3u8',
    label: 'TDTChannels (radio.m3u8)',
    url: 'https://www.tdtchannels.com/lists/radio.m3u8',
  }),
]);

export const EPG_URL = 'https://www.tdtchannels.com/epg/RADIO.json';

export const CATALOG_CACHE_KEY = 'rr_catalog_v1';
export const CATALOG_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas

export const EPG_CACHE_KEY = 'rr_epg_v1';
export const EPG_TTL_MS = 15 * 60 * 1000; // 15 minutos

export const VOLUME_STORAGE_KEY = 'rr_volume_v1';
export const FAVORITES_STORAGE_KEY = 'reproductor_radio_favorites_v1';
export const FETCH_TIMEOUT_MS = 12000;
export const EPG_REFRESH_UI_MS = 60 * 1000; // 1 minuto
