import { EPG_REFRESH_UI_MS } from './config.js';
import { loadRadioCatalog } from './catalog.js';
import { getStationEpgNow, loadRadioEpg } from './epg.js';
import { FavoritesStore, getStationFavoriteKey } from './favorites.js';
import { RadioPlayer } from './player.js';
import { RadioUI } from './ui.js';

let epgIndex = new Map();
let epgAvailable = false;

const player = new RadioPlayer((state) => {
  ui.renderPlayerState(state, epgIndex);
  if (state.station) {
    const epgInfo = getStationEpgNow(epgIndex, state.station.epgId);
    player.updateMediaSession(epgInfo);
  }
});

const favorites = new FavoritesStore((updatedKeys) => {
  ui.setFavorites(updatedKeys);
});

const ui = new RadioUI({
  onSelectStation: (station) => {
    const current = player.getState();
    if (current.station && current.station.id === station.id) {
      player.togglePlayPause();
    } else {
      player.playStation(station, 0);
    }
  },
  onToggleFavorite: (station) => {
    const key = getStationFavoriteKey(station);
    if (!key) {
      return;
    }
    favorites.toggle(key);
    ui.setFavorites(favorites.getAll());
  },
  onTogglePlay: () => {
    player.togglePlayPause();
  },
  onSelectOption: (optionIndex) => {
    player.selectOption(optionIndex);
  },
  onVolumeChange: (volume) => {
    player.setVolume(volume);
  },
  onToggleMute: () => {
    player.toggleMute();
  },
  onRefreshCatalog: () => {
    bootstrap({ forceRefresh: true });
  },
});

ui.setFavorites(favorites.getAll());

/**
 * Carga catálogo y EPG en paralelo sin bloquear el listado principal.
 * @param {{ forceRefresh?: boolean }} [options]
 */
async function bootstrap({ forceRefresh = false } = {}) {
  ui.setRefreshLoading(true);
  if (!forceRefresh) {
    ui.setCatalogStatus('Cargando emisoras de radio de España…');
  }

  const catalogPromise = loadRadioCatalog({ forceRefresh });
  const epgPromise = loadRadioEpg({ forceRefresh });

  try {
    const { stations } = await catalogPromise;
    ui.setCatalogStatus('');
    ui.renderStations(stations, epgIndex);
    // Restaurar marcado activo si el usuario actualizó con una emisora en curso
    const currentState = player.getState();
    if (currentState.station) {
      ui.renderPlayerState(currentState, epgIndex);
    }
  } catch {
    ui.setCatalogStatus(
      'No se pudo cargar el listado oficial de emisoras. Comprueba tu conexión e inténtalo de nuevo.',
      { isError: true, showRetry: true }
    );
  } finally {
    ui.setRefreshLoading(false);
  }

  const epgResult = await epgPromise;
  epgIndex = epgResult.index;
  epgAvailable = epgResult.available;

  if (epgAvailable) {
    ui.setEpgNote('');
    ui.updateCardsEpg(epgIndex);
    const currentState = player.getState();
    if (currentState.station) {
      ui.updatePlayerEpg(currentState.station, epgIndex);
      player.updateMediaSession(getStationEpgNow(epgIndex, currentState.station.epgId));
    }
  } else {
    ui.setEpgNote(
      'Guía EPG no disponible en este navegador (el servidor remoto de TDTChannels restringe CORS).'
    );
  }
}

// Refrescar el cruce horario del EPG cada minuto mientras la pestaña esté abierta
window.setInterval(() => {
  if (!epgAvailable || epgIndex.size === 0) {
    return;
  }
  ui.updateCardsEpg(epgIndex);
  const currentState = player.getState();
  if (currentState.station) {
    ui.updatePlayerEpg(currentState.station, epgIndex);
    player.updateMediaSession(getStationEpgNow(epgIndex, currentState.station.epgId));
  }
}, EPG_REFRESH_UI_MS);

// Registrar Service Worker únicamente para el App Shell estático
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Registro silencioso si el entorno bloquea Service Workers
    });
  });
}

bootstrap();
