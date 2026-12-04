/**
 * Lee una entrada en caché desde localStorage verificando su TTL.
 * @template T
 * @param {string} key
 * @returns {T | null}
 */
export function readCache(key) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.timestamp !== 'number' ||
      typeof parsed.ttlMs !== 'number' ||
      !('data' in parsed)
    ) {
      return null;
    }
    if (Date.now() - parsed.timestamp > parsed.ttlMs) {
      window.localStorage.removeItem(key);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

/**
 * Guarda una entrada en caché con TTL en localStorage.
 * @param {string} key
 * @param {unknown} data
 * @param {number} ttlMs
 * @returns {boolean}
 */
export function writeCache(key, data, ttlMs) {
  try {
    const payload = JSON.stringify({
      timestamp: Date.now(),
      ttlMs,
      data,
    });
    window.localStorage.setItem(key, payload);
    return true;
  } catch {
    return false;
  }
}

/**
 * Elimina una clave de caché de localStorage.
 * @param {string} key
 */
export function removeCache(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignorar en entornos sin almacenamiento disponible
  }
}

/**
 * Lee una preferencia simple desde localStorage.
 * @template T
 * @param {string} key
 * @param {T} fallback
 * @returns {T}
 */
export function readPreference(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return fallback;
    }
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * Persiste una preferencia simple en localStorage.
 * @param {string} key
 * @param {unknown} value
 */
export function writePreference(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignorar errores de cuota o modo privado
  }
}
