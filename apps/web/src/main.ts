import { tokensCss } from "@driftmail/ui";
import "./styles.css";

const style = document.createElement("style");
style.textContent = tokensCss();
document.head.prepend(style);

const app = document.querySelector<HTMLElement>("#app");
if (app) {
  app.innerHTML = `<section class="glass panel enter"><h1>Driftmail</h1><p class="muted">A message-in-a-bottle roguelite. Phase 1 scaffold.</p><button class="btn-primary">Cast off</button></section>`;
}
