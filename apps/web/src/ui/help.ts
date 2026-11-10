import { h } from "./dom.js";
import { icon } from "./icons.js";
import { springIn } from "./spring.js";

/** Small inline-SVG portraits of each game piece, matching the in-game art. */
const ART: Record<string, string> = {
  player: '<path d="M2 18h28l-6 9H8z" fill="#EAF8FF"/><path d="M2 18h14L8 27z" fill="#BFDCEB"/><path d="M16 2v16l11-2z" fill="#7FF3FA"/><path d="M16 2v16l-7-2z" fill="#20B9C8"/>',
  ghost: '<g opacity=".7"><path d="M2 18h28l-6 9H8z" fill="#C9D8E6"/><path d="M16 2v16l11-2z" fill="#D5E3F0"/><path d="M16 2v16l-7-2z" fill="#9DB2C6"/></g>',
  cove: '<circle cx="16" cy="16" r="14" fill="#5EF2A6" opacity=".18"/><circle cx="16" cy="16" r="10" fill="none" stroke="#8DFFC6" stroke-width="2.4"/><circle cx="16" cy="16" r="6" fill="none" stroke="#8DFFC6" stroke-width="1.4" stroke-dasharray="3 3"/>',
  shell: '<path d="M16 28 5 13Q16 0 27 13z" fill="#F5C796"/><path d="M16 27V6M16 27 10 8M16 27l6-19M16 27 6 11M16 27l10-16" stroke="#B87A45" stroke-width="1" opacity=".6"/>',
  drifter: '<path d="M4 16Q4 3 16 3t12 13q-6 3-12 1-6 2-12-1z" fill="#C58CFF"/><path d="M8 17c-2 5 2 7 0 12M13 17c-2 5 2 7 0 12M18 17c-2 5 2 7 0 12M23 17c-2 5 2 7 0 12" stroke="#DDB8FF" stroke-width="1.4" fill="none"/><ellipse cx="11" cy="8" rx="3" ry="1.6" fill="#fff" opacity=".7"/>',
  snapper: '<path d="M2 16Q10 4 22 9v14Q10 28 2 16z" fill="#FF7A70"/><path d="M21 16 31 6l-2 10 2 10z" fill="#E0505A"/><circle cx="8" cy="13" r="2.6" fill="#fff"/><circle cx="7.4" cy="13" r="1.4" fill="#06121F"/>',
  lantern: '<circle cx="16" cy="16" r="14" fill="#FFB547" opacity=".25"/><circle cx="16" cy="16" r="8" fill="#FFB547" opacity=".55"/><circle cx="16" cy="16" r="4" fill="#FFF6E0"/>',
  urchin: '<g stroke="#FF8A8A" stroke-width="1.6"><path d="M16 1v30M1 16h30M5 5l22 22M27 5 5 27M10 2l12 28M22 2 10 30M2 10l28 12M30 10 2 22"/></g><circle cx="16" cy="16" r="7" fill="#3A2758"/>',
  whirlpool: '<path d="M16 16m-3 0a3 3 0 1 1 6 0 6 6 0 1 1-12 0 9 9 0 1 1 18 0 12 12 0 1 1-24 0" fill="none" stroke="#3CE7F0" stroke-width="2"/>',
  net: '<g stroke="#DCF0FA" stroke-width="1.2"><path d="M2 2v28M9 2v28M16 2v28M23 2v28M30 2v28M2 2h28M2 9h28M2 16h28M2 23h28M2 30h28"/></g><circle cx="2" cy="2" r="2" fill="#E8C77A"/><circle cx="30" cy="30" r="2" fill="#E8C77A"/>',
  mine: '<g stroke="#5B6D80" stroke-width="2.4"><path d="M16 2v6M16 24v6M2 16h6M24 16h6M6 6l4 4M22 22l4 4M26 6l-4 4M6 26l4-4"/></g><circle cx="16" cy="16" r="10" fill="#2A3A4D"/><circle cx="16" cy="16" r="3" fill="#FF6B6B"/>',
  mending: '<path d="M16 28C0 17 6 3 16 10 26 3 32 17 16 28z" fill="#5EF2A6"/><ellipse cx="10" cy="11" rx="2.6" ry="1.6" fill="#fff" opacity=".7"/>',
  tailwind: '<g stroke="#7DFFC0" stroke-width="2.6" fill="none" stroke-linecap="round"><path d="M3 8h18a3 3 0 1 0-3-3M7 16h20a3 3 0 1 1-3 3M3 24h14"/></g>',
};
function art(name: string, label: string): HTMLElement {
  const s = document.createElement("span");
  s.className = "art";
  s.innerHTML = `<svg viewBox="0 0 32 32" width="40" height="40" role="img" aria-label="${label}">${ART[name] ?? ""}</svg>`;
  return s;
}

function card(name: string, title: string, body: string, tone: "good" | "bad" | "neutral" = "neutral"): HTMLElement {
  return h("li", { class: `legend ${tone}` }, art(name, title), h("div", {}, h("strong", {}, title), h("p", { class: "muted small" }, body)));
}

function section(id: string, title: string, ...kids: HTMLElement[]): HTMLElement {
  return h("section", { class: "help-sec", id, "aria-labelledby": `${id}-h` }, h("h3", { id: `${id}-h` }, title), ...kids);
}

/**
 * "How to play": what the game is, the loop, controls for every input, and a legend of every
 * creature, trap and gift. Tabs jump between sections; Escape or the button closes it.
 */
export function renderHelp(app: HTMLElement, back: () => void, opts: { firstRun?: boolean; onStart?: () => void } = {}): void {
  const steps = [
    ["Catch", "You pick up a bottle another player sealed. Its level, traps and note come with it."],
    ["Uncork", "Read their note and see what they hid for you: a trap, or a gift."],
    ["Sail", "Steer your paper boat to the glowing cove. Grab shells, dodge creatures. Their ghost sails beside you."],
    ["Seal", "Pick a trap or gift, place it on the map, write a 40-character note, and send it on."],
  ] as const;
  const loop = h("ol", { class: "loop" }, ...steps.map(([t, d], i) => h("li", {}, h("span", { class: "step-n num" }, String(i + 1)), h("div", {}, h("strong", {}, t), h("p", { class: "muted small" }, d)))));

  const ctl = (ico: string, title: string, rows: [string, string][]) =>
    h("div", { class: "ctl glass-inset" }, h("div", { class: "ctl-h" }, icon(ico, { size: 22 }), h("strong", {}, title)),
      h("dl", {}, ...rows.flatMap(([k, v]) => [h("dt", {}, k), h("dd", { class: "muted" }, v)])));
  const controls = h("div", { class: "ctl-grid" },
    ctl("keyboard", "Keyboard", [["W A S D / Arrows", "Steer"], ["Space / Shift", "Dash"], ["Esc / P", "Pause"]]),
    ctl("mouse", "Mouse", [["Hold left button", "Sail toward the pointer"], ["Right click", "Dash"]]),
    ctl("touch", "Touch", [["Drag anywhere", "Virtual stick"], ["Tap lower right", "Dash"], ["II button", "Pause"]]),
    ctl("gamepad", "Gamepad", [["Left stick / D-pad", "Steer"], ["A / R1", "Dash"], ["Start", "Pause"]]),
  );

  const nav = h("nav", { class: "help-tabs", "aria-label": "Help sections" });
  const body = h("div", { class: "help-body", tabindex: "0" },
    section("h-what", "What is Driftmail?",
      h("p", {}, "A message-in-a-bottle roguelite played with strangers. Every run starts from a bottle the last player sealed, and ends with you sealing one for the next. Short runs of about four minutes; bottles link into long chains."),
      loop),
    section("h-goal", "How to win a run",
      h("ul", { class: "facts" },
        h("li", {}, art("cove", "The cove"), h("span", {}, h("strong", {}, "Reach the glowing cove"), " for the biggest score.")),
        h("li", {}, art("shell", "Shell"), h("span", {}, h("strong", {}, "Collect shells"), " along the way for bonus points.")),
        h("li", {}, icon("heart", { size: 28, cls: "danger" }), h("span", {}, h("strong", {}, "You have 3 hearts."), " Lose them all and you capsize (one revive per run).")),
        h("li", {}, icon("clock", { size: 28 }), h("span", {}, h("strong", {}, "Outlast the tide:"), " if time runs out you still score what you survived.")),
        h("li", {}, art("ghost", "Ghost"), h("span", {}, h("strong", {}, "The ghost"), " is the previous sailor's exact run, replayed. Follow it, or find a better line.")))),
    section("h-controls", "Controls", controls),
    section("h-creatures", "Creatures",
      h("ul", { class: "legend-list" },
        card("drifter", "Drifter jellyfish", "Drifts in random directions. Brush it and you lose a heart.", "bad"),
        card("snapper", "Snapper", "Lunges at you when you come close. Dash past it or keep your distance.", "bad"),
        card("lantern", "Lantern", "Sits still and pulses an expanding ring. Slip through when the ring has passed.", "bad"))),
    section("h-traps", "Traps and gifts",
      h("p", { class: "muted small" }, "Players leave these for each other. Older ones keep drifting down the chain."),
      h("ul", { class: "legend-list" },
        card("urchin", "Urchin", "Spines. Touch it and lose a heart.", "bad"),
        card("whirlpool", "Whirlpool", "Drags boats in. The eye hurts. Dash out.", "bad"),
        card("net", "Drift net", "Slows you to a crawl for a while.", "bad"),
        card("mine", "Sea mine", "Arms when you get close and bursts after a beat. Keep moving.", "bad"),
        card("mending", "Mending shell", "Heals one heart.", "good"),
        card("tailwind", "Tailwind", "A burst of speed for four seconds.", "good"))),
    section("h-tides", "Tides, chains and friends",
      h("ul", { class: "facts" },
        h("li", {}, icon("wave", { size: 28 }), h("span", {}, h("strong", {}, "Daily Tide."), " Every UTC day the sea changes for everyone: fog, riptides, swarms and more.")),
        h("li", {}, icon("seal", { size: 28 }), h("span", {}, h("strong", {}, "Chains."), " Bottles link into chains. Leaderboards track the longest chain survived and the most-caught bottle.")),
        h("li", {}, icon("clock", { size: 28 }), h("span", {}, h("strong", {}, "72-hour tide."), " A bottle nobody catches within 72 hours washes ashore and is archived.")),
        h("li", {}, icon("link", { size: 28 }), h("span", {}, h("strong", {}, "Seal it for a friend."), " Get a private link so only they can catch it first.")),
        h("li", {}, icon("offline", { size: 28 }), h("span", {}, h("strong", {}, "Offline practice."), " Install the app and practise anywhere, no connection needed."))),
    ),
  );
  for (const [id, label] of [["h-what", "Basics"], ["h-goal", "Goal"], ["h-controls", "Controls"], ["h-creatures", "Creatures"], ["h-traps", "Traps & gifts"], ["h-tides", "Tides"]] as const) {
    const b = h("button", { class: "tab", type: "button" }, label);
    b.onclick = () => body.querySelector(`#${id}`)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    nav.append(b);
  }
  const close = h("button", { class: "icon-btn", "aria-label": "Close help", "data-testid": "help-close" }, icon("close"));
  close.onclick = back;
  const actions = h("div", { class: "row" });
  if (opts.onStart) {
    const go = h("button", { class: "btn-primary", "data-testid": "help-start" }, opts.firstRun ? "Got it, catch a bottle" : "Catch a bottle");
    go.onclick = () => opts.onStart?.();
    actions.append(go);
  }
  if (!opts.onStart) {
    const done = h("button", { class: "btn-primary" }, "Back");
    done.onclick = back;
    actions.append(done);
  }
  try { localStorage.setItem("driftmail.helpSeen", "1"); } catch { /* private mode */ }
  const panel = h("section", { class: "glass panel help", role: "dialog", "aria-modal": "false", "aria-labelledby": "help-title", "data-testid": "help" },
    h("header", { class: "help-head" }, h("div", {}, h("p", { class: "eyebrow" }, opts.firstRun ? "Welcome aboard" : "Field guide"), h("h2", { id: "help-title" }, "How to play")), close),
    nav, body, actions);
  app.replaceChildren(panel);
  springIn(panel);
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { document.removeEventListener("keydown", onKey); back(); } };
  document.addEventListener("keydown", onKey);
  (opts.onStart ? actions.firstElementChild as HTMLElement : close).focus();
}

export function helpSeen(): boolean {
  try { return localStorage.getItem("driftmail.helpSeen") === "1"; } catch { return true; }
}
