import { tokensCss } from "@driftmail/ui";
import { TIDE_INFO, tideForDay, utcDay, TRAP_KINDS, GIFT_KINDS, generateLevel, MAX_PLACEMENTS, type PlacementKind, type Replay, type RunResult } from "@driftmail/sim";
import "./styles.css";
import { applyDocumentSettings, getSettings, updateSettings, haptic } from "./settings.js";
import { audio } from "./audio.js";
import { h, esc } from "./ui/dom.js";
import { springIn } from "./ui/spring.js";
import { LocalBottleSource } from "./bottles/local.js";
import type { Bottle, BottleSource } from "./bottles/types.js";
import { pickSource } from "./bottles/pick.js";
import { renderShop, renderSignIn, renderLeaderboards, renderChain } from "./ui/extra.js";
import { refreshMe } from "./account.js";
import { icon, logoMark } from "./ui/icons.js";
import { renderHelp, helpSeen } from "./ui/help.js";
import "./ui/ui.css";

const style = document.createElement("style");
style.textContent = tokensCss();
document.head.prepend(style);
applyDocumentSettings();

const app = document.querySelector<HTMLElement>("#app") as HTMLElement;
const todayTide = tideForDay(utcDay(Date.now()));
document.documentElement.dataset.tide = todayTide;
let source: BottleSource = new LocalBottleSource();
let sourceReady = false;
void pickSource().then((s) => { source = s; sourceReady = true; renderHome(); });

const unlock = () => { audio.unlock(); window.removeEventListener("pointerdown", unlock); window.removeEventListener("keydown", unlock); };
window.addEventListener("pointerdown", unlock);
window.addEventListener("keydown", unlock);
document.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("button")) audio.play("tap"); });

function screen(...kids: HTMLElement[]): HTMLElement {
  app.replaceChildren(...kids);
  kids.forEach((k, i) => springIn(k, { delay: i * 60 }));
  return kids[0] as HTMLElement;
}

const LABEL: Record<PlacementKind, string> = {
  urchin: "Urchin", whirlpool: "Whirlpool", net: "Drift net", mine: "Sea mine", mending: "Mending shell", tailwind: "Tailwind",
};
const DESC: Record<PlacementKind, string> = {
  urchin: "Spines. Touch it and lose a heart.", whirlpool: "Drags boats in. The eye hurts.", net: "Slows the next boat to a crawl.",
  mine: "Arms when approached, bursts after a beat.", mending: "Heals one heart.", tailwind: "A burst of speed for four seconds.",
};

function tideChip(): HTMLElement {
  const t = TIDE_INFO[todayTide];
  return h("div", { class: "tide-chip glow", role: "status", "aria-label": `Today's tide: ${t.name}. ${t.blurb}` }, h("span", { class: "tide-title" }, h("span", { class: "tide-dot" }), h("strong", {}, `Today’s tide: ${t.name}`)), h("span", { class: "muted small" }, t.blurb));
}

function navBtn(ico: string, label: string, testid: string, onclick: () => void): HTMLElement {
  const b = h("button", { class: "nav-btn", "data-testid": testid }, icon(ico, { size: 22 }), h("span", {}, label));
  b.onclick = onclick;
  return b;
}

export function renderHome(): void {
  const catchBtn = h("button", { class: "btn-primary btn-xl", "data-testid": "catch" }, icon("seal", { size: 22 }), h("span", {}, "Catch a bottle"));
  const practice = h("button", { class: "btn-glass", "data-testid": "practice" }, icon("offline", { size: 20 }), h("span", {}, "Practice offline"));
  // First visit: the guide is highlighted, never forced, so players can jump straight in.
  const fresh = !helpSeen();
  const helpBtn = h("button", { class: `btn-glass${fresh ? " new" : ""}`, "data-testid": "help" }, icon("help", { size: 20 }), h("span", {}, fresh ? "New? How to play" : "How to play"));
  catchBtn.onclick = () => void catchAndUncork(source);
  practice.onclick = () => void catchAndUncork(new LocalBottleSource());
  helpBtn.onclick = () => renderHelp(app, renderHome, { firstRun: fresh, onStart: () => void catchAndUncork(source) });
  const nav = h("nav", { class: "home-nav", "aria-label": "More" });
  if (source.online) {
    nav.append(
      navBtn("trophy", "Leaderboards", "boards", () => void renderLeaderboards(app, renderHome)),
      navBtn("bag", "Shop", "shop", () => void renderShop(app, renderHome)),
      navBtn("user", "Sign in", "signin", () => void renderSignIn(app, renderHome)),
    );
  }
  nav.append(navBtn("gear", "Settings", "settings", () => renderSettings()));
  const shareCode = new URLSearchParams(location.search).get("b");
  const status = h("span", { class: `conn ${source.online ? "on" : "off"}` }, h("span", { class: "conn-dot", "aria-hidden": "true" }), source.online ? "Online ocean" : "Offline: practice chain");
  const panel = h("section", { class: "glass panel home" },
    h("div", { class: "logo" }, logoMark(112)),
    h("h1", {}, "Driftmail"),
    h("p", { class: "tagline" }, "Catch a stranger's bottle. Survive what they left you. Seal one for the next."),
    tideChip(),
    h("div", { class: "cta" }, catchBtn, h("div", { class: "cta-row" }, practice, helpBtn)),
    nav,
    h("div", { class: "home-foot small" }, status),
  );
  screen(panel);
  // Wait until we know whether the online ocean is reachable before consuming a friend link.
  if (shareCode && sourceReady) { history.replaceState(null, "", location.pathname); void catchAndUncork(source, shareCode); }
}

async function catchAndUncork(src: BottleSource, shareCode?: string): Promise<void> {
  let bottle: Bottle | null = null;
  try { bottle = await src.catchBottle(shareCode ? { shareCode } : {}); } catch { bottle = null; }
  if (!bottle) bottle = (await new LocalBottleSource().catchBottle()) as Bottle;
  renderUncork(src, bottle);
}

function renderUncork(src: BottleSource, b: Bottle): void {
  audio.play("cork"); haptic([15, 30, 15]);
  const cork = h("div", { class: "bottle-art", "aria-hidden": "true" }, h("div", { class: "cork" }), h("div", { class: "glass-bottle" }), h("div", { class: "scroll" }));
  const placement = b.placement ? `${LABEL[b.placement.kind]}: ${DESC[b.placement.kind]}` : "Nothing hidden. This time.";
  const note = h("p", { class: "note", "data-testid": "note" }, b.note ? `\u201C${esc(b.note)}\u201D` : "(no note)");
  note.innerHTML = b.note ? `&ldquo;${esc(b.note)}&rdquo;` : "(no note)";
  const go = h("button", { class: "btn-primary", "data-testid": "start-run" }, "Set sail");
  const back = h("button", { class: "btn-ghost" }, "Back");
  back.onclick = () => renderHome();
  const trace = src.online && b.depth > 0 ? h("button", { class: "btn-ghost", "data-testid": "trace" }, "Trace ancestry") : null;
  if (trace) trace.onclick = () => void renderChain(app, b.id, () => renderUncork(src, b));
  const tide = TIDE_INFO[todayTide];
  const panel = h("section", { class: "glass panel uncork" },
    cork,
    h("p", { class: "eyebrow" }, b.depth ? `Bottle ${b.depth} hops deep \u00B7 sealed by ${esc(b.sealedBy)}` : "A fresh bottle from the sea"),
    note,
    h("p", { class: "muted" }, `Left for you: ${placement}`),
    h("p", { class: "muted small" }, `${b.inheritedPlacements.length} older ${b.inheritedPlacements.length === 1 ? "trap or gift" : "traps and gifts"} still drift here \u00B7 Tide: ${tide.name}`),
    h("div", { class: "row" }, go, back, trace),
  );
  screen(panel);
  if (!getSettings().reducedMotion) panel.classList.add("uncorking");
  go.onclick = () => void startRun(src, b);
  go.focus();
}

async function startRun(src: BottleSource, b: Bottle): Promise<void> {
  const placements = [...b.inheritedPlacements, ...(b.placement ? [b.placement] : [])].slice(-MAX_PLACEMENTS);
  const cfg = { levelSeed: b.levelSeed, tide: todayTide, placements };
  const hearts = h("span", { class: "hearts", role: "img", "aria-label": "3 of 3 hearts" }, icon("heart", { size: 18 }), icon("heart", { size: 18 }), icon("heart", { size: 18 }));
  const shellNum = h("span", { class: "num" }, "0");
  const shellEl = h("span", { class: "hud-stat", "aria-label": "Shells" }, icon("shell", { size: 18 }), shellNum);
  const timeNum = h("span", { class: "num" }, "4:00");
  const timeEl = h("span", { class: "hud-stat", "aria-label": "Time left" }, icon("clock", { size: 18 }), timeNum);
  const dashEl = h("span", { class: "dash", "aria-label": "Dash" }, icon("zap", { size: 16 }), h("span", {}, "Dash"));
  const hud = h("div", { class: "hud glass", "data-testid": "hud", "aria-live": "off" }, hearts, shellEl, timeEl, dashEl);
  let lastHud = "", prevHp = 3, prevShells = 0;
  const stage = h("div", { id: "stage", "data-testid": "stage" });
  const pauseBtn = h("button", { class: "icon-btn hud-pause", "aria-label": "Pause" }, icon("pause"));
  app.replaceChildren(stage, hud, pauseBtn);
  document.body.classList.add("in-run");
  const { launchRun } = await import("./game/run.js");
  const run = await launchRun(stage, {
    cfg, ghost: b.replay,
    hooks: {
      onHud: (s) => {
        const key = `${s.hp}|${s.shells}|${s.secondsLeft}|${s.dashReady}`;
        if (key === lastHud) return;
        if (s.hp < prevHp) { hearts.classList.remove("hurt"); void hearts.offsetWidth; hearts.classList.add("hurt"); }
        if (s.shells > prevShells) { shellEl.classList.remove("bump"); void shellEl.offsetWidth; shellEl.classList.add("bump"); }
        prevHp = s.hp; prevShells = s.shells; lastHud = key;
        hearts.setAttribute("aria-label", `${s.hp} of 3 hearts`);
        [...hearts.children].forEach((el, i) => el.classList.toggle("lost", i >= s.hp));
        shellNum.textContent = String(s.shells);
        timeNum.textContent = `${Math.floor(s.secondsLeft / 60)}:${String(s.secondsLeft % 60).padStart(2, "0")}`;
        timeEl.classList.toggle("low", s.secondsLeft <= 30);
        dashEl.classList.toggle("ready", s.dashReady);
      },
      onDowned: (canRevive) => renderDowned(canRevive, () => run.revive()),
      onEnd: (result, replay) => { audio.setDanger(0); run.destroy(); document.body.classList.remove("in-run"); renderSeal(src, b, result, replay); },
    },
  });
  pauseBtn.onclick = () => run.togglePause();
  window.addEventListener("driftmail:pause", onPause);
  function onPause(e: Event): void {
    const paused = (e as CustomEvent<boolean>).detail;
    document.querySelector(".overlay.pause")?.remove();
    audio.fadeTo(paused ? 0.25 : 1, 0.5);
    if (!paused) return;
    const resume = h("button", { class: "btn-primary" }, "Resume");
    const quit = h("button", { class: "btn-ghost" }, "Abandon run");
    const ov = h("div", { class: "overlay pause" }, h("section", { class: "glass panel" }, h("h2", {}, "Paused"), h("div", { class: "row" }, resume, quit)));
    resume.onclick = () => run.togglePause();
    quit.onclick = () => { window.removeEventListener("driftmail:pause", onPause); audio.setDanger(0); run.destroy(); document.body.classList.remove("in-run"); renderHome(); };
    app.append(ov); springIn(ov.firstElementChild as HTMLElement); resume.focus();
  }
}

function renderDowned(canRevive: boolean, revive: () => void): void {
  if (!canRevive) return;
  const btn = h("button", { class: "btn-primary", "data-testid": "revive" }, "Revive (watch a short ad)");
  const no = h("button", { class: "btn-ghost" }, "Let it sink");
  const ov = h("div", { class: "overlay" }, h("section", { class: "glass panel" }, h("h2", {}, "Capsized"), h("p", { class: "muted" }, "One revive per run."), h("div", { class: "row" }, btn, no)));
  btn.onclick = async () => {
    btn.disabled = true;
    const { showRewardedAd } = await import("./ads.js");
    const ok = await showRewardedAd();
    ov.remove();
    if (ok) revive();
  };
  no.onclick = () => ov.remove();
  app.append(ov); springIn(ov.firstElementChild as HTMLElement); btn.focus();
}

function renderSeal(src: BottleSource, parent: Bottle, result: RunResult, replay: Replay): void {
  const titles: Record<string, string> = { cove: "Reached the cove", tide: "Outlasted the tide", wrecked: "Wrecked" };
  let kind: PlacementKind = "urchin";
  let spot: { tx: number; ty: number } | null = null;
  const level = generateLevel(replay.cfg.levelSeed, replay.cfg.tide, replay.cfg.placements);
  const kinds = h("div", { class: "kinds", role: "radiogroup", "aria-label": "Trap or gift to leave" });
  for (const k of [...TRAP_KINDS, ...GIFT_KINDS]) {
    const b = h("button", { class: `kind ${k === kind ? "on" : ""}`, role: "radio", "aria-checked": k === kind ? "true" : "false", title: DESC[k] }, LABEL[k]);
    b.onclick = () => { kind = k; kinds.querySelectorAll(".kind").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b ? "true" : "false"); }); drawMap(); };
    kinds.append(b);
  }
  const map = h("canvas", { class: "minimap", width: level.cols * 6, height: level.rows * 6, "aria-label": "Tap where to place it", "data-testid": "minimap" });
  const ctx = map.getContext("2d") as CanvasRenderingContext2D;
  const css = getComputedStyle(document.documentElement);
  function drawMap(): void {
    ctx.clearRect(0, 0, map.width, map.height);
    for (let y = 0; y < level.rows; y++) for (let x = 0; x < level.cols; x++) {
      ctx.fillStyle = level.solid[y * level.cols + x] ? css.getPropertyValue("--dm-bg-elevated") : "rgba(60,231,240,0.10)";
      ctx.fillRect(x * 6, y * 6, 6, 6);
    }
    ctx.fillStyle = "#5EF2A6"; ctx.fillRect(level.cove.tx * 6, level.cove.ty * 6, 6, 6);
    ctx.fillStyle = "#F2FBFF"; ctx.fillRect(level.start.tx * 6, level.start.ty * 6, 6, 6);
    if (spot) { ctx.fillStyle = (GIFT_KINDS as readonly string[]).includes(kind) ? "#5EF2A6" : "#FF6B6B"; ctx.beginPath(); ctx.arc(spot.tx * 6 + 3, spot.ty * 6 + 3, 5, 0, Math.PI * 2); ctx.fill(); }
  }
  map.onclick = (e) => {
    const r = map.getBoundingClientRect();
    const tx = Math.floor(((e.clientX - r.left) / r.width) * level.cols), ty = Math.floor(((e.clientY - r.top) / r.height) * level.rows);
    const open = !level.solid[ty * level.cols + tx] && Math.abs(tx - level.start.tx) + Math.abs(ty - level.start.ty) > 4;
    if (open) { spot = { tx, ty }; drawMap(); audio.play("tap"); seal.disabled = false; }
  };
  drawMap();
  const note = h("input", { class: "field", maxlength: 40, placeholder: "A note for the next sailor (40 chars)", "aria-label": "Note", "data-testid": "note-input" });
  const counter = h("span", { class: "muted small num" }, "0/40");
  note.oninput = () => { counter.textContent = `${note.value.length}/40`; };
  const friend = h("input", { type: "checkbox", id: "friend" });
  const seal = h("button", { class: "btn-primary", disabled: true, "data-testid": "seal" }, "Seal the bottle");
  const skip = h("button", { class: "btn-ghost" }, "Don't seal");
  skip.onclick = () => renderHome();
  seal.onclick = async () => {
    if (!spot) return;
    seal.disabled = true;
    try { audio.play("swell"); haptic([10, 60, 30]); } catch (err) { console.warn("seal feedback failed", err); } // feedback must never block the seal
    try {
      const out = await src.seal({ parentId: parent.id === "root" ? null : parent.id, replay, result, placement: { kind, ...spot }, note: note.value, forFriend: friend.checked });
      renderSealed(out.bottle, out.shareUrl);
    } catch (err) {
      seal.disabled = false;
      seal.textContent = `Couldn't seal: ${(err as Error).message}. Try again`;
    }
  };
  screen(h("section", { class: "glass panel seal" },
    h("p", { class: "eyebrow" }, titles[result.outcome] ?? result.outcome),
    h("div", { class: "stats" },
      h("div", {}, h("strong", { class: "num", "data-testid": "score" }, String(result.score)), h("span", { class: "muted small" }, "score")),
      h("div", {}, h("strong", { class: "num" }, String(result.shells)), h("span", { class: "muted small" }, "shells")),
      h("div", {}, h("strong", { class: "num" }, `${Math.floor(result.ticks / 60)}s`), h("span", { class: "muted small" }, "afloat"))),
    h("h2", {}, "Seal a bottle for the next sailor"),
    kinds, map, h("div", { class: "row" }, note, counter),
    h("label", { class: "check", for: "friend" }, friend, " Seal it for a friend (share link, only they can catch it first)"),
    h("div", { class: "row" }, seal, skip)));
}

function renderSealed(b: Bottle, shareUrl?: string): void {
  const home = h("button", { class: "btn-primary" }, "Back to shore");
  home.onclick = () => renderHome();
  const share = shareUrl ? h("div", { class: "share" }, h("input", { class: "field", readonly: true, value: shareUrl, "aria-label": "Share link", "data-testid": "share-url" }),
    (() => { const c = h("button", { class: "btn-glass" }, "Copy"); c.onclick = () => { void navigator.clipboard?.writeText(shareUrl); c.textContent = "Copied"; audio.play("chime"); }; return c; })()) : null;
  screen(h("section", { class: "glass panel" }, h("h2", {}, "Bottle sealed"), h("p", { class: "muted" }, `It drifts at depth ${b.depth}. If nobody catches it within 72 hours it washes ashore.`), share, h("div", { class: "row" }, home)));
}

function renderSettings(): void {
  const s = getSettings();
  const slider = (key: "music" | "effects" | "ui", label: string) => {
    const i = h("input", { type: "range", min: 0, max: 1, step: 0.05, value: s[key], "aria-label": `${label} volume` });
    i.oninput = () => { updateSettings({ [key]: Number(i.value) }); if (key !== "music") audio.play(key === "ui" ? "tap" : "shell"); };
    return h("label", { class: "slider" }, h("span", {}, label), i);
  };
  const toggle = (key: "reducedMotion" | "lowFx" | "muted" | "haptics", label: string) => {
    const i = h("input", { type: "checkbox", checked: s[key] });
    i.onchange = () => updateSettings({ [key]: i.checked });
    return h("label", { class: "check" }, i, ` ${label}`);
  };
  const theme = h("button", { class: "btn-glass", "data-testid": "theme" }, s.theme === "dark" ? "Light theme" : "Dark theme");
  theme.onclick = () => { updateSettings({ theme: getSettings().theme === "dark" ? "light" : "dark" }); renderSettings(); };
  const back = h("button", { class: "btn-primary" }, "Done");
  back.onclick = () => renderHome();
  screen(h("section", { class: "glass panel settings" }, h("h2", {}, "Settings"),
    slider("music", "Music"), slider("effects", "Effects"), slider("ui", "Interface"),
    toggle("muted", "Mute all"), toggle("reducedMotion", "Reduce motion (no shake, parallax or heavy particles)"),
    toggle("lowFx", "Low effects (no blur)"), toggle("haptics", "Haptics"),
    h("div", { class: "row" }, theme, back)));
}

// Returning from Stripe Checkout or a magic link.
const qs = new URLSearchParams(location.search);
if (qs.has("purchase") || qs.has("signin")) {
  const kind = qs.get("purchase") ?? `signin-${qs.get("signin")}`;
  history.replaceState(null, "", location.pathname);
  void refreshMe().then((me) => {
    const msg = kind === "success" ? (me?.adFree ? "Thank you! Ads are off everywhere." : "Purchase received. It may take a moment to appear.")
      : kind === "signin-ok" ? "Signed in. Your purchases are restored." : kind === "signin-expired" ? "That link expired. Ask for a new one." : "Checkout cancelled.";
    toast(msg);
    if (kind === "success") { audio.unlock(); audio.play("chime"); haptic([20, 40, 20]); }
  });
} else void refreshMe();

function toast(text: string): void {
  const t = h("div", { class: "toast glass", role: "status", "data-testid": "toast" }, text);
  document.body.append(t);
  springIn(t, { from: -12 });
  setTimeout(() => t.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" }).finished.then(() => t.remove()), 4200);
}

renderHome();
