/**
 * Escáner de códigos QR compatible con Android Chrome y iPhone Safari / PWA.
 * Usa BarcodeDetector nativo cuando está disponible y jsQR (local) como motor
 * confiable universal en iOS.
 */
class QRScanner {
  constructor() {
    this.stream = null;
    this.videoEl = null;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.running = false;
    this.rafId = null;
    this.detector = null;
    this.lastCode = '';
    this.lastCodeTime = 0;
    this.onDetect = null;
    this.continuous = false;

    if ('BarcodeDetector' in window) {
      try {
        this.detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      } catch (e) {
        this.detector = null;
      }
    }
  }

  async start(videoEl, { onDetect, continuous = false, onError } = {}) {
    this.stop();
    this.videoEl = videoEl;
    this.onDetect = onDetect;
    this.continuous = continuous;
    this.lastCode = '';
    this.lastCodeTime = 0;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const err = new Error(
        'Tu navegador no permite usar la cámara aquí (requiere HTTPS). Usa el buscador o ingresa el código manual.'
      );
      if (onError) onError(err);
      else throw err;
      return;
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      this.videoEl.srcObject = this.stream;
      this.videoEl.setAttribute('playsinline', 'true'); // Crucial en iPhone Safari
      await this.videoEl.play();
      this.running = true;
      this._tick();
    } catch (err) {
      let msg = 'No se pudo abrir la cámara.';
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        msg = 'Permiso de cámara denegado. Actívalo en los ajustes de tu navegador.';
      } else if (err.name === 'NotFoundError') {
        msg = 'No se detectó cámara en este dispositivo.';
      }
      if (onError) onError(new Error(msg));
      else throw new Error(msg);
    }
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      try {
        this.videoEl.pause();
        this.videoEl.srcObject = null;
      } catch (e) {}
      this.videoEl = null;
    }
  }

  async _tick() {
    if (!this.running || !this.videoEl) return;
    if (this.videoEl.readyState >= 2) {
      const vw = this.videoEl.videoWidth;
      const vh = this.videoEl.videoHeight;
      if (vw > 0 && vh > 0) {
        let code = null;

        // 1) Intentar BarcodeDetector nativo (ultra rápido en Android Chrome)
        if (this.detector) {
          try {
            const barcodes = await this.detector.detect(this.videoEl);
            if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
              code = barcodes[0].rawValue.trim();
            }
          } catch (e) {}
        }

        // 2) Fallback universal jsQR (iPhone Safari / iOS PWA / escritorio)
        if (!code && typeof window.jsQR === 'function') {
          const maxDim = 640;
          const scale = Math.min(1, maxDim / Math.max(vw, vh));
          const cw = Math.floor(vw * scale);
          const ch = Math.floor(vh * scale);
          if (this.canvas.width !== cw) this.canvas.width = cw;
          if (this.canvas.height !== ch) this.canvas.height = ch;
          this.ctx.drawImage(this.videoEl, 0, 0, cw, ch);
          const img = this.ctx.getImageData(0, 0, cw, ch);
          const res = window.jsQR(img.data, cw, ch, { inversionAttempts: 'dontInvert' });
          if (res && res.data) {
            code = res.data.trim();
          }
        }

        if (code) {
          const now = Date.now();
          // Evitar lecturas repetidas en ráfaga (<1.4s para el mismo código)
          if (code !== this.lastCode || now - this.lastCodeTime > 1400) {
            this.lastCode = code;
            this.lastCodeTime = now;
            if (navigator.vibrate) {
              try {
                navigator.vibrate(45);
              } catch (e) {}
            }
            if (this.onDetect) this.onDetect(code);
            if (!this.continuous) {
              this.stop();
              return;
            }
          }
        }
      }
    }
    this.rafId = requestAnimationFrame(() => this._tick());
  }
}

window.QRScanner = QRScanner;
