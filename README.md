# DOOM.JS — A Raycasting FPS in pure HTML/CSS/JS

A feature-rich, DOOM-inspired first-person shooter built from scratch with a
custom raycasting engine. **No external assets and no build step** — every
texture, sprite, and sound effect is generated procedurally in the browser.
Just open `index.html`.

![DOOM.JS](https://img.shields.io/badge/engine-raycaster-red)

## ▶ Play

```bash
# any static server works, e.g.:
python3 -m http.server 8000
# then open http://localhost:8000
```

Or simply double-click `index.html`. (A server is recommended so pointer-lock
mouse-look behaves consistently.)

## Controls

| Action | Keys |
| --- | --- |
| Move / Strafe | `W` `A` `S` `D` |
| Look | Mouse (click the screen to lock) |
| Turn | `←` `→` |
| Fire | Left Click or `Ctrl` |
| Select weapon | `1`–`6` (slot `1` toggles Fist/Chainsaw) |
| Open door / use switch | `Space` or `E` |
| Run | `Shift` |
| Full-screen map | `Tab` |
| Mute | `M` |
| Pause | `P` / `Esc` |

## Features

### Engine
- **DDA raycasting renderer** with textured walls, distance + side shading, and a
  per-column z-buffer for correct sprite occlusion.
- **Animated sliding doors** that retract to reveal the room behind, with
  auto-close and locked (keycard) variants.
- **Billboarded sprites** for enemies, items, projectiles, and explosions.
- Procedural floor/ceiling gradients themed per level.

### Combat
- **7 weapons**: Fist, Pistol, Shotgun (7-pellet spread), Chaingun, Rocket
  Launcher (splash damage), Plasma Gun, and Chainsaw.
- **4 enemy types** with distinct AI: Former Human (hitscan), Imp (fireballs),
  Pinky Demon (fast melee), and a **Baron of Hell boss**.
- Line-of-sight aggro, pain states, melee/ranged/projectile attacks.
- **Explosive barrels** with chain reactions and area damage.
- Hitscan + projectile physics, blood/spark/explosion effects.

### Systems
- Health, armor (absorbs damage), and a 4-type ammo economy.
- Pickups: medikits, stimpacks, armor, ammo, weapons, and keycards.
- **Animated DOOM-style status face** that reacts to damage, kills, and pickups.
- Live **minimap** (toggle to full-screen).
- Per-level **kill / secret tracking**, scoring, and intermission stats.
- **3 levels** (Hangar → Refinery → Hell's Gate) with a boss finale.
- 4 skill levels from "I'm Too Young To Die" to "Nightmare!".
- Procedural **Web Audio** SFX and a brooding bassline soundtrack.

## Project structure

```
index.html        markup, HUD, menus
css/style.css      retro HUD + menu styling
js/audio.js        procedural sound engine (Web Audio API)
js/textures.js     procedural wall textures & all sprites
js/maps.js         level grids + entity placement
js/entities.js     enemy/item definitions and AI
js/weapons.js      weapon stats + procedural viewmodels
js/game.js         raycaster, player, combat, game loop, UI
```

## License

Original code. "DOOM" is a trademark of id Software / Bethesda; this is a
fan-made homage for educational purposes and ships with no id assets.
