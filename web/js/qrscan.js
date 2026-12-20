/* Camera QR scanner shared by merchants (voucher QR) and students (check-in QR).
   Uses the browser's BarcodeDetector where it exists (Chrome, Android). Elsewhere
   (Safari on iPhone, Firefox) it loads vendor/jsQR.js on first use.
   The camera needs https:// or localhost. */
(function () {
  'use strict';
  const X = window.X;
  const { esc, icon } = X;

  let jsqrPromise = null;
  function loadJsQR() {
    if (window.jsQR) return Promise.resolve(window.jsQR);
    jsqrPromise = jsqrPromise || new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/jsQR.js';
      s.onload = () => resolve(window.jsQR);
      s.onerror = () => { jsqrPromise = null; reject(new Error("Couldn't load the QR reader. Type the code instead.")); };
      document.head.appendChild(s);
    });
    return jsqrPromise;
  }

  // Returns async (source) => [texts]. Source: a <video> or <canvas>.
  async function makeReader() {
    if ('BarcodeDetector' in window) {
      try {
        const formats = window.BarcodeDetector.getSupportedFormats ? await window.BarcodeDetector.getSupportedFormats() : ['qr_code'];
        if (formats.includes('qr_code')) {
          const det = new window.BarcodeDetector({ formats: ['qr_code'] });
          return async src => (await det.detect(src)).map(c => c.rawValue);
        }
      } catch { /* fall back to jsQR */ }
    }
    const jsQR = await loadJsQR();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    return async src => {
      const w = src.videoWidth || src.width, h = src.videoHeight || src.height;
      if (!w || !h) return [];
      const k = Math.min(1, 720 / Math.max(w, h));
      canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
      ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
      return hit ? [hit.data] : [];
    };
  }

  const supported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  // opts: { title, hint, match: RegExp, wrongText, onResult(text) }
  function open(opts) {
    const U = X.ui;
    let stream = null, timer = null, done = false, lastWrong = 0;
    const stop = () => {
      done = true;
      clearTimeout(timer);
      if (stream) stream.getTracks().forEach(t => t.stop());
      stream = null;
    };
    U.openDialog(`<div class="dlg-body">
      <div class="dlg-head"><h2>${esc(opts.title || 'Scan QR code')}</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
      <div class="scan-box"><video id="scanVideo" playsinline muted aria-label="Camera preview"></video><span class="scan-frame" aria-hidden="true"></span></div>
      <p class="small muted" id="scanMsg" role="status">${esc(opts.hint || 'Point the camera at the QR code.')}</p>
      <div class="dlg-actions"><button class="btn btn-ghost" data-close>Type the code instead</button></div>
    </div>`, async d => {
      const msg = d.querySelector('#scanMsg');
      d.addEventListener('close', stop, { once: true });
      if (!supported()) { msg.textContent = "This browser can't use the camera here. Type the code instead."; return; }
      try {
        const [read, s] = await Promise.all([
          makeReader(),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }),
        ]);
        if (done) { s.getTracks().forEach(t => t.stop()); return; }
        stream = s;
        const video = d.querySelector('#scanVideo');
        video.srcObject = stream;
        await video.play();
        const tick = async () => {
          if (done) return;
          try {
            const texts = await read(video);
            const hit = texts.find(t => opts.match.test(t));
            if (hit) { stop(); U.closeDialog(); opts.onResult(hit); return; }
            if (texts.length && Date.now() - lastWrong > 2500) {
              lastWrong = Date.now();
              msg.textContent = opts.wrongText || "That QR code isn't the right one. Try again.";
            }
          } catch { /* frame not ready yet */ }
          timer = setTimeout(tick, 220);
        };
        tick();
      } catch (e) {
        msg.textContent = e && e.name === 'NotAllowedError'
          ? 'Camera access was blocked. Allow it in your browser settings, or type the code instead.'
          : (e && e.message && /QR reader/.test(e.message)) ? e.message
          : "Couldn't open the camera. Type the code instead.";
      }
    });
  }

  // Decode a canvas/image (used by tests and by "upload a photo of the QR" if added later)
  async function decode(src) { const read = await makeReader(); return read(src); }

  X.qrscan = { open, supported, decode, loadJsQR };
})();
