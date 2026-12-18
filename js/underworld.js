// ===================== SEKTOR UNTERWELT =====================
// Drei Level tief unter der Erde (Finsterkaff): Felsdecke und -boden als echte Hindernisse,
// fallende Stalaktiten, eine Neonstadt im Hintergrund und ein Lavakern mit Fontaenen.
// Aktiv, wenn die Stage `theme: 'underworld'` hat; `underworld.variant` waehlt das Level:
//   'shaft' – Finsterschacht, 'city' – Neonstadt Finsterkaff, 'lava' – Lavakern

import { CONFIG } from './config.js';
import { state } from './state.js';
import { getStage } from './stages.js';
import { damagePlayer, PLAYER_CORE_RADIUS } from './collisions.js';
import { spawnExplosion, spawnHitSpark, spawnScorePopup, getGlowSprite } from './effects.js';

const W = CONFIG.width;
const H = CONFIG.height;
const SEG = 48;               // Abstand der Gelaendepunkte
const SCROLL_SPEED = 120;     // px/s, mit der Fels und Gefahren vorbeiziehen
const MIN_GAP = 400;          // so viel Platz bleibt zwischen Decke und Boden mindestens

const VARIANTS = {
    shaft: {
        rock: ['#3b2160', '#07030d'], edge: '236, 72, 153', crystal: ['34, 211, 238', '217, 70, 239'],
        ceil: [30, 150], floor: [30, 150], rough: 30, spikes: 0.45, particles: 'dust',
        banner: 'FINSTERSCHACHT', hint: 'FELSWÄNDE MEIDEN · STALAKTITEN ABSCHIESSEN',
    },
    city: {
        rock: ['#1f2a55', '#04030b'], edge: '56, 189, 248', crystal: ['56, 189, 248', '244, 114, 182'],
        ceil: [30, 120], floor: [26, 70], rough: 18, spikes: 0.3, particles: 'rain',
        banner: 'NEONSTADT FINSTERKAFF', hint: 'DIE STADT UNTER DER ERDE · WILLKOMMEN',
    },
    lava: {
        rock: ['#5a1d0c', '#0a0302'], edge: '249, 115, 22', crystal: ['251, 146, 60', '250, 204, 21'],
        ceil: [30, 140], floor: null, rough: 26, spikes: 0.5, particles: 'embers',
        banner: 'LAVAKERN', hint: 'LAVA-FONTÄNEN AUSWEICHEN · BODEN IST LAVA',
    },
};

const terrain = { ceil: [], floor: [] };
const stalactites = [];
const geysers = [];
const particles = [];
let active = false;
let variant = null;
let config = null;
let lastStageIndex = -1;
let scrollX = 0;              // gesamte gescrollte Strecke (fuer Parallax)
let distance = 0;             // gescrollte Strecke seit Levelstart (sanfter Einstieg)
let hazardTimer = 2;
let bannerTimer = 0;
const layerCache = {};

// ===================== HILFSFUNKTIONEN =====================

function rand(min, max) {
    return min + Math.random() * (max - min);
}

function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
}

/** Gelaende-Hoehe an Bildschirm-x (lineare Interpolation) */
function heightAt(points, x) {
    if (points.length === 0) return 0;
    if (x <= points[0].x) return points[0].h;
    for (let i = 1; i < points.length; i++) {
        const b = points[i];
        if (x <= b.x) {
            const a = points[i - 1];
            return a.h + (b.h - a.h) * ((x - a.x) / (b.x - a.x));
        }
    }
    return points[points.length - 1].h;
}

export function ceilingAt(x) {
    return active ? heightAt(terrain.ceil, x) : 0;
}

export function floorAt(x) {
    if (!active) return 0;
    if (variant === 'lava') return lavaLevel(x);
    return heightAt(terrain.floor, x);
}

function lavaLevel(x) {
    const t = performance.now() * 0.002;
    return 46 + Math.sin(x * 0.012 + t) * 6 + Math.sin(x * 0.031 - t * 1.6) * 3;
}

export function isUnderworldActive() {
    return active;
}

// ===================== GELAENDE =====================

// Einstieg: die ersten Meter sind die Waende flach, damit niemand direkt im Fels startet
function rampFactor(worldX) {
    return clamp((worldX - 500) / 900, 0, 1);
}

function nextHeight(prev, range, worldX) {
    const [min, max] = range;
    const target = clamp(prev + rand(-config.rough, config.rough), min, max);
    // Bosskampf: die Hoehle weitet sich zur Arena
    const arena = state.bossActive || state.bossWarning ? 0.25 : 1;
    return min + (target - min) * rampFactor(worldX) * arena;
}

function appendPoint(list, range, other, isCeil) {
    const last = list[list.length - 1];
    const x = last ? last.x + SEG : -SEG;
    const worldX = distance + x;
    let h = last ? nextHeight(last.rawH ?? last.h, range, worldX) : range[0];
    const rawH = h;

    // Mindest-Luecke zwischen Decke und Boden einhalten
    if (other) {
        const otherH = heightAt(other, x);
        if (h + otherH > H - MIN_GAP) h = Math.max(range[0], H - MIN_GAP - otherH);
    }

    list.push({
        x,
        h,
        rawH,
        spike: isCeil && Math.random() < config.spikes ? rand(14, 46) : (!isCeil && Math.random() < config.spikes * 0.5 ? rand(10, 30) : 0),
        crystal: Math.random() < 0.12,
    });
}

function fillTerrain() {
    while (terrain.ceil.length === 0 || terrain.ceil[terrain.ceil.length - 1].x < W + SEG * 2) {
        appendPoint(terrain.ceil, config.ceil, config.floor ? terrain.floor : null, true);
    }
    if (config.floor) {
        while (terrain.floor.length === 0 || terrain.floor[terrain.floor.length - 1].x < W + SEG * 2) {
            appendPoint(terrain.floor, config.floor, terrain.ceil, false);
        }
    }
}

function resetForStage(stage) {
    lastStageIndex = state.stageIndex;
    active = stage.theme === 'underworld';
    variant = active ? stage.underworld?.variant || 'shaft' : null;
    config = active ? VARIANTS[variant] : null;

    terrain.ceil.length = 0;
    terrain.floor.length = 0;
    stalactites.length = 0;
    geysers.length = 0;
    particles.length = 0;
    distance = 0;
    hazardTimer = 3;
    bannerTimer = active ? 4.5 : 0;

    if (active) fillTerrain();
}

function scrollTerrain(dx) {
    for (const list of [terrain.ceil, terrain.floor]) {
        for (const p of list) p.x -= dx;
        while (list.length > 2 && list[1].x < -SEG) list.shift();
    }
    fillTerrain();
}

// ===================== GEFAHREN =====================

function spawnStalactite() {
    const x = rand(W * 0.45, W * 0.95);
    const top = heightAt(terrain.ceil, x);
    stalactites.push({
        x,
        y: top - 6,
        len: rand(64, 100),
        w: rand(26, 38),
        vy: 0,
        phase: 'shake',
        timer: 0.9,
        hp: 2,
    });
}

function spawnGeyser() {
    geysers.push({
        x: rand(W * 0.4, W * 1.02),
        w: rand(38, 58),
        maxH: rand(H * 0.38, H * 0.6),
        phase: 'warn',
        timer: 1.15,
        h: 0,
    });
}

function updateHazards(dt, playing) {
    // Neue Gefahren nur waehrend gespielt wird und nicht im Bosskampf-Intro
    if (playing && distance > 900) {
        hazardTimer -= dt;
        if (hazardTimer <= 0) {
            if (variant === 'shaft') {
                spawnStalactite();
                hazardTimer = rand(1.6, 3.0);
            } else if (variant === 'lava') {
                spawnGeyser();
                hazardTimer = rand(1.8, 3.2);
            } else {
                hazardTimer = 99;
            }
        }
    }

    for (let i = stalactites.length - 1; i >= 0; i--) {
        const s = stalactites[i];
        s.x -= SCROLL_SPEED * dt;
        if (s.phase === 'shake') {
            s.timer -= dt;
            if (Math.random() < 0.4) addParticle('dust', s.x + rand(-10, 10), s.y + 4);
            if (s.timer <= 0) s.phase = 'fall';
        } else {
            s.vy += 1100 * dt;
            s.y += s.vy * dt;
        }

        if (s.x < -60 || s.y > H + 80) {
            stalactites.splice(i, 1);
            continue;
        }

        // Spieler-Schuesse zerstoeren Stalaktiten
        for (let j = state.bullets.length - 1; j >= 0; j--) {
            const b = state.bullets[j];
            const cx = s.x;
            const cy = s.y + s.len * 0.45;
            if (Math.abs(b.x - cx) < s.w * 0.6 + b.r && Math.abs(b.y - cy) < s.len * 0.5 + b.r) {
                spawnHitSpark(b.x, b.y);
                s.hp -= b.damage || 1;
                if (!(b.pierce > 0)) state.bullets.splice(j, 1);
                else b.pierce--;
                if (s.hp <= 0) {
                    spawnExplosion(cx, cy, 0.6);
                    state.score += 150;
                    spawnScorePopup(cx, cy - 10, 150, '#67e8f9');
                    stalactites.splice(i, 1);
                }
                break;
            }
        }
    }

    for (let i = geysers.length - 1; i >= 0; i--) {
        const g = geysers[i];
        g.x -= SCROLL_SPEED * dt;
        g.timer -= dt;

        if (g.phase === 'warn') {
            if (Math.random() < 0.5) addParticle('ember', g.x + rand(-g.w / 2, g.w / 2), H - 50);
            if (g.timer <= 0) {
                g.phase = 'erupt';
                g.timer = 1.4;
                state.screenShake = Math.max(state.screenShake, 6);
            }
        } else if (g.phase === 'erupt') {
            g.h = Math.min(g.maxH, g.h + g.maxH * dt * 5);
            if (Math.random() < 0.9) addParticle('ember', g.x + rand(-g.w / 2, g.w / 2), H - g.h);
            if (g.timer <= 0) {
                g.phase = 'fade';
                g.timer = 0.4;
            }
        } else {
            g.h = Math.max(0, g.h - g.maxH * dt * 3);
            if (g.timer <= 0) {
                geysers.splice(i, 1);
                continue;
            }
        }

        if (g.x < -80) geysers.splice(i, 1);
    }
}

// ===================== KOLLISIONEN =====================

function hitPlayer(pushTowardsY) {
    const player = state.player;
    spawnHitSpark(player.x, player.y);
    damagePlayer();
    // Aus dem Fels herausschieben, damit der Spieler nicht stecken bleibt
    player.y = pushTowardsY;
}

function checkPlayerCollisions() {
    const player = state.player;
    if (player.invulnerable > 0 || state.gameOver) return;

    const r = PLAYER_CORE_RADIUS;
    const top = heightAt(terrain.ceil, player.x);
    if (player.y - r < top) {
        hitPlayer(top + 60);
        return;
    }

    const bottom = H - floorAt(player.x);
    if (player.y + r > bottom) {
        hitPlayer(bottom - 70);
        return;
    }

    for (const s of stalactites) {
        if (Math.abs(player.x - s.x) < s.w * 0.45 + r && player.y + r > s.y && player.y - r < s.y + s.len * 0.9) {
            spawnExplosion(s.x, s.y + s.len / 2, 0.6);
            stalactites.splice(stalactites.indexOf(s), 1);
            hitPlayer(player.y);
            return;
        }
    }

    for (const g of geysers) {
        if (g.phase === 'warn' || g.h < 20) continue;
        if (Math.abs(player.x - g.x) < g.w * 0.5 + r - 4 && player.y + r > H - g.h) {
            hitPlayer(Math.min(player.y, H - g.h - 60));
            return;
        }
    }
}

// Gegner bleiben in der Hoehle (sonst fliegen sie durch den Fels)
function keepEnemiesInCave() {
    for (const enemy of state.enemies) {
        const half = (enemy.h || 40) / 2 + 8;
        const top = heightAt(terrain.ceil, enemy.x) + half;
        const bottom = H - floorAt(enemy.x) - half;
        if (top < bottom) {
            enemy.y = clamp(enemy.y, top, bottom);
            if (enemy.baseY !== undefined) enemy.baseY = clamp(enemy.baseY, top, bottom);
        }
    }
}

// ===================== PARTIKEL =====================

function addParticle(kind, x, y) {
    if (particles.length > 140) return;
    if (kind === 'dust') {
        particles.push({ kind, x, y, vx: rand(-20, 20), vy: rand(40, 110), life: rand(0.6, 1.2), t: 0, size: rand(1.5, 3) });
    } else if (kind === 'ember') {
        particles.push({ kind, x, y, vx: rand(-30, 30), vy: rand(-220, -90), life: rand(0.8, 1.6), t: 0, size: rand(2, 4) });
    } else if (kind === 'rain') {
        particles.push({ kind, x, y, vx: -60, vy: rand(380, 520), life: 2.5, t: 0, size: rand(10, 18) });
    }
}

function updateParticles(dt) {
    // Grundrauschen je Level
    if (config.particles === 'embers' && Math.random() < 0.6) addParticle('ember', rand(0, W), H - 40);
    if (config.particles === 'dust' && Math.random() < 0.25) addParticle('dust', rand(0, W), heightAt(terrain.ceil, 0) + rand(0, 20));
    if (config.particles === 'rain' && Math.random() < 0.7) addParticle('rain', rand(0, W + 200), rand(-20, 120));

    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.t += dt;
        p.x += (p.vx - (p.kind === 'rain' ? 0 : SCROLL_SPEED * 0.4)) * dt;
        p.y += p.vy * dt;
        if (p.kind === 'ember') p.vy *= 0.985;
        if (p.t > p.life || p.y > H + 20 || p.y < -20) particles.splice(i, 1);
    }
}

// ===================== UPDATE (aus der Hauptschleife) =====================

export function updateUnderworld(dt) {
    const stage = getStage(state.stageIndex);
    if (state.stageIndex !== lastStageIndex) resetForStage(stage);
    if (!active) return;

    const dx = SCROLL_SPEED * dt;
    scrollX += dx;
    distance += dx;
    scrollTerrain(dx);

    const playing = state.running && !state.hyperspaceJump && !state.stageTransition;
    updateHazards(dt, playing && !state.bossWarning);
    updateParticles(dt);

    if (playing) {
        keepEnemiesInCave();
        checkPlayerCollisions();
    }

    if (bannerTimer > 0 && !state.stageTransition) bannerTimer -= dt;
}

// ===================== HINTERGRUND =====================

function makeLayer(key, width, height, painter) {
    if (layerCache[key]) return layerCache[key];
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    painter(canvas.getContext('2d'), width, height);
    layerCache[key] = canvas;
    return canvas;
}

// Ferne Felswaende mit leuchtenden Kristallen (nahtlos kachelbar)
function farRockLayer(v) {
    const cfg = VARIANTS[v];
    return makeLayer('rock-' + v, 1600, H, (g, w, h) => {
        const drawWall = (fromTop, base, amp, color) => {
            g.fillStyle = color;
            g.beginPath();
            g.moveTo(0, fromTop ? 0 : h);
            for (let x = 0; x <= w; x += 40) {
                // Sinus-Summen mit ganzzahligen Perioden -> nahtlos
                const n = Math.sin((x / w) * Math.PI * 2 * 3) * 0.5 + Math.sin((x / w) * Math.PI * 2 * 7 + 1.3) * 0.3
                    + Math.sin((x / w) * Math.PI * 2 * 13 + 2.1) * 0.2;
                const y = base + n * amp;
                g.lineTo(x, fromTop ? y : h - y);
            }
            g.lineTo(w, fromTop ? 0 : h);
            g.closePath();
            g.fill();
        };
        drawWall(true, 190, 70, 'rgba(40, 20, 70, 0.55)');
        if (v !== 'lava') drawWall(false, 170, 60, 'rgba(40, 20, 70, 0.55)');

        // Kristalle
        for (let i = 0; i < 26; i++) {
            const x = (i / 26) * w + Math.random() * 40;
            const top = Math.random() < 0.5;
            const y = top ? rand(90, 210) : h - rand(80, 190);
            const color = cfg.crystal[i % 2];
            const glow = getGlowSprite(color, 64);
            g.globalAlpha = 0.35;
            g.drawImage(glow, x - 24, y - 24, 48, 48);
            g.globalAlpha = 0.6;
            g.fillStyle = `rgb(${color})`;
            g.beginPath();
            const s = rand(4, 8);
            g.moveTo(x, y - s * 1.8);
            g.lineTo(x + s * 0.6, y);
            g.lineTo(x, y + s * 0.8);
            g.lineTo(x - s * 0.6, y);
            g.closePath();
            g.fill();
            g.globalAlpha = 1;
        }
    });
}

const SIGNS = [
    { text: 'FINSTERKAFF', color: '244, 114, 182', big: true },
    { text: 'TAXI', color: '250, 204, 21' },
    { text: 'CLUB', color: '217, 70, 239' },
    { text: 'DISKO', color: '56, 189, 248' },
    { text: 'BAR', color: '248, 113, 113' },
    { text: 'PIXELGRUBE', color: '74, 222, 128' },
    { text: 'HOTEL', color: '103, 232, 249' },
    { text: 'KINO', color: '251, 146, 60' },
];

// Unterirdische Neon-Skyline (zwei Ebenen fuer Parallax)
function cityLayer(near) {
    return makeLayer('city-' + (near ? 'near' : 'far'), 1800, H, (g, w, h) => {
        let x = 0;
        let signIndex = near ? 0 : 3;
        while (x < w) {
            const bw = near ? rand(90, 170) : rand(60, 120);
            const bh = near ? rand(170, 360) : rand(240, 430);
            const top = h - bh - (near ? 40 : 60);
            const fill = near ? '#0d0820' : '#150d2b';
            g.fillStyle = fill;
            g.fillRect(x, top, bw, h - top);

            // Fenster
            for (let wy = top + 14; wy < h - 50; wy += 16) {
                for (let wx = x + 8; wx < x + bw - 10; wx += 14) {
                    if (Math.random() < (near ? 0.22 : 0.18)) {
                        g.fillStyle = Math.random() < 0.7 ? 'rgba(250, 204, 21, 0.55)' : 'rgba(56, 189, 248, 0.5)';
                        g.fillRect(wx, wy, 6, 8);
                    }
                }
            }

            // Neon-Kante oben
            g.fillStyle = near ? 'rgba(236, 72, 153, 0.55)' : 'rgba(56, 189, 248, 0.3)';
            g.fillRect(x, top, bw, 2);

            // Schild
            if (Math.random() < (near ? 0.55 : 0.3) && x < w - 220) {
                const sign = SIGNS[signIndex % SIGNS.length];
                signIndex++;
                const size = sign.big && near ? 30 : near ? 20 : 14;
                g.font = `900 ${size}px Arial`;
                const tw = g.measureText(sign.text).width;
                const sx = x + bw / 2;
                const sy = top + (near ? 34 : 26);
                g.save();
                g.shadowColor = `rgb(${sign.color})`;
                g.shadowBlur = near ? 22 : 12;
                g.strokeStyle = `rgba(${sign.color}, 0.9)`;
                g.lineWidth = 2;
                g.strokeRect(sx - tw / 2 - 10, sy - size * 0.8, tw + 20, size * 1.5);
                g.fillStyle = `rgb(${sign.color})`;
                g.textAlign = 'center';
                g.textBaseline = 'middle';
                g.fillText(sign.text, sx, sy);
                g.restore();
            }

            x += bw + rand(4, 18);
        }
    });
}

function drawTiled(ctx, layer, speedFactor, alpha = 1) {
    const offset = (scrollX * speedFactor) % layer.width;
    ctx.globalAlpha = alpha;
    ctx.drawImage(layer, -offset, 0);
    ctx.drawImage(layer, layer.width - offset, 0);
    if (layer.width - offset < W) ctx.drawImage(layer, layer.width * 2 - offset, 0);
    ctx.globalAlpha = 1;
}

/** Ersetzt im Unterwelt-Sektor Sterne und Nebel. Gibt false zurueck, wenn nicht aktiv. */
export function drawUnderworldBackground(ctx) {
    const stage = getStage(state.stageIndex);
    if (state.stageIndex !== lastStageIndex) resetForStage(stage);
    if (!active) return false;

    ctx.save();
    drawTiled(ctx, farRockLayer(variant), 0.18, 0.5);

    if (variant === 'city') {
        drawTiled(ctx, cityLayer(false), 0.25, 0.45);
        drawTiled(ctx, cityLayer(true), 0.45, 0.62);
        // Neon-Dunst ueber der Stadt
        const haze = ctx.createLinearGradient(0, H * 0.35, 0, H);
        haze.addColorStop(0, 'rgba(236, 72, 153, 0)');
        haze.addColorStop(1, 'rgba(236, 72, 153, 0.16)');
        ctx.fillStyle = haze;
        ctx.fillRect(0, 0, W, H);
    }

    if (variant === 'lava') {
        const pulse = 0.5 + Math.sin(performance.now() * 0.002) * 0.5;
        const glow = ctx.createLinearGradient(0, H * 0.45, 0, H);
        glow.addColorStop(0, 'rgba(249, 115, 22, 0)');
        glow.addColorStop(1, `rgba(249, 115, 22, ${0.28 + pulse * 0.12})`);
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);
    }

    // Partikel (hinter den Waenden)
    for (const p of particles) {
        const a = 1 - p.t / p.life;
        if (p.kind === 'rain') {
            ctx.strokeStyle = `rgba(103, 232, 249, ${0.35 * a})`;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - p.vx * 0.03, p.y - p.size);
            ctx.stroke();
        } else if (p.kind === 'ember') {
            ctx.fillStyle = `rgba(251, ${140 + Math.floor(a * 80)}, 60, ${a})`;
            ctx.fillRect(p.x, p.y, p.size, p.size);
        } else {
            ctx.fillStyle = `rgba(148, 163, 184, ${0.5 * a})`;
            ctx.fillRect(p.x, p.y, p.size, p.size);
        }
    }
    ctx.restore();
    return true;
}

// ===================== VORDERGRUND (Fels, Lava, Gefahren) =====================

function drawRock(ctx, points, fromTop) {
    if (points.length < 2) return;
    const [light, dark] = config.rock;

    const rockPath = new Path2D();
    rockPath.moveTo(points[0].x, fromTop ? -10 : H + 10);
    for (const p of points) rockPath.lineTo(p.x, fromTop ? p.h : H - p.h);
    rockPath.lineTo(points[points.length - 1].x, fromTop ? -10 : H + 10);
    rockPath.closePath();

    const edgePath = new Path2D();
    points.forEach((p, i) => {
        const y = fromTop ? p.h : H - p.h;
        if (i === 0) edgePath.moveTo(p.x, y);
        else edgePath.lineTo(p.x, y);
    });

    // Massiver, fast schwarzer Fels ...
    ctx.fillStyle = dark;
    ctx.fill(rockPath);

    // ... mit beleuchtetem Rand innen (Clip auf den Fels), damit er sich klar vom Hintergrund abhebt
    ctx.save();
    ctx.clip(rockPath);
    ctx.strokeStyle = light;
    ctx.lineWidth = 34;
    ctx.stroke(edgePath);
    ctx.strokeStyle = `rgba(${config.edge}, 0.18)`;
    ctx.lineWidth = 14;
    ctx.stroke(edgePath);
    // Gesteinsstruktur: ein paar dunkle Brocken
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    for (const p of points) {
        const y = fromTop ? p.h - 30 : H - p.h + 30;
        const seed = (Math.abs(Math.round(p.rawH * 7 + p.spike)) % 5) + 4;
        ctx.beginPath();
        ctx.ellipse(p.x + seed * 2, y, seed * 2.2, seed * 1.2, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();

    // Stalaktiten / Stalagmiten (nur Optik)
    ctx.fillStyle = light;
    for (const p of points) {
        if (!p.spike) continue;
        const y = fromTop ? p.h : H - p.h;
        const dir = fromTop ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(p.x - 9, y - dir * 2);
        ctx.lineTo(p.x + 9, y - dir * 2);
        ctx.lineTo(p.x + 1, y + dir * p.spike);
        ctx.closePath();
        ctx.fill();
    }

    // Leuchtende Kante (breit + schmal = Glow ohne shadowBlur)
    ctx.strokeStyle = `rgba(${config.edge}, 0.22)`;
    ctx.lineWidth = 9;
    ctx.stroke(edgePath);
    ctx.strokeStyle = `rgba(${config.edge}, 0.9)`;
    ctx.lineWidth = 2.5;
    ctx.stroke(edgePath);

    // Kristalle in der Wand
    for (const p of points) {
        if (!p.crystal) continue;
        const y = fromTop ? p.h - 18 : H - p.h + 18;
        const color = config.crystal[Math.floor(p.x / SEG) & 1];
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.6;
        ctx.drawImage(getGlowSprite(color, 64), p.x - 22, y - 22, 44, 44);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.fillStyle = `rgb(${color})`;
        ctx.fillRect(p.x - 3, y - 6, 6, 12);
    }
}

function drawLava(ctx) {
    const t = performance.now();
    ctx.beginPath();
    ctx.moveTo(-10, H + 10);
    for (let x = -10; x <= W + 10; x += 16) ctx.lineTo(x, H - lavaLevel(x));
    ctx.lineTo(W + 10, H + 10);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, H - 60, 0, H);
    grad.addColorStop(0, '#fb923c');
    grad.addColorStop(0.35, '#ea580c');
    grad.addColorStop(1, '#7c2d12');
    ctx.fillStyle = grad;
    ctx.fill();

    // Helle, wandernde Adern
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = -10; x <= W + 10; x += 16) {
        const y = H - lavaLevel(x) + 4 + Math.sin(x * 0.05 + t * 0.004) * 2;
        if (x === -10) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.stroke();
}

function drawStalactites(ctx) {
    for (const s of stalactites) {
        const shake = s.phase === 'shake' ? Math.sin(performance.now() * 0.08) * 2.5 : 0;
        ctx.save();
        ctx.translate(s.x + shake, s.y);
        ctx.fillStyle = config.rock[0];
        ctx.strokeStyle = `rgba(${config.edge}, 0.95)`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-s.w / 2, 0);
        ctx.lineTo(s.w / 2, 0);
        ctx.lineTo(2, s.len);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Kristallspitze
        ctx.fillStyle = '#67e8f9';
        ctx.beginPath();
        ctx.moveTo(-4, s.len - 14);
        ctx.lineTo(5, s.len - 14);
        ctx.lineTo(2, s.len);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Warnlinie unter wackelnden Stalaktiten
        if (s.phase === 'shake') {
            ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
            ctx.setLineDash([8, 10]);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(s.x, s.y + s.len);
            ctx.lineTo(s.x, H - floorAt(s.x));
            ctx.stroke();
            ctx.setLineDash([]);
        }
    }
}

function drawGeysers(ctx) {
    const t = performance.now();
    for (const g of geysers) {
        const surface = H - lavaLevel(g.x);
        if (g.phase === 'warn') {
            // Blubbernde Warnung auf der Lava
            const pulse = 0.5 + Math.sin(t * 0.02) * 0.5;
            ctx.fillStyle = `rgba(254, 240, 138, ${0.35 + pulse * 0.4})`;
            ctx.beginPath();
            ctx.ellipse(g.x, surface, g.w * 0.7, 10 + pulse * 4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = `rgba(244, 63, 94, ${0.3 + pulse * 0.4})`;
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 8]);
            ctx.strokeRect(g.x - g.w / 2, surface - g.maxH, g.w, g.maxH);
            ctx.setLineDash([]);
            continue;
        }

        const top = H - g.h;
        const grad = ctx.createLinearGradient(0, top, 0, surface);
        grad.addColorStop(0, '#fde68a');
        grad.addColorStop(0.25, '#fb923c');
        grad.addColorStop(1, '#c2410c');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(g.x - g.w * 0.55, surface);
        for (let y = surface; y >= top; y -= 12) {
            const k = (surface - y) / Math.max(1, g.h);
            ctx.lineTo(g.x - g.w * (0.55 - k * 0.15) + Math.sin(y * 0.08 + t * 0.02) * 4, y);
        }
        ctx.arc(g.x, top, g.w * 0.4, Math.PI, 0);
        for (let y = top; y <= surface; y += 12) {
            const k = (surface - y) / Math.max(1, g.h);
            ctx.lineTo(g.x + g.w * (0.55 - k * 0.15) + Math.sin(y * 0.08 + t * 0.02 + 2) * 4, y);
        }
        ctx.closePath();
        ctx.fill();

        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.5;
        ctx.drawImage(getGlowSprite('249, 115, 22', 128), g.x - g.w * 1.4, top - 30, g.w * 2.8, g.h + 60);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
    }
}

function drawBanner(ctx) {
    if (bannerTimer <= 0 || state.stageTransition) return;
    const alpha = clamp(Math.min(bannerTimer, 4.5 - bannerTimer) * 2, 0, 1);
    const stage = getStage(state.stageIndex);
    const part = stage.underworld?.part || 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    const bw = 560;
    const bx = W / 2 - bw / 2;
    const by = 150;
    ctx.fillStyle = 'rgba(8, 3, 18, 0.78)';
    ctx.fillRect(bx, by, bw, 100);
    ctx.strokeStyle = `rgba(${config.edge}, 0.8)`;
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, 100);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 14px Arial';
    ctx.fillStyle = '#c4b5fd';
    ctx.fillText(`SEKTOR UNTERWELT · ${part} / 3`, W / 2, by + 22);
    ctx.font = '900 34px Arial';
    ctx.fillStyle = `rgb(${config.edge})`;
    ctx.fillText(config.banner, W / 2, by + 54);
    ctx.font = '800 13px Arial';
    ctx.fillStyle = '#e5e7eb';
    ctx.fillText(config.hint, W / 2, by + 82);
    ctx.restore();
}

/** Fels, Lava und Gefahren – vor den Gegnern, hinter dem Spieler. */
export function drawUnderworldForeground(ctx) {
    if (!active) return;
    ctx.save();
    drawStalactites(ctx);
    if (variant === 'lava') drawGeysers(ctx);
    drawRock(ctx, terrain.ceil, true);
    if (variant === 'lava') drawLava(ctx);
    else drawRock(ctx, terrain.floor, false);
    drawBanner(ctx);
    ctx.restore();
}
