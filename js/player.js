import { VOLUME_STORAGE_KEY } from './config.js';
import { readPreference, writePreference } from './cache.js';
import { sanitizeUrl } from './security.js';

/**
 * Motor de reproducción de audio en directo basado en HTML5 <audio> y hls.js local.
 */
export class RadioPlayer {
  /**
   * @param {(state: any) => void} onStateChange
   */
  constructor(onStateChange) {
    this.onStateChange = onStateChange;
    this.audio = document.createElement('audio');
    this.audio.preload = 'none';
    this.audio.setAttribute('playsinline', '');

    this.hls = null;
    this.station = null;
    this.optionIndex = 0;
    this.status = 'idle'; // 'idle' | 'loading' | 'playing' | 'paused' | 'error'
    this.errorMessage = '';
    this.mediaErrorRecovered = false;
    this.playbackToken = 0;

    const savedAudio = readPreference(VOLUME_STORAGE_KEY, { volume: 0.85, muted: false });
    const safeVolume =
      typeof savedAudio?.volume === 'number' && savedAudio.volume >= 0 && savedAudio.volume <= 1
        ? savedAudio.volume
        : 0.85;
    this.audio.volume = safeVolume;
    this.audio.muted = Boolean(savedAudio?.muted);

    this.bindAudioEvents();
    this.bindMediaSessionHandlers();
  }

  bindAudioEvents() {
    this.audio.addEventListener('playing', () => {
      this.status = 'playing';
      this.errorMessage = '';
      this.emitState();
    });

    this.audio.addEventListener('waiting', () => {
      if (this.station && this.status !== 'paused' && this.status !== 'error') {
        this.status = 'loading';
        this.emitState();
      }
    });

    this.audio.addEventListener('pause', () => {
      if (this.station && this.status !== 'error' && this.status !== 'loading') {
        this.status = 'paused';
        this.emitState();
      }
    });

    this.audio.addEventListener('error', () => {
      if (!this.station || this.hls) {
        return;
      }
      this.handleStreamFailure();
    });

    this.audio.addEventListener('volumechange', () => {
      writePreference(VOLUME_STORAGE_KEY, {
        volume: this.audio.volume,
        muted: this.audio.muted,
      });
      this.emitState();
    });
  }

  bindMediaSessionHandlers() {
    if (!('mediaSession' in navigator)) {
      return;
    }
    try {
      navigator.mediaSession.setActionHandler('play', () => {
        if (this.station) {
          this.togglePlayPause();
        }
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (this.station && this.status === 'playing') {
          this.pause();
        }
      });
      navigator.mediaSession.setActionHandler('stop', () => {
        this.pause();
      });
    } catch {
      // Algunos navegadores no soportan todas las acciones de Media Session
    }
  }

  /**
   * Actualiza los metadatos de Media Session para notificaciones y pantalla bloqueada.
   * @param {{ current?: { title: string } | null } | null} epgInfo
   */
  updateMediaSession(epgInfo = null) {
    if (!('mediaSession' in navigator) || typeof window.MediaMetadata !== 'function') {
      return;
    }
    if (!this.station) {
      return;
    }
    try {
      const artist = epgInfo?.current?.title || this.station.ambit || 'Radio en directo';
      const artwork = this.station.logo
        ? [{ src: this.station.logo, sizes: '200x200' }]
        : [];
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: this.station.name,
        artist,
        album: 'reproductor-radio',
        artwork,
      });
      navigator.mediaSession.playbackState =
        this.status === 'playing' ? 'playing' : 'paused';
    } catch {
      // Ignorar si el navegador restringe MediaMetadata
    }
  }

  destroyHls() {
    if (this.hls) {
      try {
        this.hls.destroy();
      } catch {
        // Ignorar errores de limpieza interna
      }
      this.hls = null;
    }
  }

  resetAudioElement() {
    this.destroyHls();
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
  }

  /**
   * Inicia la reproducción de una emisora con la opción de stream indicada.
   * @param {any} station
   * @param {number} [optionIndex]
   */
  playStation(station, optionIndex = 0) {
    if (!station || !Array.isArray(station.options) || station.options.length === 0) {
      return;
    }

    const boundedIndex =
      optionIndex >= 0 && optionIndex < station.options.length ? optionIndex : 0;
    const option = station.options[boundedIndex];
    const safeUrl = sanitizeUrl(option?.url, { httpsOnly: false });

    this.playbackToken += 1;
    const token = this.playbackToken;

    this.station = station;
    this.optionIndex = boundedIndex;
    this.errorMessage = '';
    this.mediaErrorRecovered = false;
    this.resetAudioElement();

    if (!safeUrl) {
      this.status = 'error';
      this.errorMessage = 'La URL de emisión no es válida.';
      this.emitState();
      return;
    }

    this.status = 'loading';
    this.emitState();

    const isHlsStream = option.format === 'm3u8';
    const HlsCtor = window.Hls;
    const canUseHlsJs = isHlsStream && typeof HlsCtor === 'function' && HlsCtor.isSupported();
    const canUseNativeHls =
      isHlsStream && Boolean(this.audio.canPlayType('application/vnd.apple.mpegurl'));

    if (canUseHlsJs) {
      // enableWorker: false mantiene CSP worker-src 'self' estricto sin workers blob:
      const hls = new HlsCtor({
        enableWorker: false,
        lowLatencyMode: false,
        backBufferLength: 30,
        maxBufferLength: 20,
      });
      this.hls = hls;

      hls.on(HlsCtor.Events.MANIFEST_PARSED, () => {
        if (token !== this.playbackToken) {
          return;
        }
        this.attemptPlay(token);
      });

      hls.on(HlsCtor.Events.ERROR, (_event, data) => {
        if (token !== this.playbackToken || !data || !data.fatal) {
          return;
        }
        if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR && !this.mediaErrorRecovered) {
          this.mediaErrorRecovered = true;
          hls.recoverMediaError();
          return;
        }
        this.destroyHls();
        this.handleStreamFailure();
      });

      hls.loadSource(safeUrl);
      hls.attachMedia(this.audio);
      return;
    }

    if (isHlsStream && !canUseNativeHls) {
      this.status = 'error';
      this.errorMessage =
        'Este navegador no puede reproducir emisiones HLS (.m3u8) sin hls.js.';
      this.emitState();
      return;
    }

    this.audio.src = safeUrl;
    this.audio.load();
    this.attemptPlay(token);
  }

  /**
   * Intenta iniciar la reproducción capturando bloqueos de autoplay o errores de red.
   * @param {number} token
   */
  attemptPlay(token) {
    const playPromise = this.audio.play();
    if (!playPromise || typeof playPromise.catch !== 'function') {
      return;
    }
    playPromise.catch((err) => {
      if (token !== this.playbackToken) {
        return;
      }
      if (err && err.name === 'AbortError') {
        return;
      }
      if (err && err.name === 'NotAllowedError') {
        this.status = 'paused';
        this.errorMessage = 'Pulsa Reproducir para iniciar el audio.';
        this.emitState();
        return;
      }
      this.handleStreamFailure();
    });
  }

  handleStreamFailure() {
    const option = this.station?.options?.[this.optionIndex];
    const hasAlternatives = (this.station?.options?.length || 0) > 1;
    let message = 'No se pudo conectar con esta emisión.';

    if (option?.isMixedContent) {
      message =
        'Emisión HTTP bloqueada por el navegador en una página HTTPS (contenido mixto).';
    }

    if (hasAlternatives) {
      message += ' Prueba a elegir otra fuente en el selector.';
    }

    this.status = 'error';
    this.errorMessage = message;
    this.emitState();
  }

  pause() {
    if (!this.station) {
      return;
    }
    this.audio.pause();
    this.status = 'paused';
    this.emitState();
  }

  togglePlayPause() {
    if (!this.station) {
      return;
    }
    if (this.status === 'playing' || this.status === 'loading') {
      this.pause();
      return;
    }
    // Al reanudar radio en directo, reconectar al punto actual evita audio retrasado
    this.playStation(this.station, this.optionIndex);
  }

  selectOption(index) {
    if (!this.station) {
      return;
    }
    this.playStation(this.station, index);
  }

  setVolume(value) {
    const clamped = Math.max(0, Math.min(1, Number(value)));
    if (!Number.isFinite(clamped)) {
      return;
    }
    this.audio.volume = clamped;
    if (clamped > 0 && this.audio.muted) {
      this.audio.muted = false;
    }
  }

  toggleMute() {
    this.audio.muted = !this.audio.muted;
  }

  getState() {
    return {
      station: this.station,
      optionIndex: this.optionIndex,
      status: this.status,
      errorMessage: this.errorMessage,
      volume: this.audio.volume,
      muted: this.audio.muted,
    };
  }

  emitState() {
    this.onStateChange(this.getState());
  }
}
