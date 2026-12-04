import { getStationEpgNow } from './epg.js';
import { getStationFavoriteKey } from './favorites.js';
import {
  clearChildren,
  createEl,
  createSvgIcon,
  normalizeSearchText,
} from './security.js';

const STATUS_LABELS = Object.freeze({
  idle: 'Listo',
  loading: 'Conectando…',
  playing: 'En directo',
  paused: 'En pausa',
  error: 'Sin señal',
});

/**
 * Construye el logotipo de una emisora con fallback SVG nativo (sin innerHTML ni data:).
 * @param {string | null} logoUrl
 * @param {string} stationName
 * @param {string} containerClass
 * @returns {HTMLElement}
 */
function buildLogoElement(logoUrl, stationName, containerClass) {
  const wrap = createEl('span', { class: containerClass, 'aria-hidden': 'true' });

  const renderFallback = () => {
    clearChildren(wrap);
    wrap.append(createSvgIcon('radioFallback', 'logo-fallback-svg'));
  };

  if (!logoUrl) {
    renderFallback();
    return wrap;
  }

  const img = createEl('img', {
    class: 'station-logo-img',
    src: logoUrl,
    alt: '',
    width: '48',
    height: '48',
    loading: 'lazy',
    decoding: 'async',
    referrerpolicy: 'no-referrer',
  });
  img.title = stationName;
  img.addEventListener('error', renderFallback, { once: true });
  wrap.append(img);
  return wrap;
}

/**
 * Gestiona el DOM de la aplicación de forma segura (sin innerHTML).
 */
export class RadioUI {
  /**
   * @param {{
   *   onSelectStation: (station: any) => void,
   *   onToggleFavorite: (station: any) => void,
   *   onTogglePlay: () => void,
   *   onSelectOption: (index: number) => void,
   *   onVolumeChange: (volume: number) => void,
   *   onToggleMute: () => void,
   *   onRefreshCatalog: () => void,
   * }} handlers
   */
  constructor(handlers) {
    this.handlers = handlers;

    this.searchInput = /** @type {HTMLInputElement} */ (document.getElementById('search-input'));
    this.searchClearBtn = /** @type {HTMLButtonElement} */ (document.getElementById('search-clear'));
    this.favoritesFilterBtn = /** @type {HTMLButtonElement} */ (
      document.getElementById('favorites-filter')
    );
    this.stationCountEl = /** @type {HTMLElement} */ (document.getElementById('station-count'));
    this.statusBannerEl = /** @type {HTMLElement} */ (document.getElementById('catalog-status'));
    this.stationListEl = /** @type {HTMLElement} */ (document.getElementById('station-list'));
    this.emptyStateEl = /** @type {HTMLElement} */ (document.getElementById('empty-state'));
    this.refreshBtn = /** @type {HTMLButtonElement} */ (document.getElementById('refresh-catalog'));
    this.epgNoteEl = /** @type {HTMLElement} */ (document.getElementById('epg-note'));

    // Barra inferior Now Playing
    this.playerBarEl = /** @type {HTMLElement} */ (document.getElementById('player-bar'));
    this.playerLogoSlot = /** @type {HTMLElement} */ (document.getElementById('player-logo-slot'));
    this.playerNameEl = /** @type {HTMLElement} */ (document.getElementById('player-station-name'));
    this.playerStatePill = /** @type {HTMLElement} */ (document.getElementById('player-state-pill'));
    this.playerEpgCurrentEl = /** @type {HTMLElement} */ (document.getElementById('player-epg-current'));
    this.playerEpgNextEl = /** @type {HTMLElement} */ (document.getElementById('player-epg-next'));
    this.playerErrorEl = /** @type {HTMLElement} */ (document.getElementById('player-error'));
    this.playerFavoriteBtn = /** @type {HTMLButtonElement} */ (
      document.getElementById('player-favorite-toggle')
    );
    this.playToggleBtn = /** @type {HTMLButtonElement} */ (document.getElementById('player-play-toggle'));
    this.sourceWrapEl = /** @type {HTMLElement} */ (document.getElementById('player-source-wrap'));
    this.sourceSelectEl = /** @type {HTMLSelectElement} */ (document.getElementById('player-source-select'));
    this.muteToggleBtn = /** @type {HTMLButtonElement} */ (document.getElementById('player-mute-toggle'));
    this.volumeSliderEl = /** @type {HTMLInputElement} */ (document.getElementById('player-volume'));

    // Botón flotante volver arriba
    this.scrollTopBtn = /** @type {HTMLButtonElement} */ (document.getElementById('scroll-top-btn'));

    /** @type {Array<any>} */
    this.stations = [];
    /**
     * @type {Map<string, {
     *   item: HTMLElement,
     *   card: HTMLElement,
     *   playBtn: HTMLButtonElement,
     *   favBtn: HTMLButtonElement,
     *   epgEl: HTMLElement,
     *   station: any,
     *   favoriteKey: string
     * }>}
     */
    this.cardRefs = new Map();
    /** @type {Set<string>} */
    this.favoriteKeys = new Set();
    this.favoritesOnly = false;
    this.favoritesFilterLabelEl = null;
    this.activeStationId = null;
    this.currentPlayerStation = null;
    this.lastRenderedPlayerStationId = null;

    this.initStaticIcons();
    this.bindEvents();
  }

  initStaticIcons() {
    clearChildren(this.searchClearBtn);
    this.searchClearBtn.append(createSvgIcon('close', 'icon-sm'));

    clearChildren(this.favoritesFilterBtn);
    this.favoritesFilterLabelEl = createEl('span', {}, 'Favoritas (0)');
    this.favoritesFilterBtn.append(
      createSvgIcon('star', 'icon-sm icon-star'),
      this.favoritesFilterLabelEl
    );

    clearChildren(this.playerFavoriteBtn);
    this.playerFavoriteBtn.append(createSvgIcon('star', 'icon-sm icon-star'));

    clearChildren(this.refreshBtn);
    this.refreshBtn.append(
      createSvgIcon('refresh', 'icon-sm'),
      createEl('span', {}, 'Actualizar')
    );

    clearChildren(this.scrollTopBtn);
    this.scrollTopBtn.append(createSvgIcon('arrowUp', 'icon-md'));

    this.renderPlayIcon(false);
    this.renderVolumeIcon(false, 0.85);
    this.updateFavoritesFilterUi();
    this.syncPlayerFavoriteButton();
  }

  bindEvents() {
    this.searchInput.addEventListener('input', () => {
      this.applySearchFilter();
    });

    this.searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.searchInput.value) {
        this.searchInput.value = '';
        this.applySearchFilter();
      }
    });

    this.searchClearBtn.addEventListener('click', () => {
      this.searchInput.value = '';
      this.applySearchFilter();
      this.searchInput.focus();
    });

    this.favoritesFilterBtn.addEventListener('click', () => {
      this.setFavoritesFilter(!this.favoritesOnly);
    });

    this.refreshBtn.addEventListener('click', () => {
      this.handlers.onRefreshCatalog();
    });

    this.playerFavoriteBtn.addEventListener('click', () => {
      if (this.currentPlayerStation) {
        this.handlers.onToggleFavorite(this.currentPlayerStation);
      }
    });

    this.playToggleBtn.addEventListener('click', () => {
      this.handlers.onTogglePlay();
    });

    this.sourceSelectEl.addEventListener('change', () => {
      const idx = Number.parseInt(this.sourceSelectEl.value, 10);
      if (Number.isInteger(idx)) {
        this.handlers.onSelectOption(idx);
      }
    });

    this.muteToggleBtn.addEventListener('click', () => {
      this.handlers.onToggleMute();
    });

    this.volumeSliderEl.addEventListener('input', () => {
      this.handlers.onVolumeChange(Number(this.volumeSliderEl.value));
    });

    this.scrollTopBtn.addEventListener('click', () => {
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({
        top: 0,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    });

    const toggleScrollTop = () => {
      const visible = window.scrollY > 380;
      this.scrollTopBtn.hidden = !visible;
    };
    window.addEventListener('scroll', toggleScrollTop, { passive: true });
    toggleScrollTop();
  }

  /**
   * Muestra un estado de carga o error general del catálogo.
   * @param {string} message
   * @param {{ isError?: boolean, showRetry?: boolean }} [options]
   */
  setCatalogStatus(message, { isError = false, showRetry = false } = {}) {
    clearChildren(this.statusBannerEl);
    if (!message) {
      this.statusBannerEl.hidden = true;
      return;
    }
    this.statusBannerEl.hidden = false;
    this.statusBannerEl.classList.toggle('is-error', isError);
    this.statusBannerEl.append(createEl('span', {}, message));

    if (showRetry) {
      const retryBtn = createEl('button', { type: 'button', class: 'btn-retry' }, 'Reintentar');
      retryBtn.addEventListener('click', () => this.handlers.onRefreshCatalog());
      this.statusBannerEl.append(retryBtn);
    }
  }

  setRefreshLoading(isLoading) {
    this.refreshBtn.disabled = isLoading;
    this.refreshBtn.classList.toggle('is-spinning', isLoading);
  }

  setEpgNote(message) {
    if (!message) {
      this.epgNoteEl.hidden = true;
      this.epgNoteEl.textContent = '';
      return;
    }
    this.epgNoteEl.textContent = message;
    this.epgNoteEl.hidden = false;
  }

  /**
   * Actualiza atributos accesibles de un botón de favorito.
   * @param {HTMLButtonElement} button
   * @param {string} stationName
   * @param {boolean} isFavorite
   */
  updateFavoriteButtonState(button, stationName, isFavorite) {
    const label = isFavorite
      ? `Quitar ${stationName} de favoritas`
      : `Añadir ${stationName} a favoritas`;
    button.setAttribute('aria-pressed', isFavorite ? 'true' : 'false');
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  /**
   * Cuenta cuántas favoritas están disponibles en el catálogo cargado.
   * @returns {number}
   */
  getAvailableFavoritesCount() {
    if (this.stations.length === 0) {
      return this.favoriteKeys.size;
    }
    let count = 0;
    for (const ref of this.cardRefs.values()) {
      if (ref.favoriteKey && this.favoriteKeys.has(ref.favoriteKey)) {
        count += 1;
      }
    }
    return count;
  }

  /**
   * Actualiza etiqueta y estado accesible del filtro rápido "Solo favoritas".
   */
  updateFavoritesFilterUi() {
    const favCount = this.getAvailableFavoritesCount();
    this.favoritesFilterBtn.setAttribute('aria-pressed', this.favoritesOnly ? 'true' : 'false');
    if (this.favoritesFilterLabelEl) {
      this.favoritesFilterLabelEl.textContent = `Favoritas (${favCount})`;
    }
    const ariaLabel = this.favoritesOnly
      ? `Mostrando solo emisoras favoritas (${favCount}). Pulsa para ver todas`
      : `Mostrar solo emisoras favoritas (${favCount})`;
    this.favoritesFilterBtn.setAttribute('aria-label', ariaLabel);
    this.favoritesFilterBtn.title = this.favoritesOnly
      ? 'Mostrar todas las emisoras'
      : 'Mostrar solo favoritas';
  }

  /**
   * Activa o desactiva el filtro rápido de emisoras favoritas.
   * @param {boolean} active
   */
  setFavoritesFilter(active) {
    this.favoritesOnly = Boolean(active);
    this.updateFavoritesFilterUi();
    this.applySearchFilter();
  }

  /**
   * Sincroniza el botón de favorito de la barra inferior Now Playing.
   */
  syncPlayerFavoriteButton() {
    if (!this.currentPlayerStation) {
      this.playerFavoriteBtn.setAttribute('aria-pressed', 'false');
      this.playerFavoriteBtn.setAttribute('aria-label', 'Añadir emisora actual a favoritas');
      this.playerFavoriteBtn.title = 'Añadir a favoritas';
      return;
    }
    const favKey = getStationFavoriteKey(this.currentPlayerStation);
    const isFav = Boolean(favKey) && this.favoriteKeys.has(favKey);
    this.updateFavoriteButtonState(
      this.playerFavoriteBtn,
      this.currentPlayerStation.name,
      isFav
    );
  }

  /**
   * Sincroniza el estado de favoritos entre tarjetas, reproductor, contador y filtro.
   * @param {Iterable<string>} favoriteKeys
   */
  setFavorites(favoriteKeys) {
    this.favoriteKeys = new Set(favoriteKeys);

    for (const ref of this.cardRefs.values()) {
      const isFav = Boolean(ref.favoriteKey) && this.favoriteKeys.has(ref.favoriteKey);
      this.updateFavoriteButtonState(ref.favBtn, ref.station.name, isFav);
    }

    this.syncPlayerFavoriteButton();
    this.updateFavoritesFilterUi();
    this.applySearchFilter();
  }

  /**
   * Renderiza todas las emisoras ordenadas alfabéticamente usando DocumentFragment.
   * @param {Array<any>} stations
   * @param {Map<string, Array<any>>} epgIndex
   */
  renderStations(stations, epgIndex) {
    this.stations = stations;
    this.cardRefs.clear();
    clearChildren(this.stationListEl);

    const fragment = document.createDocumentFragment();

    for (const station of stations) {
      const favoriteKey = getStationFavoriteKey(station);
      const isFavorite = Boolean(favoriteKey) && this.favoriteKeys.has(favoriteKey);

      const li = createEl('li', { class: 'station-item' });
      const card = createEl('div', { class: 'station-card' });

      const playBtn = /** @type {HTMLButtonElement} */ (
        createEl('button', {
          type: 'button',
          class: 'station-play-btn',
          'aria-pressed': 'false',
        })
      );

      const logoEl = buildLogoElement(station.logo, station.name, 'station-logo');
      const infoEl = createEl('span', { class: 'station-info' });
      const nameEl = createEl('span', { class: 'station-name' }, station.name);
      const epgEl = createEl('span', { class: 'station-epg', hidden: true });
      const badgeEl = createEl('span', { class: 'station-live-bars', 'aria-hidden': 'true' });
      badgeEl.append(
        createEl('span', { class: 'bar' }),
        createEl('span', { class: 'bar' }),
        createEl('span', { class: 'bar' })
      );

      infoEl.append(nameEl, epgEl);
      playBtn.append(logoEl, infoEl, badgeEl);
      playBtn.addEventListener('click', () => {
        this.handlers.onSelectStation(station);
      });

      const favBtn = /** @type {HTMLButtonElement} */ (
        createEl('button', {
          type: 'button',
          class: 'btn-favorite station-fav-btn',
          'aria-pressed': 'false',
        })
      );
      favBtn.append(createSvgIcon('star', 'icon-sm icon-star'));
      this.updateFavoriteButtonState(favBtn, station.name, isFavorite);
      favBtn.addEventListener('click', () => {
        this.handlers.onToggleFavorite(station);
      });

      card.append(playBtn, favBtn);
      li.append(card);
      fragment.append(li);

      this.cardRefs.set(station.id, {
        item: li,
        card,
        playBtn,
        favBtn,
        epgEl,
        station,
        favoriteKey,
      });
    }

    this.stationListEl.append(fragment);
    this.updateCardsEpg(epgIndex);
    this.updateFavoritesFilterUi();
    this.applySearchFilter();
  }

  /**
   * Actualiza los subtítulos EPG de las tarjetas sin reconstruir el listado.
   * @param {Map<string, Array<any>>} epgIndex
   */
  updateCardsEpg(epgIndex) {
    const nowSec = Math.floor(Date.now() / 1000);
    for (const ref of this.cardRefs.values()) {
      const { current } = getStationEpgNow(epgIndex, ref.station.epgId, nowSec);
      if (current) {
        ref.epgEl.textContent = current.title;
        ref.epgEl.hidden = false;
      } else {
        ref.epgEl.textContent = '';
        ref.epgEl.hidden = true;
      }
    }
  }

  /**
   * Construye el estado vacío contextual usando exclusivamente createEl y textContent.
   * @param {{ favoriteTotal: number, hasQuery: boolean }} context
   */
  renderEmptyState({ favoriteTotal, hasQuery }) {
    clearChildren(this.emptyStateEl);

    if (this.favoritesOnly && favoriteTotal === 0) {
      const actionBtn = createEl(
        'button',
        { type: 'button', class: 'btn-ghost empty-state-action' },
        'Ver todas las emisoras'
      );
      actionBtn.addEventListener('click', () => {
        this.setFavoritesFilter(false);
      });

      this.emptyStateEl.append(
        createSvgIcon('star', 'empty-state-icon'),
        createEl('p', { class: 'empty-state-title' }, 'Aún no tienes emisoras favoritas.'),
        createEl(
          'p',
          { class: 'empty-state-hint' },
          'Pulsa el icono de estrella en cualquier emisora o en el reproductor para guardarla aquí.'
        ),
        actionBtn
      );
      return;
    }

    if (this.favoritesOnly && hasQuery) {
      const actionBtn = createEl(
        'button',
        { type: 'button', class: 'btn-ghost empty-state-action' },
        'Buscar en todas las emisoras'
      );
      actionBtn.addEventListener('click', () => {
        this.setFavoritesFilter(false);
      });

      this.emptyStateEl.append(
        createEl(
          'p',
          { class: 'empty-state-title' },
          'Ninguna de tus emisoras favoritas coincide con tu búsqueda.'
        ),
        createEl(
          'p',
          { class: 'empty-state-hint' },
          'Prueba con otro término o amplía la búsqueda al listado completo.'
        ),
        actionBtn
      );
      return;
    }

    this.emptyStateEl.append(
      createEl(
        'p',
        { class: 'empty-state-title' },
        'No se encontraron emisoras que coincidan con tu búsqueda.'
      )
    );
  }

  /**
   * Filtra emisoras en tiempo real combinando texto y "Solo favoritas".
   */
  applySearchFilter() {
    const rawQuery = this.searchInput.value;
    const query = normalizeSearchText(rawQuery);
    this.searchClearBtn.hidden = rawQuery.length === 0;

    let visibleCount = 0;
    let favoriteTotal = 0;
    for (const ref of this.cardRefs.values()) {
      const isFav = Boolean(ref.favoriteKey) && this.favoriteKeys.has(ref.favoriteKey);
      if (isFav) {
        favoriteTotal += 1;
      }
      const matchesFav = !this.favoritesOnly || isFav;
      const matchesQuery = !query || ref.station.searchKey.includes(query);
      const matches = matchesFav && matchesQuery;
      ref.item.hidden = !matches;
      if (matches) {
        visibleCount += 1;
      }
    }

    const total = this.stations.length;
    if (total === 0) {
      this.stationCountEl.textContent = '';
    } else if (this.favoritesOnly && query) {
      this.stationCountEl.textContent = `${visibleCount} de ${favoriteTotal} favoritas`;
    } else if (this.favoritesOnly) {
      this.stationCountEl.textContent = `${favoriteTotal} ${
        favoriteTotal === 1 ? 'favorita' : 'favoritas'
      }`;
    } else if (query) {
      this.stationCountEl.textContent = `${visibleCount} de ${total} emisoras`;
    } else {
      this.stationCountEl.textContent = `${total} emisoras`;
    }

    if (total === 0 || visibleCount > 0) {
      this.emptyStateEl.hidden = true;
      clearChildren(this.emptyStateEl);
    } else {
      this.renderEmptyState({ favoriteTotal, hasQuery: Boolean(query) });
      this.emptyStateEl.hidden = false;
    }
  }

  renderPlayIcon(isPlayingOrLoading) {
    clearChildren(this.playToggleBtn);
    this.playToggleBtn.append(
      createSvgIcon(isPlayingOrLoading ? 'pause' : 'play', 'icon-md')
    );
    this.playToggleBtn.setAttribute(
      'aria-label',
      isPlayingOrLoading ? 'Pausar emisión' : 'Reproducir emisión'
    );
    this.playToggleBtn.title = isPlayingOrLoading ? 'Pausar' : 'Reproducir';
  }

  renderVolumeIcon(muted, volume) {
    const isSilent = muted || volume === 0;
    clearChildren(this.muteToggleBtn);
    this.muteToggleBtn.append(createSvgIcon(isSilent ? 'mute' : 'volume', 'icon-sm'));
    this.muteToggleBtn.setAttribute(
      'aria-label',
      isSilent ? 'Activar sonido' : 'Silenciar'
    );
    this.muteToggleBtn.title = isSilent ? 'Activar sonido' : 'Silenciar';
  }

  /**
   * Sincroniza la barra Now Playing y el estado activo de las tarjetas.
   * @param {any} playerState
   * @param {Map<string, Array<any>>} epgIndex
   */
  renderPlayerState(playerState, epgIndex) {
    const { station, optionIndex, status, errorMessage, volume, muted } = playerState;

    // Actualizar tarjeta activa previa y actual
    if (this.activeStationId && this.activeStationId !== station?.id) {
      const prevRef = this.cardRefs.get(this.activeStationId);
      if (prevRef) {
        prevRef.card.classList.remove('is-active', 'is-playing');
        prevRef.playBtn.setAttribute('aria-pressed', 'false');
      }
    }

    if (!station) {
      this.activeStationId = null;
      this.currentPlayerStation = null;
      this.syncPlayerFavoriteButton();
      this.playerBarEl.hidden = true;
      document.body.classList.remove('has-player');
      return;
    }

    this.activeStationId = station.id;
    this.currentPlayerStation = station;
    const currentRef = this.cardRefs.get(station.id);
    if (currentRef) {
      currentRef.card.classList.add('is-active');
      currentRef.card.classList.toggle('is-playing', status === 'playing');
      currentRef.playBtn.setAttribute('aria-pressed', 'true');
    }

    this.syncPlayerFavoriteButton();
    this.playerBarEl.hidden = false;
    document.body.classList.add('has-player');

    // Solo regenerar logo y opciones del selector si cambió la emisora activa
    if (this.lastRenderedPlayerStationId !== station.id) {
      this.lastRenderedPlayerStationId = station.id;
      clearChildren(this.playerLogoSlot);
      this.playerLogoSlot.append(
        buildLogoElement(station.logo, station.name, 'player-logo')
      );
      this.playerNameEl.textContent = station.name;

      clearChildren(this.sourceSelectEl);
      if (station.options.length > 1) {
        station.options.forEach((opt, idx) => {
          const optionEl = createEl('option', { value: String(idx) }, opt.label);
          this.sourceSelectEl.append(optionEl);
        });
        this.sourceWrapEl.hidden = false;
      } else {
        this.sourceWrapEl.hidden = true;
      }
    }

    if (station.options.length > 1) {
      this.sourceSelectEl.value = String(optionIndex);
    }

    // Estado visual
    this.playerStatePill.textContent = STATUS_LABELS[status] || '';
    this.playerStatePill.dataset.state = status;

    // EPG en barra Now Playing
    this.updatePlayerEpg(station, epgIndex);

    // Aviso claro si falla el stream
    if (errorMessage) {
      this.playerErrorEl.textContent = errorMessage;
      this.playerErrorEl.hidden = false;
    } else {
      this.playerErrorEl.textContent = '';
      this.playerErrorEl.hidden = true;
    }

    this.renderPlayIcon(status === 'playing' || status === 'loading');
    this.renderVolumeIcon(muted, volume);
    this.volumeSliderEl.value = String(muted ? 0 : volume);
  }

  /**
   * Actualiza la información EPG de la emisora activa en la barra Now Playing.
   * @param {any} station
   * @param {Map<string, Array<any>>} epgIndex
   */
  updatePlayerEpg(station, epgIndex) {
    if (!station) {
      return;
    }
    const { current, next } = getStationEpgNow(epgIndex, station.epgId);
    if (current) {
      this.playerEpgCurrentEl.textContent = `${current.title} (${current.range})`;
      this.playerEpgCurrentEl.hidden = false;
    } else {
      this.playerEpgCurrentEl.textContent = '';
      this.playerEpgCurrentEl.hidden = true;
    }

    if (next) {
      this.playerEpgNextEl.textContent = `Siguiente: ${next.title} (${next.range})`;
      this.playerEpgNextEl.hidden = false;
    } else {
      this.playerEpgNextEl.textContent = '';
      this.playerEpgNextEl.hidden = true;
    }
  }
}
