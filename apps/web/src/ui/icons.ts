/**
 * Original line icons (24x24, 2px stroke, round caps) drawn for Driftmail. One family, one stroke
 * weight, so every control reads consistently. Decorative by default (aria-hidden).
 */
const P: Record<string, string> = {
  heart: '<path d="M12 20s-7-4.4-9.2-8.6C1.3 8.4 3 5 6.4 5c2 0 3.3 1.1 5.6 3.4C14.3 6.1 15.6 5 17.6 5 21 5 22.7 8.4 21.2 11.4 19 15.6 12 20 12 20Z"/>',
  shell: '<path d="M12 4 4 18h16L12 4Z"/><path d="M12 6v12M12 6l-4 12M12 6l4 12"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  zap: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  play: '<path d="M7 4.5v15l12-7.5-12-7.5Z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.6 7.6 0 0 0 7 6.5l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.6-1.5l2.4 1 2-3.4-2-1.6Z"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4Z"/><path d="M8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8.5 20h7M10 17h4"/>',
  bag: '<path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/>',
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.3-2.5 4"/><path d="M12 17.2v.1"/>',
  wave: '<path d="M2.5 9c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 2.5-2M2.5 15c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 2.5-2"/>',
  offline: '<path d="M3 3l18 18"/><path d="M8.5 16.5a5 5 0 0 1 7 0M5 12.8a10 10 0 0 1 4-2.4M19 12.8a10 10 0 0 0-2.3-1.6M2 9.3a15 15 0 0 1 4.2-2.6M22 9.3A15 15 0 0 0 11 5.1"/><circle cx="12" cy="20" r=".6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  touch: '<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.5a6 6 0 0 1-5-2.7L4 15.6a1.5 1.5 0 0 1 2.4-1.8L9 16.5"/>',
  gamepad: '<path d="M7 8h10a4.5 4.5 0 0 1 4.4 5.4l-.7 3.6a2.5 2.5 0 0 1-4.3 1.2L14.5 16h-5l-1.9 2.2a2.5 2.5 0 0 1-4.3-1.2l-.7-3.6A4.5 4.5 0 0 1 7 8Z"/><path d="M8 11v3M6.5 12.5h3M15.5 12h.01M17.5 13.5h.01"/>',
  mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v3"/>',
  seal: '<path d="M12 3c-3 4-6 6.5-6 10.5a6 6 0 0 0 12 0C18 9.5 15 7 12 3Z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5"/>',
};

export type IconName = keyof typeof P;

export function icon(name: string, opts: { size?: number; label?: string; cls?: string } = {}): SVGSVGElement {
  const wrap = document.createElement("span");
  const a11y = opts.label ? `role="img" aria-label="${opts.label}"` : 'aria-hidden="true" focusable="false"';
  wrap.innerHTML = `<svg class="ico ${opts.cls ?? ""}" ${a11y} width="${opts.size ?? 20}" height="${opts.size ?? 20}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[name] ?? ""}</svg>`;
  return wrap.firstElementChild as SVGSVGElement;
}

/** The Driftmail mark: a corked bottle with a rolled note, as inline SVG (crisp at any DPI). */
export function logoMark(size = 96): SVGSVGElement {
  const wrap = document.createElement("span");
  wrap.innerHTML = `<svg class="logo-mark" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 96 96">
  <defs>
    <linearGradient id="lm-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9FF7FF" stop-opacity=".85"/><stop offset=".55" stop-color="#3CE7F0" stop-opacity=".35"/><stop offset="1" stop-color="#5EF2A6" stop-opacity=".55"/></linearGradient>
    <linearGradient id="lm-note" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#D9C39A"/><stop offset=".5" stop-color="#FFF3DA"/><stop offset="1" stop-color="#D9C39A"/></linearGradient>
    <radialGradient id="lm-glow" cx=".5" cy=".55" r=".5"><stop offset="0" stop-color="#3CE7F0" stop-opacity=".55"/><stop offset="1" stop-color="#3CE7F0" stop-opacity="0"/></radialGradient>
  </defs>
  <circle cx="48" cy="52" r="44" fill="url(#lm-glow)"/>
  <g transform="rotate(-24 48 50)">
    <rect x="41" y="14" width="14" height="11" rx="3" fill="#C99B6D"/>
    <path d="M42 24h12v8c8 3 13 9 13 18v22a9 9 0 0 1-9 9H38a9 9 0 0 1-9-9V50c0-9 5-15 13-18v-8Z" fill="url(#lm-glass)" stroke="#E9FDFF" stroke-opacity=".7" stroke-width="1.5"/>
    <rect x="37" y="46" width="22" height="26" rx="3" fill="url(#lm-note)"/>
    <path d="M41 53h14M41 58h14M41 63h9" stroke="#8A6A3F" stroke-opacity=".55" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M35 44c1-5 4-8 8-9" stroke="#fff" stroke-opacity=".8" stroke-width="2.4" stroke-linecap="round" fill="none"/>
  </g>
</svg>`;
  return wrap.firstElementChild as SVGSVGElement;
}
