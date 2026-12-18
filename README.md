# 🚀 NEON STRIKE

**A Katakis-style retro HTML5 Canvas space shooter** — no installation, no dependencies, no framework. Pure JavaScript, one canvas, zero compromises.

Play it. Shoot things. Combo everything. Warp to the next stage. Die trying.

---

## 🎮 Play Now

Just open `index.html` in any modern browser. That's it. No build step, no server, no nonsense.

```
git clone https://github.com/Ruddat/neonstrike.git
cd neonstrike
open index.html   # or just double-click it
```

---

## ✨ Features

### Weapon System (Katakis-Style Leveling)
Your ship starts with a basic laser and powers up through **5 weapon levels**. Collect powerups to switch weapons — your level carries over.

| Weapon | Behavior | Max Level Bonus |
|--------|----------|-----------------|
| **Laser** | Standard — more streams at higher levels | 6 parallel beams + rear shot |
| **Spread** | Fan of projectiles — more streams at higher levels | 7-way fan shot |
| **Plasma** | Heavy energy orbs — tracking orbs at Lv3+ | Triple orbs with homing |
| **Railgun** | Piercing beam — cuts through multiple enemies | Triple rail beams |

Death costs you one weapon level. Stay alive, stay lethal.

### Combo System
Chain kills within a 2-second window to build combos:

| Combo Kills | Multiplier |
|-------------|------------|
| 5+ | x2 |
| 10+ | x3 |
| 15+ | x4 |
| 20+ | x5 |

Every multiplier threshold also grants a **bomb fragment**. Getting hit resets your combo.

### 6 Enemy Formations
Enemies don't just trickle in — they arrive in coordinated formations:

- **V-Formation** — Classic arrowhead pattern
- **Line** — Side-by-side wall of drones
- **Circle** — Encircling ring with heavy units
- **Flanker Pair** — Two fast attackers from above and below
- **Kamikaze Wave** — Suicide ramming ships that track the player
- **Sniper Team** — Precision shooters with aimed fire

### 4 Enemy Types
- **Drone** — Standard unit, sinusoidal movement
- **Heavy** — Triple-shot, high HP, slow
- **Kamikaze** — Accelerating ram attack, no ranged fire
- **Flanker** — High-speed vertical weaving
- **Sniper** — Aimed shots directly at the player

### Boss Fights: 7 Boss Types
After enough kills per stage (starts at 25, scales +3 per stage, max 45), a boss appears. The warning screen shows its name, its type and a tip. Every boss type has its own look, movement, attacks and mechanic:

| Type | Mechanic |
|------|----------|
| **Schlachtkreuzer** | Classic bullet patterns; in phase 3 a main cannon laser with a warning line |
| **Bohr-Titan** | Throws boulders that burst into fragments, rams forward with its drill (red warning stripe) |
| **Wächter-Kern** | Eye behind 8 rotating shield nodes that absorb shots (they respawn after 7 s); aimed and sweeping lasers |
| **Waffen-Plattform** | Two destructible gun turrets with laser beams; destroying one deals bonus damage and stuns the boss |
| **Neon-Wurm** | A chain of segments that fire sideways; the head is the weak spot (x1.5 damage, body x0.6) and lunges at you |
| **Flieger-Ass** | Small and fast, homing missiles, dives across the screen along a warning stripe |
| **Brut-Mutter** | Eggs that burst into bullet rings, curving acid streams, spawns brood minions |
| **Finales Flaggschiff** | The last boss mixes attacks from all the others |

- **3 phases** per boss (at 66 % and 33 % HP), each with its own attack set. Attacks are picked at random, never the same one twice in a row
- Lasers, dives and boulders are always announced: warning line, warning stripe or a pulsing ring before something bursts
- Touching a boss costs a life
- Boss HP scales with stage progression; from the second loop on, bosses also attack faster. Minions respawn during Phases 2 and 3

### Hyperspace Jump
When a boss goes down, the screen explodes into a **3.5-second hyperspace warp transition** — 150 streaking stars, central glow, tunnel vignette, and a white flash before arriving at the next stage.

### Bomb System with Replenishment
- Start with 3 bombs (max 5)
- Bombs clear all enemies and bullets on screen
- **Bomb Fragments**: Collect 3 fragments from drops or combo rewards = 1 new bomb
- Guaranteed bomb drop after every boss kill

### 18 Stages
Each stage has its own background, color palette and boss. Scroll direction switches every 5 levels (side-scroller / vertical); the Unterwelt caves are always side-scrolling:

| Stage | Name | Boss | Boss type |
|-------|------|------|-----------|
| 1 | Orbital Frontier | Dread Cruiser | Schlachtkreuzer |
| 2 | Asteroid Graveyard | Titan Miner | Bohr-Titan |
| 3 | Cyber Grid | Neon Overlord | Wächter-Kern |
| 4 | Ruined Station | Station Warden | Waffen-Plattform |
| 5 | Nebula Rift | Mist Serpent | Neon-Wurm |
| 6 | Finsterschacht *(Unterwelt)* | Schachtwurm | Neon-Wurm |
| 7 | Neonstadt Finsterkaff *(Unterwelt)* | Der Pate | Flieger-Ass |
| 8 | Lavakern *(Unterwelt)* | Lavakönig | Wächter-Kern |
| 9 | Alien Hive | Hive Mother | Brut-Mutter |
| 10 | Neon Crossfire | Crossfire Array | Waffen-Plattform |
| 11 | Meteor Belt | Meteor Harvester | Bohr-Titan |
| 12 | Suicide Run | Redline Butcher | Flieger-Ass |
| 13 | War Core | War Core Prime | Wächter-Kern |
| 14 | Pacific Storm | Yamato Core | Schlachtkreuzer |
| 15 | Island Fortress | Bunker Kaiser | Waffen-Plattform |
| 16 | Dogfight Alley | Ace Phantom | Flieger-Ass |
| 17 | Carrier Assault | Leviathan | Brut-Mutter |
| 18 | Final Intercept | Project 1945 | Finales Flaggschiff |

After stage 18 the stages loop with more speed, HP and boss health up to level 99.

### Sektor Unterwelt (Level 6-8)
A cave run under Finsterkaff with real terrain: rock ceiling and floor scroll by and cost a life on contact. Enemies stay inside the cave, and the cave opens up into an arena for the boss.

- **Finsterschacht**: falling stalactites with a warning line (shoot them for points)
- **Neonstadt Finsterkaff**: underground neon skyline (FINSTERKAFF, TAXI, CLUB, PIXELGRUBE ...) with neon rain
- **Lavakern**: the floor is lava; lava geysers bubble up as a warning before they erupt

Code: `js/underworld.js` (terrain, hazards, backgrounds); stages marked with `theme: 'underworld'` in `js/stages.js`.

### Powerup System
Powerups drift across the screen and are **magnetically attracted** to the player when nearby:

| Type | Label | Effect |
|------|-------|--------|
| Weapon Up | UP | +1 weapon level |
| Spread | S | Switch to spread weapon (16s) |
| Plasma | P | Switch to plasma weapon (12s) |
| Railgun | G | Switch to railgun weapon (8s) |
| Rapid Fire | R | Double fire rate (10s) |
| Shield | D | Absorbs one hit (8s) |
| Extra Life | + | +1 life (max 5) |
| Bomb | B | +1 bomb fragment (3 = 1 bomb) |

### Retro Demo-Scene Intro
A proper Amiga-era intro sequence with:
- Scrolling starfield with plasma orbs
- Perspective grid floor
- Wave-animated logo letters
- Scrolling credit text ("THE FOX — FOUNDER OF CROSSBONES — INTRO MAKER OF FUZION CREW FRANCE")
- CRT scanlines and vignette effect

### Fair Hitbox, Focus Mode & Graze
- Only the glowing **cockpit core** counts for bullet hits (shmup standard), the big sprite is cosmetic
- Hold **Shift** for **Focus Mode**: 45 % speed and a clearly visible hitbox for threading bullet patterns
- **Graze**: bullets that fly just past your core give `10 × combo` points and keep your combo alive (counter in the HUD)

### Roguelite Upgrades
After every boss kill the game pauses and you pick **1 of 3 perks** (keys 1/2/3, arrows + Enter, click/tap or gamepad). Perks last for the whole run, some stack:

| Perk | Effect |
|------|--------|
| Begleit-Drohne (×2) | Escort drone that fires along with you |
| Überladung (×3) | +20 % damage |
| Schnellfeuer (×3) | +15 % fire rate |
| Durchschlag (×2) | Shots pierce +1 enemy |
| Kettenreaktion (×2) | Combo window +50 % |
| Graze-Lader | Every 20 grazes = 1 bomb fragment |
| Traktorstrahl | Long-range powerup magnet |
| Schild-Generator | 6 s shield at every stage start and new life |
| Veteran | Hits no longer cost a weapon level |
| Ersatzteile / Volle Ladung | +1 life / refill bombs |
| Glaskanone | +60 % damage, but −1 life |

Owned perks are shown as icons below the score panel.

### Online Highscores
- Every run with points gets a name entry (keyboard typing, arrows, tap/click or gamepad; the last name is remembered)
- Scores go to `api/scores.php` and are shown in three tabs: **Online** (Top 50), **Heute** (Top 20 of the day), **Lokal** (Top 10 on this device)
- After a run you see your global and daily rank; HI-SCORE in the HUD shows the world record
- Storage is a plain JSON file in `data/` (file-locked, no database needed). `data/` is blocked via `.htaccess` – on **nginx** add `location /data { deny all; }`
- Server-side checks: name format, value ranges, a per-level score cap and a 15 s rate limit per IP (stored hashed). A browser game can never be fully cheat-proof
- Without PHP (opening `index.html` directly) the game falls back to local highscores

### Game Feel
- Hit-stop on player hits, heavy kills and bombs
- Player hits: explosion, shockwave, hit sound and a mercy radius that clears nearby bullets
- Bombs blow enemies up visibly with a double shockwave and score popups
- Floating `+points` on every kill, soft additive neon glow on lasers, bright cores on enemy bullets

---

## 🕹️ Controls

### Desktop
| Input | Action |
|-------|--------|
| WASD / Arrow Keys | Move |
| Space / J | Fire |
| K | Bomb |
| E | Shield-Bash (with active shield) |
| Shift | Focus Mode (slow + visible hitbox) |
| P | Pause |
| M | Sound on/off (remembered) |
| F | Fullscreen |
| Mouse Move | Ship follows cursor (keyboard movement takes over again) |
| Left Click | Fire |
| Right Click | Bomb |

### Gamepad
| Button | Action |
|--------|--------|
| Left Stick / D-Pad | Move |
| A / Cross, RT | Fire · in menus: skip intro / start / restart |
| B / Circle | Bomb |
| X / Square | Shield-Bash |
| LB / RB / LT | Focus Mode |
| Start | Pause · in menus: start / restart |
| Back / Select | Sound on/off |

The whole game works with a gamepad only: intro, start menu, upgrade choice, name entry, highscores and restart (with a short lock after game over so held fire doesn't restart instantly). Keyboard: Space/Enter skips the intro and starts the game.

### Mobile / Touch
| Input | Action |
|-------|--------|
| Left half of screen (drag) | Virtual joystick |
| — | **Auto-fire** is always on in touch mode |
| FOKUS button (bottom right, hold) | Focus Mode (slow + hitbox) |
| BOMB button (above Fokus) | Bomb |
| BASH button (with shield) | Shield-Bash |
| PAUSE button (top right) | Pause |
| ⛶ button (menu) | Fullscreen |

Touch is auto-detected. The picture always keeps 16:9 (no stretching, black bars instead), menus use the whole screen, and in portrait a hint asks to turn the phone. In touch mode the HUD moves out of the way of the buttons.

### Unterwelt-Spielhalle (finsterkaff.de)
Embedded in the Spielhalle iframe (`?embed=1`), `js/arcade-bridge.js` reports `start` and `score` via `postMessage`; the website handles login, leaderboard and Taler, so the game's own name entry and online list are switched off there. Build the upload package with:

```
python tools/build-spielhalle.py
```

It writes `dist/neon-strike-spielhalle.zip` (with `cover.jpg`, without `api/` and `data/`). Install it in the Unterwelt backend with `php artisan spielhalle:install neon-strike <zip> --title="Neon Strike" --activate` or upload it at `/admin/spielhalle`. Suggested score limits: base 60,000 + 1,500 per second, 5,000 points = 1 Taler.

---

## 🏗️ Architecture

Pure vanilla JavaScript with ES modules. No build tools, no bundler, no npm. Just files.

```
neonstrike/
├── index.html              # Entry point, viewport + PWA metas
├── css/
│   └── game.css            # Responsive layout, mobile, fullscreen
├── js/
│   ├── main.js             # Game loop, render pipeline, HUD, hyperspace, touch drawing
│   ├── config.js           # Canvas dimensions, storage key
│   ├── state.js            # Global game state (player, enemies, bullets, particles)
│   ├── player.js           # Player movement, weapons, bombs, bullet rendering
│   ├── enemies.js          # Enemy types, formations, AI, spawning
│   ├── boss.js             # Boss spawn, phases, hit zones, minions, kill sequence
│   ├── boss-types.js       # 7 boss types: look, movement, attacks, lasers, mechanics
│   ├── collisions.js       # Collision detection, combo system, damage handling
│   ├── effects.js          # Particle system (explosions, debris, thrust, sparks, combo text)
│   ├── background.js       # Multi-layer parallax stars, nebula clouds, stage decorations
│   ├── powerups.js         # Powerup drops, magnet pickup, timed effects
│   ├── stages.js           # 18 stage definitions (colors, enemy speed, boss name and type)
│   ├── input.js            # Keyboard, mouse, touch input, virtual joystick
│   ├── audio.js            # Music and SFX management
│   ├── assets.js           # Sprite/image loader
│   ├── intro.js            # Demo-scene intro sequence
│   ├── highscore.js        # localStorage highscore
│   └── utils.js            # Clamp helper
├── assets/
│   ├── sprites/            # Player, enemies, bosses, bullets, FX
│   └── audio/              # Menu theme, ingame theme, boss theme, SFX
```

### Render Pipeline (per frame)
1. **Background** — Cached static gradient + parallax star layers (deep → mid → near) + nebula clouds + foreground objects
2. **Stage Transition Overlay** — Stage name display during transitions
3. **HUD** — Score, hi-score, combo, lives, bombs, weapon level, timers
4. **Boss HUD** — Warning text, HP bar with phase indicator
5. **Bullets** — Player and enemy projectiles
6. **Enemies** — Type-specific rendering with glow effects
7. **Boss** — Boss type drawing, warning stripes and lasers
8. **Effects** — Particle system (explosions, debris, thrust, sparks, combo text)
9. **Powerups** — Rotating diamond pickups with pulsing glow
10. **Player** — Ship sprite with shield and weapon-level glow
11. **Hyperspace Warp** — 150 star streaks, central glow, tunnel vignette, text, flash
12. **Screen Flash** — White overlay for impacts and events
13. **Touch Controls** — Virtual joystick, FIRE/BOMB/PAUSE buttons (mobile only)

### Performance Optimizations
- **Background caching**: Static stage gradients and decorations rendered once to an offscreen canvas
- **No shadowBlur**: All glow effects use semi-transparent shapes instead of expensive canvas shadows
- **fillRect over arc**: Stars and small particles use rectangles for faster rendering
- **Delta-time game loop**: Frame-rate independent with capped dt (33ms max)
- **Efficient collision**: Circle-rect and rect-rect checks with early exits
- **Particle cleanup**: Expired particles spliced immediately from arrays

---

## 🎨 Visual Style

Neon Strike channels the spirit of classic Amiga shooters like **Katakis** and **R-Type**:

- Dark space backgrounds with layered parallax scrolling
- Neon cyan (#38bdf8) and orange (#f97316) color palette
- Explosion sprite animations (6-frame sequence)
- Engine thrust particles behind the player ship
- Combo multiplier text floating from kills
- Screen shake and flash on impacts
- CRT-style scanlines in the intro
- Boss damage flash with screen composite blending

---

## 📱 Mobile Support

The game is fully playable on phones and tablets:

- **Responsive canvas**: Scales to fill the viewport with correct aspect ratio
- **Virtual joystick**: Touch and drag on the left half of the screen
- **Touch buttons**: FIRE (bottom right), BOMB (above fire), PAUSE (top right)
- **PWA-ready**: Apple mobile web app meta tags, theme color, viewport fit
- **No scroll/bounce**: `overscroll-behavior: none`, `touch-action: none`
- **Fullscreen**: CSS adapts automatically — no border, no shadow on mobile

---

## 🔊 Audio

- **Menu theme** — Looping background music on the title screen
- **Ingame theme** — Action music during gameplay
- **Boss theme** — Intense music during boss encounters
- **SFX**: Shoot, explosion, powerup pickup, hit, bomb, boss warning

All audio uses the Web Audio API via standard `Audio` elements with cloneNode for overlapping SFX.

---

## 💾 Persistence

Highscores are stored in `localStorage` under the key `neonStrikeHighscore`. No server, no accounts, just your browser.

---

## 🛠️ Tech Stack

- **HTML5 Canvas** — All rendering on a single 1280x720 canvas
- **Vanilla JavaScript** — ES modules, no dependencies
- **CSS** — Responsive layout, fullscreen support, mobile optimization
- **Zero dependencies** — No npm, no bundler, no framework

Runs in any modern browser: Chrome, Firefox, Safari, Edge. Also works on mobile Chrome/Safari.

---

## 📜 Credits

- **Code & Design**: Ingo Ruddat (The Fox)
- **Inspiration**: Katakis (Rainbow Arts, 1988), R-Type (Irem, 1987)
- **Scene**: Crossbones · Fuzion Crew France

---

## 📄 License

This project is open source. Feel free to fork, modify, and share.

---

*NEON STRIKE — An old school HTML5 shooter*
