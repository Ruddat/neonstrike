// ===================== ROGUELITE PERKS =====================
// Nach jedem Boss-Kill waehlt der Spieler 1 von 3 Upgrades. Perks gelten
// fuer den Rest des Runs und koennen teils mehrfach gestapelt werden.

import { CONFIG } from './config.js';
import { state } from './state.js';
import { gamepad, keys } from './input.js';
import { audio } from './audio.js';
import { spawnShockwave, getGlowSprite } from './effects.js';
import { isVertical, mainDirectionX, mainDirectionY } from './direction.js';

export const PERKS = {
    drone: {
        name: 'Begleit-Drohne',
        desc: 'Eine Drohne fliegt mit und feuert automatisch mit.',
        icon: '◎', color: '#38bdf8', max: 2, rarity: 'rare',
    },
    firepower: {
        name: 'Überladung',
        desc: '+20 % Schaden für alle Waffen.',
        icon: '✦', color: '#f97316', max: 3, rarity: 'common',
    },
    rapidFire: {
        name: 'Schnellfeuer',
        desc: '+15 % Feuerrate.',
        icon: '»', color: '#facc15', max: 3, rarity: 'common',
    },
    pierce: {
        name: 'Durchschlag',
        desc: 'Schüsse durchdringen +1 Gegner.',
        icon: '➤', color: '#e0f2fe', max: 2, rarity: 'rare',
    },
    comboWindow: {
        name: 'Kettenreaktion',
        desc: 'Combo-Fenster +50 % länger.',
        icon: '∞', color: '#fde047', max: 2, rarity: 'common',
    },
    grazeCharger: {
        name: 'Graze-Lader',
        desc: 'Alle 20 Grazes gibt es ein Bomben-Fragment.',
        icon: '≈', color: '#67e8f9', max: 1, rarity: 'rare',
    },
    magnet: {
        name: 'Traktorstrahl',
        desc: 'Powerups werden aus großer Entfernung angezogen.',
        icon: '⊕', color: '#a78bfa', max: 1, rarity: 'common',
    },
    shieldGen: {
        name: 'Schild-Generator',
        desc: 'Startet jedes Level und jedes neue Leben mit 6 s Schild.',
        icon: '⬡', color: '#22c55e', max: 1, rarity: 'rare',
    },
    veteran: {
        name: 'Veteran',
        desc: 'Treffer kosten kein Waffen-Level mehr.',
        icon: '★', color: '#fb923c', max: 1, rarity: 'rare',
    },
    extraLife: {
        name: 'Ersatzteile',
        desc: '+1 Leben sofort.',
        icon: '+', color: '#ef4444', max: 99, rarity: 'common',
    },
    bombRefill: {
        name: 'Volle Ladung',
        desc: 'Bomben sofort komplett auffüllen.',
        icon: '●', color: '#fb923c', max: 99, rarity: 'common',
    },
    glassCannon: {
        name: 'Glaskanone',
        desc: '+60 % Schaden, aber −1 Leben (riskant!).',
        icon: '◆', color: '#f43f5e', max: 1, rarity: 'cursed',
    },
};

const RARITY_WEIGHT = { common: 3, rare: 2, cursed: 1 };
const RARITY_LABEL = { common: 'STANDARD', rare: 'SELTEN', cursed: 'RISIKO' };

const SELECT_DELAY = 0.7; // Sekunden, damit gehaltenes Feuer nicht sofort waehlt

// ===================== STATE =====================

export function resetPerks() {
    state.perks = {};
    state.perkChoice = null;
    state.perkPending = false;
    state.drones = [];
    state.grazeChargeCount = 0;
}

export function perkLevel(id) {
    return (state.perks && state.perks[id]) || 0;
}

export function damageMultiplier() {
    return (1 + perkLevel('firepower') * 0.2) * (perkLevel('glassCannon') ? 1.6 : 1);
}

export function fireRateMultiplier() {
    return Math.pow(0.85, perkLevel('rapidFire'));
}

export function comboWindow() {
    return 2.0 * (1 + perkLevel('comboWindow') * 0.5);
}

export function magnetRange() {
    return perkLevel('magnet') ? 320 : 120;
}

// Nach dem Abfeuern: Perk-Boni auf frisch erzeugte Projektile anwenden
export function applyPerksToNewBullets(fromIndex) {
    const dmg = damageMultiplier();
    const extraPierce = perkLevel('pierce');
    if (dmg === 1 && !extraPierce) return;

    for (let i = fromIndex; i < state.bullets.length; i++) {
        const b = state.bullets[i];
        b.damage *= dmg;
        if (extraPierce) b.pierce = (b.pierce || 0) + extraPierce;
    }
}

// Wird bei jedem Graze aufgerufen
export function onGraze() {
    if (!perkLevel('grazeCharger')) return;
    state.grazeChargeCount = (state.grazeChargeCount || 0) + 1;
    if (state.grazeChargeCount >= 20) {
        state.grazeChargeCount = 0;
        const p = state.player;
        p.bombFragments++;
        if (p.bombFragments >= p.maxBombFragments) {
            p.bombFragments = 0;
            p.bombs = Math.min(p.bombs + 1, p.maxBombs);
        }
        state.screenFlash = Math.max(state.screenFlash, 0.15);
    }
}

// Wird bei Spieler-Treffer aufgerufen (nach Lebensverlust)
export function onPlayerLostLife() {
    if (perkLevel('shieldGen')) {
        state.player.shieldTimer = Math.max(state.player.shieldTimer, 6);
    }
}

export function onStageStart() {
    if (perkLevel('shieldGen')) {
        state.player.shieldTimer = Math.max(state.player.shieldTimer, 6);
    }
}

// ===================== AUSWAHL =====================

function rollOptions() {
    const pool = [];
    for (const [id, perk] of Object.entries(PERKS)) {
        if (perkLevel(id) >= perk.max) continue;
        if (id === 'extraLife' && state.player.lives >= 5) continue;
        if (id === 'bombRefill' && state.player.bombs >= state.player.maxBombs) continue;
        if (id === 'glassCannon' && state.player.lives <= 1) continue;
        for (let i = 0; i < RARITY_WEIGHT[perk.rarity]; i++) pool.push(id);
    }

    const options = [];
    while (options.length < 3 && pool.length > 0) {
        const id = pool[Math.floor(Math.random() * pool.length)];
        options.push(id);
        for (let i = pool.length - 1; i >= 0; i--) {
            if (pool[i] === id) pool.splice(i, 1);
        }
    }
    return options;
}

export function openPerkChoice() {
    const options = rollOptions();
    state.perkPending = false;
    if (options.length === 0) return;

    state.perkChoice = {
        options,
        cursor: 1 % options.length,
        timer: 0,
        prevGamepadX: 0,
        prevGamepadFire: true,
        hover: -1,
    };
    audio.playSfx('powerup');
}

function choosePerk(index) {
    const choice = state.perkChoice;
    if (!choice || choice.timer < SELECT_DELAY) return;
    const id = choice.options[index];
    if (!id) return;

    state.perks[id] = perkLevel(id) + 1;
    const p = state.player;

    if (id === 'extraLife') p.lives = Math.min(p.lives + 1, 5);
    if (id === 'bombRefill') p.bombs = p.maxBombs;
    if (id === 'glassCannon') p.lives = Math.max(1, p.lives - 1);
    if (id === 'drone') addDrone();
    if (id === 'shieldGen') p.shieldTimer = Math.max(p.shieldTimer, 6);

    state.perkChoice = null;
    state.screenFlash = Math.max(state.screenFlash, 0.4);
    spawnShockwave(p.x, p.y, 220, hexToRgb(PERKS[id].color), 0.5);
    audio.playSfx('powerup', { rate: 1.3 });

    // Feuer-Taste loslassen, damit das Schiff nicht sofort weiterballert
    keys.delete('Space');
    keys.delete('Enter');
}

// Tastatur-Ereignisse (flankengesteuert, nicht gehalten)
window.addEventListener('keydown', (event) => {
    const choice = state.perkChoice;
    if (!choice) return;

    if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
        choice.cursor = (choice.cursor + choice.options.length - 1) % choice.options.length;
        event.preventDefault();
    } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
        choice.cursor = (choice.cursor + 1) % choice.options.length;
        event.preventDefault();
    } else if ((event.code === 'Enter' || event.code === 'Space') && !event.repeat) {
        choosePerk(choice.cursor);
        event.preventDefault();
    } else if (['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].includes(event.code)) {
        choosePerk(Number(event.code.slice(-1)) - 1);
        event.preventDefault();
    }
});

// Maus / Touch: Karte anklicken
function canvasPoint(canvas, clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
        x: ((clientX - rect.left) / rect.width) * CONFIG.width,
        y: ((clientY - rect.top) / rect.height) * CONFIG.height,
    };
}

function cardAt(x, y) {
    const choice = state.perkChoice;
    if (!choice) return -1;
    const rects = cardRects(choice.options.length);
    return rects.findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
}

export function initPerkInput(canvas) {
    canvas.addEventListener('pointerdown', (event) => {
        if (!state.perkChoice) return;
        const pt = canvasPoint(canvas, event.clientX, event.clientY);
        const index = cardAt(pt.x, pt.y);
        if (index >= 0) {
            state.perkChoice.cursor = index;
            choosePerk(index);
        }
    });

    canvas.addEventListener('pointermove', (event) => {
        if (!state.perkChoice) return;
        const pt = canvasPoint(canvas, event.clientX, event.clientY);
        const index = cardAt(pt.x, pt.y);
        if (index >= 0) state.perkChoice.cursor = index;
    });
}

// Pro Frame waehrend der Auswahl (Spiel ist eingefroren)
export function updatePerkChoice(dt) {
    const choice = state.perkChoice;
    if (!choice) return;
    choice.timer += dt;

    // Gamepad: Stick/D-Pad links/rechts + A
    const gx = gamepad.x > 0.5 ? 1 : gamepad.x < -0.5 ? -1 : 0;
    if (gx !== 0 && gx !== choice.prevGamepadX) {
        choice.cursor = (choice.cursor + choice.options.length + gx) % choice.options.length;
    }
    choice.prevGamepadX = gx;

    if (gamepad.fire && !choice.prevGamepadFire) {
        choosePerk(choice.cursor);
    }
    if (state.perkChoice) state.perkChoice.prevGamepadFire = gamepad.fire;
}

// ===================== DROHNEN =====================

function addDrone() {
    state.drones.push({
        x: state.player.x,
        y: state.player.y,
        cooldown: Math.random() * 0.2,
    });
}

function droneTarget(index) {
    // Drohne 1 oben/links, Drohne 2 unten/rechts, leicht hinter dem Schiff
    const side = index % 2 === 0 ? -1 : 1;
    const p = state.player;
    if (isVertical()) {
        return { x: p.x + side * 58, y: p.y + 18 };
    }
    return { x: p.x - 18, y: p.y + side * 50 };
}

export function updateDrones(dt) {
    if (!state.drones || state.drones.length === 0) return;
    const firing = state.playerFiring;
    const t = performance.now() * 0.003;

    state.drones.forEach((drone, index) => {
        const target = droneTarget(index);
        const follow = Math.min(1, dt * 9);
        drone.x += (target.x + Math.sin(t + index * 2) * 4 - drone.x) * follow;
        drone.y += (target.y + Math.cos(t + index * 2) * 4 - drone.y) * follow;

        drone.cooldown -= dt;
        if (firing && drone.cooldown <= 0 && !state.hyperspaceJump) {
            drone.cooldown = 0.16 * fireRateMultiplier();
            const from = state.bullets.length;
            state.bullets.push({
                x: drone.x + mainDirectionX() * 18,
                y: drone.y + mainDirectionY() * 18,
                vx: 820 * mainDirectionX(),
                vy: 820 * mainDirectionY(),
                r: 4,
                damage: 0.7,
                color: '#7dd3fc',
                drone: true,
            });
            applyPerksToNewBullets(from);
        }
    });
}

export function drawDrones(ctx) {
    if (!state.drones || state.drones.length === 0) return;
    const glow = getGlowSprite('56, 189, 248');
    const spin = performance.now() * 0.006;

    for (const drone of state.drones) {
        ctx.save();
        ctx.translate(drone.x, drone.y);

        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.7;
        ctx.drawImage(glow, -26, -26, 52, 52);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';

        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 11, spin, spin + Math.PI * 1.3);
        ctx.stroke();

        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

// ===================== ZEICHNEN =====================

function cardRects(count) {
    const w = 300;
    const h = 330;
    const gap = 34;
    const total = count * w + (count - 1) * gap;
    const x0 = CONFIG.width / 2 - total / 2;
    const y = CONFIG.height / 2 - h / 2 + 30;
    return Array.from({ length: count }, (_, i) => ({ x: x0 + i * (w + gap), y, w, h }));
}

function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = text.split(' ');
    let line = '';
    for (const word of words) {
        const test = line ? line + ' ' + word : word;
        if (ctx.measureText(test).width > maxWidth && line) {
            ctx.fillText(line, x, y);
            line = word;
            y += lineHeight;
        } else {
            line = test;
        }
    }
    if (line) ctx.fillText(line, x, y);
}

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

export function drawPerkChoice(ctx) {
    const choice = state.perkChoice;
    if (!choice) return;

    const appear = Math.min(1, choice.timer / 0.35);
    const ease = 1 - Math.pow(1 - appear, 3);
    const time = performance.now();

    ctx.save();
    ctx.fillStyle = `rgba(2, 6, 23, ${0.78 * ease})`;
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    ctx.globalAlpha = ease;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#facc15';
    ctx.font = '900 44px Arial';
    ctx.fillText('UPGRADE WÄHLEN', CONFIG.width / 2, 92);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 16px Arial';
    ctx.fillText('1 / 2 / 3 · ← → + ENTER · Klick · Gamepad A', CONFIG.width / 2, 130);

    const rects = cardRects(choice.options.length);
    choice.options.forEach((id, i) => {
        const perk = PERKS[id];
        const r = rects[i];
        const selected = i === choice.cursor;
        const rgb = hexToRgb(perk.color);
        const lift = selected ? -10 - Math.sin(time * 0.006) * 3 : 0;
        const slideIn = (1 - ease) * 80 * (i + 1);
        const x = r.x;
        const y = r.y + lift + slideIn;

        // Karte
        roundRect(ctx, x, y, r.w, r.h, 18);
        const bg = ctx.createLinearGradient(x, y, x, y + r.h);
        bg.addColorStop(0, `rgba(${rgb}, ${selected ? 0.28 : 0.14})`);
        bg.addColorStop(1, 'rgba(2, 6, 23, 0.92)');
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.strokeStyle = selected ? perk.color : `rgba(${rgb}, 0.4)`;
        ctx.lineWidth = selected ? 3 : 1.5;
        ctx.stroke();

        // Seltenheit
        ctx.fillStyle = perk.rarity === 'cursed' ? '#f43f5e' : perk.rarity === 'rare' ? '#a78bfa' : '#64748b';
        ctx.font = '900 12px Arial';
        ctx.fillText(RARITY_LABEL[perk.rarity], x + r.w / 2, y + 26);

        // Icon
        const glow = getGlowSprite(rgb, 128);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = ease * (selected ? 0.9 : 0.5);
        ctx.drawImage(glow, x + r.w / 2 - 70, y + 40, 140, 140);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = ease;
        ctx.fillStyle = perk.color;
        ctx.font = '900 64px Arial';
        ctx.fillText(perk.icon, x + r.w / 2, y + 110);

        // Name
        ctx.fillStyle = '#f8fafc';
        ctx.font = '900 24px Arial';
        ctx.fillText(perk.name.toUpperCase(), x + r.w / 2, y + 190);

        // Beschreibung
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '700 16px Arial';
        wrapText(ctx, perk.desc, x + r.w / 2, y + 228, r.w - 44, 22);

        // Stufe
        const owned = perkLevel(id);
        if (perk.max > 1 && perk.max < 99) {
            ctx.fillStyle = '#94a3b8';
            ctx.font = '800 13px Arial';
            ctx.fillText(`STUFE ${owned + 1} / ${perk.max}`, x + r.w / 2, y + r.h - 46);
        }

        // Taste
        ctx.fillStyle = selected ? perk.color : 'rgba(148, 163, 184, 0.6)';
        ctx.font = '900 16px Arial';
        ctx.fillText(`[ ${i + 1} ]`, x + r.w / 2, y + r.h - 20);
    });

    // Bereitschafts-Balken (Auswahl erst nach kurzer Verzoegerung moeglich)
    if (choice.timer < SELECT_DELAY) {
        const pct = choice.timer / SELECT_DELAY;
        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.fillRect(CONFIG.width / 2 - 100, CONFIG.height - 40, 200, 4);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(CONFIG.width / 2 - 100, CONFIG.height - 40, 200 * pct, 4);
    }

    ctx.restore();
}

// Kleine Perk-Leiste im HUD (unter dem Score-Panel)
export function drawPerkBar(ctx) {
    const owned = Object.entries(state.perks || {}).filter(([id, lv]) => lv > 0 && PERKS[id]
        && id !== 'extraLife' && id !== 'bombRefill');
    if (owned.length === 0) return;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    owned.forEach(([id, lv], i) => {
        const perk = PERKS[id];
        const x = 22 + i * 40;
        const y = 206;
        roundRect(ctx, x, y, 34, 34, 8);
        ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
        ctx.fill();
        ctx.strokeStyle = `rgba(${hexToRgb(perk.color)}, 0.6)`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = perk.color;
        ctx.font = '900 18px Arial';
        ctx.fillText(perk.icon, x + 17, y + 17);
        if (lv > 1) {
            ctx.fillStyle = '#f8fafc';
            ctx.font = '900 11px Arial';
            ctx.fillText(String(lv), x + 28, y + 28);
        }
    });
    ctx.restore();
}
