/* ───────── Cursor fantasma para el recorrido automático (?tour=1) ─────────
   Dibuja un puntero que viaja hasta cada elemento, marca el clic con una onda
   y recién ahí ejecuta la acción. Sin dependencias: sólo DOM. */

type Target = Element | string | null | undefined;

const STYLE_ID = "tour-cursor-style";
const CSS = `
.tc-cursor{position:fixed;left:0;top:0;z-index:2147483646;pointer-events:none;width:26px;height:26px;
  transform:translate3d(-60px,-60px,0);opacity:0;
  transition:transform .75s cubic-bezier(.65,0,.35,1),opacity .35s ease;filter:drop-shadow(0 3px 6px rgba(0,0,0,.45))}
.tc-cursor.tc-on{opacity:1}
.tc-cursor svg{width:26px;height:26px;transition:transform .12s ease}
.tc-cursor.tc-down svg{transform:scale(.82)}
.tc-ripple{position:fixed;z-index:2147483645;pointer-events:none;width:44px;height:44px;margin:-22px 0 0 -22px;
  border-radius:9999px;border:2px solid rgba(255,255,255,.9);background:rgba(255,255,255,.18);
  animation:tc-ripple .6s ease-out forwards}
@keyframes tc-ripple{from{transform:scale(.2);opacity:1}to{transform:scale(1.6);opacity:0}}
.tc-focus{outline:2px solid rgba(255,255,255,.55)!important;outline-offset:3px;transition:outline-color .3s}
`;

const ARROW = `<svg viewBox="0 0 24 24" fill="none"><path d="M4 2.5 20 11l-7.2 1.9L9.4 20 4 2.5Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

function resolve(t: Target): HTMLElement | null {
  if (!t) return null;
  if (typeof t === "string") return document.querySelector<HTMLElement>(t);
  return t as HTMLElement;
}

export type TourCursor = ReturnType<typeof createTourCursor>;

export function createTourCursor() {
  if (!document.getElementById(STYLE_ID)) {
    const s = document.createElement("style");
    s.id = STYLE_ID;
    s.textContent = CSS;
    document.head.appendChild(s);
  }
  const el = document.createElement("div");
  el.className = "tc-cursor";
  el.innerHTML = ARROW;
  document.body.appendChild(el);

  let x = window.innerWidth * 0.6;
  let y = window.innerHeight * 0.55;
  const place = () => (el.style.transform = `translate3d(${x - 4}px,${y - 2}px,0)`);
  place();

  // Si la persona toca o mueve la rueda, el cursor se esconde (el recorrido ya se pausa solo).
  const hide = () => el.classList.remove("tc-on");
  const evs = ["wheel", "touchstart", "mousedown", "keydown"] as const;
  evs.forEach((e) => window.addEventListener(e, hide, { passive: true }));

  async function ensureVisible(node: HTMLElement) {
    const r = node.getBoundingClientRect();
    const margin = 80;
    if (r.top < margin || r.bottom > window.innerHeight - margin) {
      node.scrollIntoView({ behavior: "smooth", block: "center" });
      await wait(650);
    }
  }

  async function moveTo(t: Target) {
    const node = resolve(t);
    if (!node) return null;
    await ensureVisible(node);
    const r = node.getBoundingClientRect();
    x = r.left + Math.min(r.width / 2, 60);
    y = r.top + r.height / 2;
    el.classList.add("tc-on");
    place();
    await wait(800);
    return node;
  }

  function ripple() {
    const rp = document.createElement("span");
    rp.className = "tc-ripple";
    rp.style.left = `${x}px`;
    rp.style.top = `${y}px`;
    document.body.appendChild(rp);
    window.setTimeout(() => rp.remove(), 650);
  }

  /** Viaja hasta el elemento, hace la onda de clic y lo clickea. */
  async function click(t: Target) {
    const node = await moveTo(t);
    if (!node) return false;
    el.classList.add("tc-down");
    ripple();
    await wait(140);
    node.click();
    el.classList.remove("tc-down");
    return true;
  }

  /** Escribe texto en un input controlado por React, letra por letra. */
  async function type(t: Target, text: string, speed = 70) {
    const node = (await moveTo(t)) as HTMLInputElement | null;
    if (!node) return;
    ripple();
    node.focus({ preventScroll: true });
    const proto = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(proto.prototype, "value")?.set;
    for (let i = 0; i <= text.length; i++) {
      setter?.call(node, text.slice(0, i));
      node.dispatchEvent(new Event("input", { bubbles: true }));
      await wait(speed);
    }
  }

  /** Limpia un input controlado por React. */
  function clear(t: Target) {
    const node = resolve(t) as HTMLInputElement | null;
    if (!node) return;
    const proto = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, "value")?.set?.call(node, "");
    node.dispatchEvent(new Event("input", { bubbles: true }));
    node.blur();
  }

  /** Agarra un elemento, lo lleva volando hasta `to` y llama a `onDrop` al soltarlo. */
  async function drag(from: Target, to: Target, onDrop: () => void) {
    const src = await moveTo(from);
    const dst = resolve(to);
    if (!src || !dst) return;
    const r = src.getBoundingClientRect();
    const ghost = src.cloneNode(true) as HTMLElement;
    Object.assign(ghost.style, {
      position: "fixed",
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
      margin: "0",
      zIndex: "2147483640",
      pointerEvents: "none",
      transition: "transform .9s cubic-bezier(.65,0,.35,1), box-shadow .3s",
      transform: "rotate(0deg)",
      boxShadow: "0 25px 50px -12px rgba(0,0,0,.5)",
    });
    el.classList.add("tc-down");
    ripple();
    await wait(150);
    document.body.appendChild(ghost);
    src.style.opacity = "0.35";
    ghost.style.transform = "rotate(3deg) scale(1.03)";
    await wait(220);
    const d = dst.getBoundingClientRect();
    const dx = d.left + d.width / 2 - (r.left + r.width / 2);
    const dy = d.top + Math.min(d.height / 2, 140) - (r.top + r.height / 2);
    ghost.style.transform = `translate(${dx}px, ${dy}px) rotate(3deg) scale(1.03)`;
    x += dx;
    y += dy;
    place();
    await wait(950);
    ghost.remove();
    src.style.opacity = "";
    el.classList.remove("tc-down");
    onDrop();
  }

  /** Mueve el cursor sobre algo y lo resalta un momento, sin clickear. */
  async function point(t: Target, ms = 900) {
    const node = await moveTo(t);
    if (!node) return;
    node.classList.add("tc-focus");
    await wait(ms);
    node.classList.remove("tc-focus");
  }

  /** Lleva el cursor a un punto (fx, fy de 0 a 1) del elemento y simula "pasar el mouse". */
  async function hoverAt(t: Target, fx: number, fy: number, ms = 450) {
    const node = resolve(t);
    if (!node) return;
    const r = node.getBoundingClientRect();
    x = r.left + r.width * fx;
    y = r.top + r.height * fy;
    el.classList.add("tc-on");
    place();
    await wait(ms);
    const under = document.elementFromPoint(x, y);
    if (!under) return;
    const init = { bubbles: true, clientX: x, clientY: y, view: window };
    under.dispatchEvent(new PointerEvent("pointerover", init));
    under.dispatchEvent(new MouseEvent("mouseover", init));
    under.dispatchEvent(new PointerEvent("pointermove", init));
    under.dispatchEvent(new MouseEvent("mousemove", init));
  }

  /** Recorre un gráfico de izquierda a derecha mostrando los tooltips. */
  async function sweep(t: Target, points = 6, fy = 0.55) {
    const node = resolve(t);
    if (!node) return;
    await ensureVisible(node);
    for (let i = 0; i < points; i++) await hoverAt(node, 0.1 + (0.8 * i) / (points - 1), fy, 520);
    const under = document.elementFromPoint(x, y);
    under?.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true }));
    under?.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
  }

  function destroy() {
    evs.forEach((e) => window.removeEventListener(e, hide));
    el.remove();
  }

  return { moveTo, click, type, clear, point, drag, hoverAt, sweep, hide, destroy, wait };
}

export type TourStep = (c: TourCursor) => unknown;

/** ¿La página se abrió en modo recorrido? (el portfolio agrega ?tour=1) */
export const isTour = () =>
  typeof window !== "undefined" && new URLSearchParams(window.location.search).has("tour");

/**
 * Corre los pasos uno tras otro, en bucle. Entre paso y paso deja `gap` ms.
 * Si la persona hace clic, scroll o toca, se pausa y retoma tras 9 s sin actividad.
 * Devuelve una función para frenarlo.
 */
export function startTour(steps: TourStep[], { gap = 1400, startDelay = 2200 } = {}) {
  const cursor = createTourCursor();
  let stopped = false;
  let pausedUntil = 0;
  const onUser = () => (pausedUntil = Date.now() + 9000);
  const evs = ["wheel", "touchstart", "mousedown", "keydown"] as const;
  evs.forEach((e) => window.addEventListener(e, onUser, { passive: true }));

  (async () => {
    await wait(startDelay);
    let i = 0;
    while (!stopped) {
      if (Date.now() < pausedUntil) {
        await wait(500);
        continue;
      }
      try {
        await steps[i % steps.length]?.(cursor);
      } catch {
        /* un paso que falla no frena el recorrido */
      }
      i++;
      await wait(gap);
    }
  })();

  return () => {
    stopped = true;
    evs.forEach((e) => window.removeEventListener(e, onUser));
    cursor.destroy();
  };
}
