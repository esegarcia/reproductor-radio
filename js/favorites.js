import { FAVORITES_STORAGE_KEY } from './config.js';
import { normalizeSearchText, sanitizeText } from './security.js';

const MAX_FAVORITES = 2000;
const MAX_KEY_LENGTH = 120;

/**
 * Normaliza y limpia una clave de emisora para uso seguro en favoritos.
 * @param {unknown} rawKey
 * @returns {string}
 */
export function normalizeFavoriteKey(rawKey) {
  if (typeof rawKey !== 'string') {
    return '';
  }
  const withoutControl = rawKey.replace(/[\u0000-\u001f\u007f]/g, ' ');
  const cleaned = sanitizeText(withoutControl, MAX_KEY_LENGTH);
  return normalizeSearchText(cleaned);
}

/**
 * Obtiene la clave única y estable de una emisora (`station.searchKey`).
 * @param {any} station
 * @returns {string}
 */
export function getStationFavoriteKey(station) {
  if (!station || typeof station !== 'object') {
    return '';
  }
  return normalizeFavoriteKey(station.searchKey || station.name || '');
}

/**
 * Valida que el valor leído sea un array de strings limpios y devuelve un Set deduplicado.
 * @param {unknown} rawValue
 * @returns {Set<string>}
 */
export function sanitizeFavoriteKeys(rawValue) {
  const result = new Set();
  if (!Array.isArray(rawValue)) {
    return result;
  }

  for (const item of rawValue) {
    if (result.size >= MAX_FAVORITES) {
      break;
    }
    if (typeof item !== 'string') {
      continue;
    }
    const key = normalizeFavoriteKey(item);
    if (key) {
      result.add(key);
    }
  }

  return result;
}

/**
 * Lee y valida la lista de emisoras favoritas desde localStorage.
 * @returns {Set<string>}
 */
export function loadFavorites() {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) {
      return new Set();
    }
    const parsed = JSON.parse(raw);
    return sanitizeFavoriteKeys(parsed);
  } catch {
    return new Set();
  }
}

/**
 * Persiste el conjunto de claves favoritas en localStorage como array JSON.
 * @param {Iterable<string>} favoriteKeys
 * @returns {boolean}
 */
export function saveFavorites(favoriteKeys) {
  try {
    const cleaned = Array.from(sanitizeFavoriteKeys(Array.from(favoriteKeys)));
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(cleaned));
    return true;
  } catch {
    return false;
  }
}

/**
 * Almacén en memoria sincronizado con localStorage para las emisoras favoritas.
 */
export class FavoritesStore {
  /**
   * @param {((keys: Set<string>) => void) | null} [onExternalChange]
   */
  constructor(onExternalChange = null) {
    this.onExternalChange = typeof onExternalChange === 'function' ? onExternalChange : null;
    /** @type {Set<string>} */
    this.keys = loadFavorites();

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('storage', (event) => {
        if (event.key === FAVORITES_STORAGE_KEY || event.key === null) {
          this.keys = loadFavorites();
          if (this.onExternalChange) {
            this.onExternalChange(this.getAll());
          }
        }
      });
    }
  }

  /**
   * @param {string} key
   * @returns {boolean}
   */
  has(key) {
    const normalized = normalizeFavoriteKey(key);
    return Boolean(normalized) && this.keys.has(normalized);
  }

  /**
   * Alterna una emisora en favoritos y persiste el nuevo estado.
   * @param {string} key
   * @returns {boolean} Nuevo estado (true si queda marcada como favorita)
   */
  toggle(key) {
    const normalized = normalizeFavoriteKey(key);
    if (!normalized) {
      return false;
    }

    if (this.keys.has(normalized)) {
      this.keys.delete(normalized);
    } else if (this.keys.size < MAX_FAVORITES) {
      this.keys.add(normalized);
    }

    saveFavorites(this.keys);
    return this.keys.has(normalized);
  }

  /**
   * Devuelve una copia defensiva del conjunto actual de claves favoritas.
   * @returns {Set<string>}
   */
  getAll() {
    return new Set(this.keys);
  }

  /**
   * @returns {number}
   */
  get size() {
    return this.keys.size;
  }
}
