"use strict";
/* QR codes for + PACS: camera or photo → text. Read on this device (zxing-wasm, MIT, about 1 MB, loaded from the CDN
   the first time a code is scanned; Safari on iPhone has no built-in reader). No picture is sent or stored. */
const QR = (() => {
  const CDN = "https://cdn.jsdelivr.net/npm/zxing-wasm@3.1.9/dist/";
  const SRI = "sha384-4bgR7L4gLLFj4JAqkIitb1UdvY6YljSWi2e40joYsNNWINRFTKQuWvMBMVIeFOgh";
  let ready = null, stream = null, turn = 0;

  /** Load the reader once; a failed load (offline) can be tried again. */
  function load() {
    ready ||= new Promise((ok, bad) => {
      const s = Object.assign(document.createElement("script"), { src: CDN + "iife/reader/index.js", integrity: SRI, crossOrigin: "anonymous", onload: ok, onerror: bad });
      document.head.append(s);
    }).then(() => ZXingWASM.prepareZXingModule({ overrides: { locateFile: (p) => CDN + "reader/" + p }, fireImmediately: true }))
      .catch(() => { ready = null; throw new Error("Could not load the QR reader. Check the internet connection and try again."); });
    return ready;
  }

  /** Text of the QR code in a video frame or image, "" if there is none. */
  async function read(src, w, h, most) {
    const k = Math.min(1, most / Math.max(w, h));
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(w * k), height: Math.round(h * k) });
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(src, 0, 0, c.width, c.height);
    const found = await ZXingWASM.readBarcodes(g.getImageData(0, 0, c.width, c.height), { formats: ["QRCode"], maxNumberOfSymbols: 1 });
    return found.find((r) => r.isValid)?.text.trim() || "";
  }

  function stop() {
    turn++;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  }

  /** Show the back camera in `video` until a QR code is read → its text; null when stop() was called meanwhile. */
  async function scan(video) {
    stop();
    const me = turn;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser gives no access to the camera. Use a photo of the code instead.");
    let s;
    try {
      s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } } });
    } catch (e) {
      throw new Error(e.name === "NotAllowedError" ? "The camera is not allowed for this site. Allow it in the browser settings, or use a photo of the code."
        : e.name === "NotFoundError" ? "No camera found. Use a photo of the code instead." : "Could not open the camera: " + e.message);
    }
    if (me !== turn) { s.getTracks().forEach((t) => t.stop()); return null; } // closed while asking for permission
    stream = s;
    try {
      video.srcObject = s;
      await video.play().catch(() => {}); // closing the box interrupts play()
      await load();
      while (me === turn) {
        const text = video.videoWidth ? await read(video, video.videoWidth, video.videoHeight, 1920) : "";
        if (text && me === turn) return text;
        await new Promise((ok) => setTimeout(ok, 120));
      }
      return null;
    } finally { if (me === turn) stop(); }
  }

  /** Text of the QR code in a photo file, "" if none is found. */
  async function photo(file) {
    await load();
    const url = URL.createObjectURL(file), img = new Image();
    img.src = url;
    try {
      await img.decode().catch(() => { throw new Error("Could not open this picture."); });
      for (const most of [1600, 3200]) { // a large photo reads better reduced; a small code in it needs the detail
        const text = await read(img, img.naturalWidth, img.naturalHeight, most);
        if (text) return text;
      }
      return "";
    } finally { URL.revokeObjectURL(url); }
  }

  return { scan, photo, stop };
})();
