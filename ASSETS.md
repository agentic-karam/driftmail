# Assets

Every asset must be original, generated, or CC0. One row per asset.

| Asset | Path | Source | Licence | Notes |
| --- | --- | --- | --- | --- |
| Ambient gradients | apps/web/src/styles.css | Original (CSS) | Original | |
| Living background (light shafts, rising bubbles) | apps/web/src/ui/ui.css | Original (CSS gradients) | Original | Disabled under reduced motion |
| UI icon set (24 line icons) and Driftmail logo mark | apps/web/src/ui/icons.ts | Original (hand-written SVG) | Original | One family, 2px stroke |
| How-to-play portraits (boat, creatures, traps, gifts) | apps/web/src/ui/help.ts | Original (hand-written SVG) | Original | Mirror the in-game art |
| Sprites: boat, ghost, drifter, snapper, lantern, urchin, whirlpool, net, mine, mending, tailwind, shell, cove, kelp, coral, particles, lights | apps/web/src/game/textures.ts | Original (procedural Canvas 2D at boot) | Original | Rasterised at up to 8x for HiDPI/4K |
| Terrain, sea floor, parallax abyss, caustics, light shafts, vignette, fog | apps/web/src/game/world.ts, textures.ts | Original (procedural Canvas 2D, seeded per level) | Original | |
| Music (generative FM mallets, pad, heartbeat, wave swells) | apps/web/src/audio.ts | Original (Web Audio synthesis, no samples) | Original | Mode and tempo change with the daily Tide |
| Sound effects (tap, chime, cork, swell, thud, shell, dash, pulse, trap, gift) and reverb impulse | apps/web/src/audio.ts | Original (Web Audio synthesis) | Original | Glue compressor + limiter on master |
