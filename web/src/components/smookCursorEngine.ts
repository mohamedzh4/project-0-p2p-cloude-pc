/**
 * smook-cursor engine: dark ink in water, stirred by the pointer.
 *
 * Moving the pointer pushes the water and drops ink along the path. The water
 * keeps moving for a moment (it carries the ink, curls it, and slowly comes
 * to rest), and the ink thins out, breaking into weightless wisps. Moving
 * through smoke that is already there scatters it, like a hand waved through
 * smoke: it is cut along the path and parts to both sides. Where ink keeps
 * piling up on the same spot, that spot turns a faint blue-white after a short
 * delay, like an LCD pushed harder that curl
 * every way (no rising, no falling) before it disappears. Pressing and holding pushes
 * into the screen: a dark press grows under the pointer, with the faint light
 * halo an LCD shows when pushed with a finger. The ink is near-black by
 * default, like pressing into a screen; pass a palette for coloured ink.
 *
 * How it works, on a small grid (about 160 cells wide):
 *   - velocity (vx, vy): the pointer's motion is added under the brush;
 *     every frame the velocity carries itself (semi-Lagrangian advection),
 *     spreads a little and is damped.
 *   - ink: density plus premultiplied colour (r, g, b), carried by the
 *     velocity, spread a little and faded.
 * Everything moves by elapsed time, so a slow or throttled page looks the
 * same. The grid is painted into a tiny canvas that CSS scales up and blurs.
 * The loop stops when the water is still and the ink is gone, so an idle page
 * costs nothing. Nothing happens for visitors who prefer reduced motion.
 */
export interface SmookOptions {
  /** Ink colours as [r, g, b]. One colour = plain ink (default: near-black);
   *  several = strokes move through them, like mixing inks (see COLOUR_INKS). */
  palette?: [number, number, number][];
  /** Grid width in cells; height follows the target's aspect ratio. */
  cells?: number;
  /** Brush radius, in cells. */
  radius?: number;
  /** How much ink each stamp drops, 0..1. */
  strength?: number;
  /** Ink kept per 1/60 s; 0.975 lingers about 1.5 s. */
  keep?: number;
  /** How hard the pointer pushes the water. */
  push?: number;
  /** Water motion kept per 1/60 s; higher = it keeps swirling longer. */
  flow?: number;
  /** Peak opacity of the ink, 0..1. */
  opacity?: number;
  /** Press and hold (mouse button or finger) pushes into the screen: a dark
   *  press that grows while held. 0 turns it off. */
  press?: number;
  /** Optional: a soft press stays under a resting pointer, like a finger left
   *  on the screen. Off by default (0): when the pointer stops, the ink fades. */
  rest?: number;
  /** Moving through existing smoke scatters it, like waving a hand through
   *  smoke: less new ink there, a cut along the path, and the smoke on each
   *  side pushed outward so it parts and curls. 0 turns it off. */
  scatter?: number;
  /** Delay, in ms, before the scattering reaches the smoke (the air behind a
   *  moving hand arrives a moment later). */
  scatterDelay?: number;
  /** As the ink fades it breaks into wisps that curl and drift every way, like
   *  smoke without gravity (no rising, no falling). 0 turns it off. */
  wisp?: number;
  /** How far the pointer bends a background that reads `smookFlows` (0 = off). */
  bend?: number;
  /** Strength of the faint light halo at the edge of ink and presses, like an
   *  LCD pushed with a finger. 0 turns it off. */
  halo?: number;
  /** Where ink keeps piling up on the same spot (passing over it again and
   *  again), the screen turns a faint blue-white after a short delay, like an
   *  LCD pushed harder. Kept weak on purpose; 0 turns it off. */
  overpress?: number;
  /** CSS class for the canvas; without it the canvas gets inline styles. */
  className?: string;
  /** CSS blur in px when inline styles are used. */
  blur?: number;
}

/**
 * The water's displacement, published per target so a background drawn on a
 * canvas (a sky, a gradient) can bend with it: each cell says how far (in
 * cells) the picture there has been pushed. It springs back over time.
 */
export interface SmookFlow {
  w: number;
  h: number;
  ox: Float32Array;
  oy: Float32Array;
  active: boolean;
}

/** Look up the flow for a target element (the one passed to mountSmookCursor). */
export const smookFlows = new WeakMap<object, SmookFlow>();

/** Default: one near-black ink, like the dark smears in the reference. */
export const DARK_INK: [number, number, number][] = [[4, 7, 14]];

/** Optional coloured inks (Blue Sky palette). */
export const COLOUR_INKS: [number, number, number][] = [
  [80, 214, 230], // teal
  [96, 140, 255], // blue
  [150, 110, 255], // violet
  [236, 120, 200], // pink
];

/**
 * Mount the effect on an element (it fills that element) or on `window`
 * (a fixed layer behind the whole page). Returns a cleanup function.
 */
export function mountSmookCursor(target: HTMLElement | Window, options: SmookOptions = {}): () => void {
  const {
    palette = DARK_INK,
    cells = 160,
    radius = 9,
    strength = 0.34,
    keep = 0.978,
    push = 0.45,
    flow = 0.965,
    opacity = 0.45,
    press = 1,
    rest = 0,
    halo = 0.6,
    overpress = 1,
    bend = 1,
    wisp = 1.4,
    scatter = 1,
    scatterDelay = 200,
    className,
    blur = 6,
  } = options;

  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return () => {};
  }
  const whole = target === window;
  const host = whole ? document.body : (target as HTMLElement);

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  if (className) {
    canvas.className = className;
  } else {
    Object.assign(canvas.style, {
      position: whole ? "fixed" : "absolute",
      inset: "0",
      width: whole ? "100vw" : "100%",
      height: whole ? "100vh" : "100%",
      zIndex: "-1",
      pointerEvents: "none",
      filter: `blur(${blur}px)`,
    });
  }
  // Appended, so it paints above earlier backgrounds on the same layer (a sky, a gradient).
  host.append(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return () => {};
  }

  let w = cells;
  let h = 1;
  let vx = new Float32Array(1);
  let vy = new Float32Array(1);
  let ink = new Float32Array(1);
  let cr = new Float32Array(1);
  let cg = new Float32Array(1);
  let cb = new Float32Array(1);
  let tmp = new Float32Array(1);
  let wx = new Float32Array(1);
  let wy = new Float32Array(1);
  let clock = 0;
  // Scattering waiting to land: worked out when the pointer passes (from the
  // smoke that was there then), applied `scatterDelay` ms later.
  interface Disturbance {
    due: number;
    idx: Int32Array;
    cut: Float32Array;
    sx: Float32Array;
    sy: Float32Array;
  }
  let pending: Disturbance[] = [];
  // Removal already queued per cell, so overlapping brush steps can't add up
  // to more than a light cut (at most 15% of the old smoke).
  let owed = new Float32Array(1);
  // How much has piled up on each spot (not capped like ink), and the glow it
  // shows, which follows the pile-up with a delay.
  let heat = new Float32Array(1);
  let glow = new Float32Array(1);
  const shared: SmookFlow = { w: 1, h: 1, ox: new Float32Array(1), oy: new Float32Array(1), active: false };
  smookFlows.set(target, shared);
  let image = ctx.createImageData(1, 1);
  let frame = 0;
  let running = false;
  let last: { x: number; y: number; t: number } | null = null;
  let lastMove = 0;
  let lastFrame = 0;
  let hue = 0;
  // Where the pointer is while it is over the target (null once it leaves).
  let hover: { x: number; y: number } | null = null;
  // Press and hold: where, since when.
  let pressing: { x: number; y: number; since: number } | null = null;

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const nextH = Math.max(1, Math.round((cells * rect.height) / Math.max(rect.width, 1)));
    // The observer also fires once right after mounting: keep the smoke unless
    // the grid really changes size.
    if (vx.length > 1 && w === cells && h === nextH) return;
    w = cells;
    h = nextH;
    canvas.width = w;
    canvas.height = h;
    const n = w * h;
    vx = new Float32Array(n);
    vy = new Float32Array(n);
    ink = new Float32Array(n);
    cr = new Float32Array(n);
    cg = new Float32Array(n);
    cb = new Float32Array(n);
    tmp = new Float32Array(n);
    wx = new Float32Array(n);
    wy = new Float32Array(n);
    shared.w = w;
    shared.h = h;
    shared.ox = new Float32Array(n);
    shared.oy = new Float32Array(n);
    shared.active = false;
    pending = [];
    owed = new Float32Array(n);
    heat = new Float32Array(n);
    glow = new Float32Array(n);
    image = ctx.createImageData(w, h);
  };

  // The current ink colour: palette entries blended as `hue` moves along.
  const inkColour = (): [number, number, number] => {
    const n = palette.length;
    const pos = ((hue % n) + n) % n;
    const a = palette[Math.floor(pos)];
    const b = palette[(Math.floor(pos) + 1) % n];
    const t = pos - Math.floor(pos);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };

  // Drop ink and push the water under a soft round brush. Moving through smoke
  // that is already there scatters it instead of piling more on.
  const stamp = (cx: number, cy: number, dx: number, dy: number, size = radius, amount = strength) => {
    const [r, g, b] = inkColour();
    const r2 = size * size;
    const speed = Math.hypot(dx, dy);
    // 0 when still, 1 at a brisk stroke: a slow hand barely disturbs smoke.
    const brisk = Math.min(1, speed / 2);
    const px = speed > 0 ? -dy / speed : 0;
    const py = speed > 0 ? dx / speed : 0;
    const qIdx: number[] = [];
    const qCut: number[] = [];
    const qSx: number[] = [];
    const qSy: number[] = [];
    const x0 = Math.max(0, Math.floor(cx - size * 2));
    const x1 = Math.min(w - 1, Math.ceil(cx + size * 2));
    const y0 = Math.max(0, Math.floor(cy - size * 2));
    const y1 = Math.min(h - 1, Math.ceil(cy + size * 2));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const fall = Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / r2);
        const i = y * w + x;
        const there = ink[i];
        if (scatter > 0 && there > 0.02 && brisk > 0) {
          // Worked out now from the smoke already here, applied a moment later
          // (see `pending`), and gentler than the stroke itself: a light cut
          // along the path and a soft shove outward on both sides.
          const cut = Math.min(0.3, scatter * 0.15 * fall * brisk * Math.min(1, there * 2));
          const away = (x - cx) * px + (y - cy) * py;
          const side = away === 0 ? 0 : away > 0 ? 1 : -1;
          const shove = scatter * 0.035 * fall * speed * Math.min(1, there * 3);
          qIdx.push(i);
          // An amount of the *old* smoke, so the cursor's fresh trail is spared,
          // capped so overlapping steps of one pass stay a light cut.
          const amountCut = Math.min(cut * there, Math.max(0, 0.15 * there - owed[i]));
          owed[i] += amountCut;
          qCut.push(amountCut);
          qSx.push(px * side * shove);
          qSy.push(py * side * shove);
        }
        // The stroke itself always draws at full strength; only the delayed,
        // gentle scatter above acts on the old smoke.
        const add = Math.min(1 - ink[i], amount * fall);
        ink[i] += add;
        heat[i] += amount * fall;
        cr[i] += (r / 255) * add;
        cg[i] += (g / 255) * add;
        cb[i] += (b / 255) * add;
        vx[i] += dx * push * fall;
        vy[i] += dy * push * fall;
      }
    }
    if (qIdx.length > 0 && pending.length < 400) {
      pending.push({
        due: performance.now() + scatterDelay,
        idx: Int32Array.from(qIdx),
        cut: Float32Array.from(qCut),
        sx: Float32Array.from(qSx),
        sy: Float32Array.from(qSy),
      });
    }
  };

  // Let the scattering that is due land on the smoke.
  const landDisturbances = (now: number) => {
    if (pending.length === 0) return;
    const later: Disturbance[] = [];
    for (const ev of pending) {
      if (ev.due > now) {
        later.push(ev);
        continue;
      }
      for (let n = 0; n < ev.idx.length; n++) {
        const i = ev.idx[n];
        if (i >= ink.length) continue;
        owed[i] = Math.max(0, owed[i] - ev.cut[n]);
        const d = ink[i];
        if (d > 0) {
          const keepPart = Math.max(0, d - ev.cut[n]) / d;
          ink[i] *= keepPart;
          cr[i] *= keepPart;
          cg[i] *= keepPart;
          cb[i] *= keepPart;
        }
        vx[i] += ev.sx[n];
        vy[i] += ev.sy[n];
      }
    }
    pending = later;
  };

  const sample = (src: Float32Array, x: number, y: number) => {
    if (x < 0) x = 0;
    if (y < 0) y = 0;
    if (x > w - 1) x = w - 1;
    if (y > h - 1) y = h - 1;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(x0 + 1, w - 1);
    const y1 = Math.min(y0 + 1, h - 1);
    const fx = x - x0;
    const fy = y - y0;
    const top = src[y0 * w + x0] * (1 - fx) + src[y0 * w + x1] * fx;
    const bottom = src[y1 * w + x0] * (1 - fx) + src[y1 * w + x1] * fx;
    return top * (1 - fy) + bottom * fy;
  };

  // Carry `src` along the water by `ticks`, spread a little (`spread` per neighbour), scale; result back in `src`.
  const carry = (src: Float32Array, ticks: number, scale: number, spread: number, drift = false) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const ux = drift ? vx[i] + wx[i] : vx[i];
        const uy = drift ? vy[i] + wy[i] : vy[i];
        tmp[i] = sample(src, x - ux * ticks, y - uy * ticks);
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const l = tmp[x > 0 ? i - 1 : i];
        const r = tmp[x < w - 1 ? i + 1 : i];
        const u = tmp[y > 0 ? i - w : i];
        const d = tmp[y < h - 1 ? i + w : i];
        const v = (tmp[i] * (1 - 4 * spread) + (l + r + u + d) * spread) * scale;
        src[i] = Math.abs(v) < 0.0005 ? 0 : v;
      }
    }
  };

  const step = (now: number) => {
    const ticks = lastFrame ? Math.min((now - lastFrame) / (1000 / 60), 6) : 1;
    lastFrame = now;
    landDisturbances(now);
    const flowKeep = Math.pow(flow, ticks);
    const inkKeep = Math.pow(keep, ticks);

    // A resting pointer keeps a soft press under it (a finger left on the screen).
    if (hover && rest > 0) {
      stamp(hover.x, hover.y, 0, 0, radius * 1.1, 0.045 * rest * ticks);
    }

    // Holding a press pushes deeper: the dark spot grows for about 1.5 s.
    if (pressing && press > 0) {
      const held = Math.min((now - pressing.since) / 1000, 1.5);
      stamp(pressing.x, pressing.y, 0, 0, radius * (1 + held * 1.4), 0.12 * press * ticks);
    }

    // The water carries itself (swirls form where strokes cross), then slows.
    // The water spreads its motion widely (so it swirls), the ink barely (so it keeps strands).
    const waterSpread = Math.min(0.2, 0.06 * ticks);
    const inkSpread = Math.min(0.1, 0.016 * ticks);
    carry(vx, ticks, flowKeep, waterSpread);
    carry(vy, ticks, flowKeep, waterSpread);
    // Displacement: the water's motion pushes the picture, which springs back.
    let bent = 0;
    if (bend > 0) {
      const relax = Math.pow(0.95, ticks);
      for (let i = 0; i < shared.ox.length; i++) {
        const ox = Math.max(-14, Math.min(14, (shared.ox[i] + vx[i] * ticks * bend) * relax));
        const oy = Math.max(-14, Math.min(14, (shared.oy[i] + vy[i] * ticks * bend) * relax));
        shared.ox[i] = Math.abs(ox) < 0.01 ? 0 : ox;
        shared.oy[i] = Math.abs(oy) < 0.01 ? 0 : oy;
        bent += Math.abs(ox) + Math.abs(oy);
      }
    }
    shared.active = bent > 1;
    // The ink rides the water and thins out.
    // Smoke without gravity: a slow swirling current (the curl of a moving
    // stream function) that twists the fading ink into wisps but never
    // pushes it any one way, so it neither rises nor falls.
    const drift = wisp > 0;
    if (drift) {
      clock += ticks / 60;
      const t = clock;
      const a = 0.11;
      const c = 0.07;
      const k = 1.6 * wisp;
      for (let y = 0; y < h; y++) {
        const sinY = Math.sin(a * y - 0.7 * t);
        const cosY = Math.cos(a * y - 0.7 * t);
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          const sinX = Math.sin(a * x + t);
          const cosX = Math.cos(a * x + t);
          const diag = 0.6 * c * Math.cos(c * (x + y) + 1.3 * t);
          // u = dψ/dy, v = -dψ/dx for ψ = sin(ax+t)·cos(ay-0.7t) + 0.6·sin(c(x+y)+1.3t)
          wx[i] = (-a * sinX * sinY + diag) * k;
          wy[i] = -(a * cosX * cosY + diag) * k;
        }
      }
    }
    carry(ink, ticks, inkKeep, inkSpread, drift);
    carry(cr, ticks, inkKeep, inkSpread, drift);
    carry(cg, ticks, inkKeep, inkSpread, drift);
    carry(cb, ticks, inkKeep, inkSpread, drift);
    // The pile-up rides the water like the ink and fades a little slower.
    const piling = overpress > 0;
    if (piling) carry(heat, ticks, Math.pow(0.98, ticks), inkSpread, drift);
    // The glow trails the pile-up by about a fifth of a second.
    const lag = 1 - Math.pow(0.91, ticks);

    let inkLeft = 0;
    let motion = 0;
    const data = image.data;
    for (let i = 0; i < ink.length; i++) {
      const d = ink[i];
      inkLeft += d;
      motion += Math.abs(vx[i]) + Math.abs(vy[i]);
      let lit = 0;
      if (piling) {
        // Only past about two and a half full layers of ink does a spot glow.
        const want = Math.min(1, Math.max(0, (heat[i] - 2.5) / 3.5)) * overpress;
        glow[i] += (want - glow[i]) * lag;
        if (glow[i] < 0.002) glow[i] = 0;
        lit = glow[i];
        inkLeft += lit;
      }
      const o = i * 4;
      if (d < 0.003 && lit === 0) {
        data[o + 3] = 0;
        continue;
      }
      // The halo is strongest where the ink is half thick: the rim of a stroke or press.
      const edge = halo > 0 ? Math.max(0, d * (1 - d) * 4 - 0.35) * halo : 0;
      let red = d > 0 ? (cr[i] / d) * 255 + 158 * edge : 0;
      let green = d > 0 ? (cg[i] / d) * 255 + 182 * edge : 0;
      let blue = d > 0 ? (cb[i] / d) * 255 + 255 * edge : 0;
      let alpha = d > 0 ? Math.pow(d, 0.7) * opacity + edge * 0.15 : 0;
      if (lit > 0) {
        // Pushed hard: the spot washes toward a pale blue-white, gently.
        const mix = lit * 0.4;
        red += (200 - red) * mix;
        green += (222 - green) * mix;
        blue += (255 - blue) * mix;
        alpha = Math.max(alpha * (1 - lit * 0.25), lit * 0.2);
      }
      data[o] = Math.min(255, red);
      data[o + 1] = Math.min(255, green);
      data[o + 2] = Math.min(255, blue);
      data[o + 3] = Math.min(255, alpha * 255);
    }
    ctx.putImageData(image, 0, 0);

    if (pressing || pending.length > 0 || shared.active || (hover && rest > 0) || inkLeft > 0.05 || motion > 0.5 || performance.now() - lastMove < 150) {
      frame = requestAnimationFrame(step);
    } else {
      ctx.clearRect(0, 0, w, h);
      vx.fill(0);
      vy.fill(0);
      shared.ox.fill(0);
      shared.oy.fill(0);
      heat.fill(0);
      glow.fill(0);
      shared.active = false;
      running = false;
      lastFrame = 0;
    }
  };

  const start = () => {
    if (!running) {
      running = true;
      frame = requestAnimationFrame(step);
    }
  };

  const onMove = (event: Event) => {
    const pointer = event as PointerEvent;
    const rect = canvas.getBoundingClientRect();
    const x = ((pointer.clientX - rect.left) / rect.width) * w;
    const y = ((pointer.clientY - rect.top) / rect.height) * h;
    const now = performance.now();
    const fresh = last && now - last.t < 120 ? last : null;
    const from = fresh ?? { x, y, t: now };
    // Pointer speed in cells per 1/60 s, capped so a flick doesn't explode.
    const dt = Math.max((now - from.t) / (1000 / 60), 1);
    const dx = Math.max(-3, Math.min(3, (x - from.x) / dt));
    const dy = Math.max(-3, Math.min(3, (y - from.y) / dt));
    const dist = Math.hypot(x - from.x, y - from.y);
    const steps = Math.max(1, Math.ceil(dist / (radius * 0.5)));
    for (let s = 1; s <= steps; s++) {
      stamp(from.x + ((x - from.x) * s) / steps, from.y + ((y - from.y) * s) / steps, dx, dy);
    }
    // Move along the palette as the pointer travels: long strokes change colour.
    hue += dist * 0.012;
    last = { x, y, t: now };
    lastMove = now;
    hover = { x, y };
    if (pressing) {
      pressing.x = x;
      pressing.y = y;
    }
    start();
  };
  const onDown = (event: Event) => {
    if (press <= 0) return;
    const pointer = event as PointerEvent;
    const rect = canvas.getBoundingClientRect();
    pressing = {
      x: ((pointer.clientX - rect.left) / rect.width) * w,
      y: ((pointer.clientY - rect.top) / rect.height) * h,
      since: performance.now(),
    };
    start();
  };
  const onRelease = (event?: Event) => {
    last = null;
    pressing = null;
    // A lifted finger is gone; a mouse is still resting where it was.
    if (event && (event as PointerEvent).pointerType === "touch") hover = null;
  };
  const onLeave = () => {
    onRelease();
    hover = null;
  };
  // For the whole window, leaving it is a mouseout with nothing to go to.
  const onOut = (event: MouseEvent) => {
    if (!event.relatedTarget) onLeave();
  };

  resize();
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  target.addEventListener("pointermove", onMove, { passive: true });
  target.addEventListener("pointerleave", onLeave);
  target.addEventListener("pointerup", onRelease);
  target.addEventListener("pointercancel", onLeave);
  if (whole) document.addEventListener("mouseout", onOut);
  target.addEventListener("pointerdown", onDown, { passive: true });

  return () => {
    cancelAnimationFrame(frame);
    resizeObserver.disconnect();
    target.removeEventListener("pointermove", onMove);
    target.removeEventListener("pointerleave", onLeave);
    target.removeEventListener("pointerup", onRelease);
    target.removeEventListener("pointercancel", onLeave);
    if (whole) document.removeEventListener("mouseout", onOut);
    target.removeEventListener("pointerdown", onDown);
    canvas.remove();
    smookFlows.delete(target);
  };
}
