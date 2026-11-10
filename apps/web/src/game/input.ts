import { dirTo, encodeInput } from "@driftmail/sim";

/**
 * Unified input: keyboard, mouse (hold to steer toward the pointer), touch virtual stick, and
 * gamepad. Everything collapses to one byte per tick, which is what the replay records.
 */
export class InputHub {
  private keys = new Set<string>();
  private pointer: { id: number; x: number; y: number; ox: number; oy: number; touch: boolean } | null = null;
  private dashQueued = false;
  private reviveQueued = false;
  private playerScreen = { x: 0, y: 0 };
  private disposers: (() => void)[] = [];
  /** Virtual-stick state for rendering. */
  stick: { active: boolean; ox: number; oy: number; x: number; y: number } = { active: false, ox: 0, oy: 0, x: 0, y: 0 };
  lastDevice: "keyboard" | "mouse" | "touch" | "gamepad" = "keyboard";
  onPause: (() => void) | null = null;

  constructor(private readonly el: HTMLElement) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, type: K, fn: (e: WindowEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      t.addEventListener(type, fn as EventListener, opts);
      this.disposers.push(() => t.removeEventListener(type, fn as EventListener));
    };
    on(window, "keydown", (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.lastDevice = "keyboard";
      if (e.code === "Space" || e.code === "ShiftLeft" || e.code === "KeyJ") this.dashQueued = true;
      if (e.code === "Escape" || e.code === "KeyP") this.onPause?.();
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    });
    on(window, "keyup", (e) => this.keys.delete(e.code));
    on(window, "blur", () => { this.keys.clear(); this.pointer = null; this.stick.active = false; });
    on(el, "pointerdown", (e) => {
      const touch = e.pointerType !== "mouse";
      if (!touch && e.button === 2) { this.dashQueued = true; return; }
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      if (touch && x > r.width * 0.6 && y > r.height * 0.55) { this.dashQueued = true; return; } // dash zone
      this.pointer = { id: e.pointerId, x, y, ox: x, oy: y, touch };
      this.lastDevice = touch ? "touch" : "mouse";
      if (touch) this.stick = { active: true, ox: x, oy: y, x, y };
      el.setPointerCapture?.(e.pointerId);
    });
    on(el, "pointermove", (e) => {
      if (!this.pointer || e.pointerId !== this.pointer.id) return;
      const r = el.getBoundingClientRect();
      this.pointer.x = e.clientX - r.left;
      this.pointer.y = e.clientY - r.top;
      if (this.pointer.touch) { this.stick.x = this.pointer.x; this.stick.y = this.pointer.y; }
    });
    const up = (e: PointerEvent) => {
      if (this.pointer && e.pointerId === this.pointer.id) { this.pointer = null; this.stick.active = false; }
    };
    on(el, "pointerup", up);
    on(el, "pointercancel", up);
    on(el, "contextmenu", (e) => e.preventDefault());
  }

  setPlayerScreen(x: number, y: number): void {
    this.playerScreen = { x, y };
  }
  queueRevive(): void {
    this.reviveQueued = true;
  }

  /** Reads all devices and returns the input byte for this tick. */
  sample(): number {
    let vx = 0, vy = 0;
    const k = this.keys;
    if (k.has("KeyA") || k.has("ArrowLeft")) vx -= 1;
    if (k.has("KeyD") || k.has("ArrowRight")) vx += 1;
    if (k.has("KeyW") || k.has("ArrowUp")) vy -= 1;
    if (k.has("KeyS") || k.has("ArrowDown")) vy += 1;
    let mag = vx || vy ? 1 : 0;

    const pad = this.gamepad();
    if (pad) {
      const ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
      const m = Math.hypot(ax, ay);
      if (m > 0.25) { vx = ax; vy = ay; mag = m; this.lastDevice = "gamepad"; }
      const dpad = (i: number) => pad.buttons[i]?.pressed ?? false;
      if (dpad(12) || dpad(13) || dpad(14) || dpad(15)) {
        vx = (dpad(15) ? 1 : 0) - (dpad(14) ? 1 : 0);
        vy = (dpad(13) ? 1 : 0) - (dpad(12) ? 1 : 0);
        mag = 1; this.lastDevice = "gamepad";
      }
      if (this.edge(pad, 0) || this.edge(pad, 5) || this.edge(pad, 7)) this.dashQueued = true;
      if (this.edge(pad, 9)) this.onPause?.();
      if (this.edge(pad, 3)) this.reviveQueued = true;
    }

    if (this.pointer && mag === 0) {
      const p = this.pointer;
      const [bx, by] = p.touch ? [p.ox, p.oy] : [this.playerScreen.x, this.playerScreen.y];
      const ddx = p.x - bx, ddy = p.y - by;
      const m = Math.hypot(ddx, ddy);
      const dead = p.touch ? 10 : 14;
      if (m > dead) {
        vx = ddx; vy = ddy; mag = 1;
        if (p.touch) {
          const max = 56;
          if (m > max) { p.ox = p.x - (ddx / m) * max; p.oy = p.y - (ddy / m) * max; this.stick.ox = p.ox; this.stick.oy = p.oy; }
        }
      }
    }
    const dir = mag > 0 ? dirTo(Math.round(vx * 1000), Math.round(vy * 1000)) : 0;
    const byte = encodeInput(dir, mag > 0, this.dashQueued, this.reviveQueued);
    this.dashQueued = false;
    this.reviveQueued = false;
    return byte;
  }

  private prevButtons = new Map<number, boolean>();
  private edge(pad: Gamepad, i: number): boolean {
    const now = pad.buttons[i]?.pressed ?? false;
    const was = this.prevButtons.get(i) ?? false;
    this.prevButtons.set(i, now);
    return now && !was;
  }
  private gamepad(): Gamepad | null {
    if (!("getGamepads" in navigator)) return null;
    for (const p of navigator.getGamepads()) if (p && p.connected) return p;
    return null;
  }
  dispose(): void {
    this.disposers.forEach((d) => d());
  }
}
