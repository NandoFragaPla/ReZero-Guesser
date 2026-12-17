/**
 * Um <video> por arquivo, desenhado em quantos <canvas> precisar.
 * As duas cartas de um par e os 24 versos usam o mesmo vídeo: no celular
 * isso é a diferença entre 13 vídeos tocando e 48.
 */
export function createVideoHub() {
  const sources = new Map();
  const canvases = new Map();
  let frame = 0;
  let paused = false;

  const resizer =
    typeof ResizeObserver === "function"
      ? new ResizeObserver((entries) => entries.forEach((e) => fit(e.target)))
      : null;

  function fit(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (w && h && (canvas.width !== w || canvas.height !== h)) {
      canvas.width = w;
      canvas.height = h;
      const entry = canvases.get(canvas);
      if (entry) entry.drawnAt = -1;
    }
  }

  function source(src) {
    let s = sources.get(src);
    if (s) return s;
    const video = document.createElement("video");
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.preload = "auto";
    video.src = src;
    s = { video, users: 0 };
    sources.set(src, s);
    return s;
  }

  function sync() {
    for (const s of sources.values()) {
      const shouldPlay = !paused && s.users > 0;
      if (shouldPlay && s.video.paused) s.video.play().catch(() => {});
      else if (!shouldPlay && !s.video.paused) s.video.pause();
    }
    if (!paused && !frame) frame = requestAnimationFrame(draw);
  }

  /** Recorta como object-fit: cover, para vídeos com proporções diferentes. */
  function drawCover(ctx, video, w, h) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return false;
    const scale = Math.max(w / vw, h / vh);
    const sw = w / scale;
    const sh = h / scale;
    ctx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, w, h);
    return true;
  }

  function draw() {
    frame = 0;
    if (paused) return;
    for (const [canvas, entry] of canvases) {
      if (!entry.active) continue;
      const { video } = entry.source;
      if (video.readyState < 2) continue;
      // Só redesenha quando o vídeo trocou de quadro.
      if (entry.drawnAt === video.currentTime) continue;
      if (drawCover(entry.ctx, video, canvas.width, canvas.height)) {
        entry.drawnAt = video.currentTime;
        if (!entry.shown) {
          entry.shown = true;
          canvas.classList.add("live");
        }
      }
    }
    frame = requestAnimationFrame(draw);
  }

  return {
    attach(canvas, src) {
      const entry = { source: source(src), ctx: canvas.getContext("2d"), active: false, drawnAt: -1, shown: false };
      canvases.set(canvas, entry);
      resizer?.observe(canvas);
      fit(canvas);
    },
    setActive(canvas, active) {
      const entry = canvases.get(canvas);
      if (!entry || entry.active === active) return;
      entry.active = active;
      entry.source.users += active ? 1 : -1;
      entry.drawnAt = -1;
      sync();
    },
    pause() {
      paused = true;
      cancelAnimationFrame(frame);
      frame = 0;
      sync();
    },
    resume() {
      paused = false;
      sync();
    },
    clear() {
      cancelAnimationFrame(frame);
      frame = 0;
      for (const canvas of canvases.keys()) resizer?.unobserve(canvas);
      canvases.clear();
      for (const s of sources.values()) {
        s.video.pause();
        s.users = 0;
      }
    },
  };
}
