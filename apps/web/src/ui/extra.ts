import { h, esc } from "./dom.js";
import { springIn } from "./spring.js";
import { api, cachedMe, refreshMe, owns } from "../account.js";
import { getSettings, updateSettings, haptic } from "../settings.js";
import { audio } from "../audio.js";

type Back = () => void;
const SHOP = [
  { sku: "skin_coral", name: "Coral Bottle", price: "$1.99", blurb: "A warm coral boat and glow." },
  { sku: "skin_aurora", name: "Aurora Bottle", price: "$2.99", blurb: "Shifting green-violet light." },
  { sku: "captains_log", name: "Captain's Log", price: "$4.99", blurb: "Season pass: chain history, extra note styles." },
  { sku: "supporter", name: "Supporter pack", price: "$6.99", blurb: "Removes ads everywhere. Revives are free." },
] as const;

function mount(app: HTMLElement, panel: HTMLElement): void {
  app.replaceChildren(panel);
  springIn(panel);
}

export async function renderShop(app: HTMLElement, back: Back): Promise<void> {
  const list = h("div", { class: "list" });
  const status = h("p", { class: "muted small", role: "status" }, "Test mode: use card 4242 4242 4242 4242. No real charges.");
  const done = h("button", { class: "btn-primary" }, "Done");
  done.onclick = back;
  mount(app, h("section", { class: "glass panel" }, h("h2", {}, "Shop"), status, list, h("div", { class: "row" }, done)));
  await refreshMe();
  for (const item of SHOP) {
    const have = owns(item.sku);
    const buy = h("button", { class: have ? "btn-glass" : "btn-primary", "data-testid": `buy-${item.sku}`, disabled: have && item.sku !== "skin_coral" && item.sku !== "skin_aurora" }, have ? (item.sku.startsWith("skin") ? (getSettings().skin === item.sku ? "Equipped" : "Equip") : "Owned") : item.price);
    buy.onclick = async () => {
      if (have && item.sku.startsWith("skin")) { updateSettings({ skin: getSettings().skin === item.sku ? "default" : item.sku }); void renderShop(app, back); return; }
      buy.disabled = true; buy.textContent = "Opening checkout...";
      try {
        const { url } = await api<{ url: string }>("/pay/checkout", { method: "POST", body: JSON.stringify({ sku: item.sku }) });
        location.assign(url);
      } catch (e) { buy.disabled = false; buy.textContent = item.price; status.textContent = `Checkout unavailable: ${(e as Error).message}`; }
    };
    list.append(h("div", { class: "item glass-inset" }, h("div", {}, h("strong", {}, item.name), h("p", { class: "muted small" }, item.blurb)), buy));
  }
}

export async function renderSignIn(app: HTMLElement, back: Back): Promise<void> {
  const me = cachedMe();
  const email = h("input", { class: "field", type: "email", placeholder: "you@example.com", "aria-label": "Email", autocomplete: "email", "data-testid": "email" });
  const send = h("button", { class: "btn-primary", "data-testid": "send-link" }, "Email me a sign-in link");
  const msg = h("p", { class: "muted small", role: "status" }, me?.email ? `Signed in as ${me.email}. Purchases follow you to any device.` : "Optional. Sign in with email so your purchases restore on any device.");
  const close = h("button", { class: "btn-ghost" }, "Back");
  close.onclick = back;
  send.onclick = async () => {
    send.disabled = true;
    try {
      const r = await api<{ sent: boolean; devLink?: string }>("/auth/magic", { method: "POST", body: JSON.stringify({ email: email.value }) });
      if (r.devLink) { msg.innerHTML = `Preview build: no email provider, so here is your link. <a href="${esc(r.devLink)}" data-testid="dev-link">Sign in</a>`; }
      else msg.textContent = "Check your inbox. The link expires in 15 minutes.";
    } catch (e) { msg.textContent = (e as Error).message; send.disabled = false; }
  };
  mount(app, h("section", { class: "glass panel" }, h("h2", {}, "Sign in"), msg, h("div", { class: "row" }, email), h("div", { class: "row" }, send, close)));
}

export async function renderLeaderboards(app: HTMLElement, back: Back): Promise<void> {
  const tabs = h("div", { class: "kinds", role: "tablist" });
  const list = h("ol", { class: "board scroller", "data-testid": "board" });
  const done = h("button", { class: "btn-primary" }, "Done");
  done.onclick = back;
  mount(app, h("section", { class: "glass panel" }, h("h2", {}, "Leaderboards"), tabs, list, h("div", { class: "row" }, done)));
  let data: Record<string, { name: string; value: number }[]> = {};
  try { data = await api("/leaderboards"); } catch { list.replaceChildren(h("li", { class: "muted" }, "Leaderboards need a connection.")); return; }
  const show = (key: string) => {
    tabs.querySelectorAll(".kind").forEach((t) => t.classList.toggle("on", (t as HTMLElement).dataset.k === key));
    const rows = data[key] ?? [];
    list.replaceChildren(...(rows.length ? rows.map((r, i) => h("li", { class: "num" }, h("span", { class: "rank" }, String(i + 1)), h("span", { class: "who" }, r.name || "(no note)"), h("strong", {}, String(r.value)))) : [h("li", { class: "muted" }, "Nothing yet. Be first.")]));
  };
  for (const [k, label] of [["chain", "Longest chain"], ["caught", "Most caught"], ["tideScores", "Today's Tide"]] as const) {
    const t = h("button", { class: "kind", role: "tab", "data-k": k }, label);
    t.onclick = () => show(k);
    tabs.append(t);
  }
  show("chain");
}

export async function renderChain(app: HTMLElement, bottleId: string, back: Back): Promise<void> {
  const list = h("ol", { class: "chain scroller", "data-testid": "chain" });
  const done = h("button", { class: "btn-primary" }, "Back");
  done.onclick = back;
  mount(app, h("section", { class: "glass panel" }, h("h2", {}, "Ancestry"), list, h("div", { class: "row" }, done)));
  try {
    const { chain, descendants } = await api<{ chain: { id: string; hop: number; note: string; score: number; outcome: string; catches: number }[]; descendants: number }>(`/bottles/${bottleId}/ancestry`);
    list.replaceChildren(...chain.map((c, i) => {
      const li = h("li", {}, h("span", { class: "hop num" }, c.hop ? `-${c.hop}` : "now"), h("span", { class: "who" }, c.note ? `\u201C${c.note}\u201D` : "(no note)"), h("span", { class: "muted small num" }, `${c.score} \u00B7 ${c.catches} caught`));
      springIn(li, { delay: Math.min(i, 12) * 40, from: 8 });
      return li;
    }), h("li", { class: "muted small" }, `${descendants} bottles have branched from this one.`));
    haptic(10); audio.play("chime");
  } catch { list.replaceChildren(h("li", { class: "muted" }, "Ancestry needs a connection.")); }
}
