// Boss-Typen: jeder Endgegner hat eigenes Aussehen, eigene Bewegung,
// eigene Angriffe und eine eigene Spielmechanik.
//
// Lokales Koordinatensystem (unabhaengig von der Scroll-Richtung):
//   depth = Abstand vom Bildschirmrand, an dem der Boss sitzt (waechst Richtung Spieler)
//   lat   = Position quer dazu
// Gezeichnet wird in einem lokalen Rahmen, in dem "nach vorne" (Richtung Spieler) -x ist
// und lat +y. Im vertikalen Modus dreht drawBoss den Rahmen um -90 Grad.

import { CONFIG } from './config.js';
import { state } from './state.js';
import { assets } from './assets.js';
import { isVertical } from './direction.js';
import { spawnExplosion, spawnHitSpark, spawnShockwave } from './effects.js';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const approach = (cur, target, rate, dt) => cur + (target - cur) * Math.min(1, rate * dt);

// ===================== RAHMEN =====================

export const frame = { vert: false, depthMax: 1280, latLo: 100, latHi: 620, home: 230 };

export function syncFrame() {
    const v = isVertical();
    frame.vert = v;
    frame.depthMax = v ? CONFIG.height : CONFIG.width;
    frame.latLo = v ? 200 : 100;
    frame.latHi = v ? CONFIG.width - 200 : CONFIG.height - 100;
    frame.home = v ? 165 : 230;
}

const latMid = () => (frame.latLo + frame.latHi) / 2;
const latRange = () => (frame.latHi - frame.latLo) / 2;

export function toWorld(lat, depth) {
    return frame.vert ? { x: lat, y: depth } : { x: CONFIG.width - depth, y: lat };
}

export function toLocal(x, y) {
    return frame.vert ? { lat: x, depth: y } : { lat: y, depth: CONFIG.width - x };
}

/** Lokaler Winkel (0 = Richtung Spieler) -> Welt-Richtungsvektor */
function dirWorld(a) {
    const f = Math.cos(a);
    const s = Math.sin(a);
    return frame.vert ? { x: s, y: f } : { x: -f, y: s };
}

const playerLocal = () => toLocal(state.player.x, state.player.y);

/** Punkt im lokalen Zeichenrahmen des Bosses -> Welt */
function partWorld(b, lx, ly) {
    return toWorld(b.lat + ly, b.depth - lx);
}

function aimAngle(lat, depth) {
    const p = playerLocal();
    return Math.atan2(p.lat - lat, p.depth - depth);
}

function muzzle(b) {
    return b.type.muzzle ? b.type.muzzle(b) : { lat: b.lat, depth: b.depth };
}

// ===================== SCHUESSE =====================

function shoot(b, lat, depth, a, speed, r, extra) {
    const p = toWorld(lat, depth);
    const d = dirWorld(a);
    state.enemyBullets.push({
        x: p.x, y: p.y,
        vx: d.x * speed, vy: d.y * speed,
        r, tint: b.pal.glow, _bossPolished: true,
        ...extra,
    });
}

function shootWorld(b, x, y, angle, speed, r, extra) {
    state.enemyBullets.push({
        x, y,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        r, tint: b.pal.glow, _bossPolished: true,
        ...extra,
    });
}

function fan(b, n, spread, speed, r, a0, from) {
    const m = from || muzzle(b);
    const base = a0 ?? aimAngle(m.lat, m.depth);
    for (let i = 0; i < n; i++) {
        const k = n === 1 ? 0 : i / (n - 1) - 0.5;
        shoot(b, m.lat, m.depth, base + k * spread * 2, speed, r);
    }
}

function ring(b, n, speed, r, offset = 0, from, extra) {
    const m = from || muzzle(b);
    for (let i = 0; i < n; i++) {
        shoot(b, m.lat, m.depth, offset + (TAU / n) * i, speed, r, extra);
    }
}

function later(b, t, fn) {
    b.queue.push({ t, fn });
}

function addLaser(b, opts) {
    const laser = {
        t: 0, warn: 0.9, dur: 0.6, width: 28, sweep: 0, track: 0, hit: false,
        ...opts,
    };
    if (laser.aim) {
        const o = laser.src();
        laser.a = aimAngle(o.lat, o.depth) + (laser.aimOffset || 0);
    }
    b.lasers.push(laser);
    return laser;
}

function addLane(b, lat, warn, width) {
    b.lanes.push({ lat, t: 0, warn, width });
}

const ROCK = '168, 132, 96';

// ===================== GEMEINSAME ANGRIFFE =====================
// Jede Funktion feuert und gibt die Abklingzeit bis zum naechsten Angriff zurueck.

const A = {
    // --- Kreuzer ---
    volley(b) {
        const m = muzzle(b);
        for (let i = -2; i <= 2; i++) shoot(b, m.lat + i * 24, m.depth, i * 0.09, 340, 7);
        return 1.15;
    },
    aimedTriple(b) {
        const m = muzzle(b);
        const a = aimAngle(m.lat, m.depth);
        for (let i = -1; i <= 1; i++) shoot(b, m.lat + i * 30, m.depth, a + i * 0.12, 360, 6);
        return 1.3;
    },
    arc(b) {
        fan(b, 8, 0.55, 280, 5, 0);
        return 1.2;
    },
    ringDrift(b) {
        ring(b, 14, 230, 7, Math.random());
        later(b, 0.25, () => fan(b, 3, 0.1, 380, 6));
        return 1.6;
    },
    spiral(b) {
        const base = Math.random() * TAU;
        for (let k = 0; k < 10; k++) {
            later(b, k * 0.07, () => {
                for (let i = 0; i < 3; i++) {
                    const m = muzzle(b);
                    shoot(b, m.lat, m.depth, base + k * 0.32 + (TAU / 3) * i, 240, 6);
                }
            });
        }
        return 1.5;
    },
    aimedScatter(b) {
        const m = muzzle(b);
        const a = aimAngle(m.lat, m.depth);
        for (let i = 0; i < 7; i++) shoot(b, m.lat + rand(-30, 30), m.depth, a + rand(-0.22, 0.22), rand(320, 390), 5);
        return 0.95;
    },
    curtain(b) {
        const m = muzzle(b);
        const gap = clamp(playerLocal().lat + rand(-90, 90), frame.latLo, frame.latHi);
        for (let lat = frame.latLo - 40; lat <= frame.latHi + 40; lat += 30) {
            if (Math.abs(lat - gap) < 55) continue;
            shoot(b, lat, m.depth - 40, 0, 250, 6);
        }
        return 1.45;
    },
    wideVolley(b) {
        const m = muzzle(b);
        for (let i = -6; i <= 6; i++) shoot(b, m.lat + i * 34, m.depth, i * 0.1, 420, 7);
        state.screenShake = Math.max(state.screenShake, 10);
        return 0.95;
    },
    homingFan(b) {
        fan(b, 3, 0.25, 360, 8, undefined);
        for (const bullet of state.enemyBullets.slice(-3)) { bullet.homing = true; bullet.homingTimer = 1; }
        fan(b, 7, 0.45, 340, 5, 0);
        return 1.15;
    },
    doubleRing(b) {
        const off = Math.random() * TAU;
        ring(b, 12, 240, 6, off);
        later(b, 0.18, () => ring(b, 12, 290, 6, off + Math.PI / 12));
        return 1.3;
    },
    mainCannon(b) {
        addLaser(b, { src: () => muzzle(b), aim: true, warn: 1.1, track: 0.6, dur: 0.85, width: 44 });
        later(b, 0.2, () => fan(b, 9, 0.7, 260, 5, 0));
        return 2.1;
    },

    // --- Bohr-Titan ---
    boulder(b, n = 1) {
        const m = muzzle(b);
        const a = aimAngle(m.lat, m.depth);
        for (let i = 0; i < n; i++) {
            const off = n === 1 ? 0 : (i / (n - 1) - 0.5) * 0.8;
            shoot(b, m.lat, m.depth, a + off, 210, 18, {
                tint: ROCK, rock: true,
                split: { t: 0.85 + i * 0.12, n: 7, speed: 230, r: 6 },
            });
        }
        state.screenShake = Math.max(state.screenShake, 6);
        return n > 1 ? 1.7 : 1.3;
    },
    gravel(b) {
        for (let k = 0; k < 2; k++) later(b, k * 0.22, () => fan(b, 5, 0.14, 390, 5));
        return 1.15;
    },
    debris(b) {
        const m = muzzle(b);
        for (let i = 0; i < 11; i++) shoot(b, m.lat, m.depth, rand(-0.75, 0.75), rand(150, 300), rand(4, 7), { tint: ROCK });
        return 1.0;
    },
    drillCharge(b) {
        b.charge = { state: 'warn', t: 0, lat: b.lat, spit: 0 };
        addLane(b, b.lat, 0.85, 130);
        return 3.0;
    },

    // --- Waechter-Kern ---
    eyeBeam(b, warn = 0.9) {
        addLaser(b, { src: () => muzzle(b), aim: true, warn, track: warn * 0.55, dur: 0.45, width: 30 });
        return 1.5;
    },
    eyeBeamTriple(b) {
        for (let k = 0; k < 3; k++) later(b, k * 0.5, () => A.eyeBeam(b, 0.6));
        return 2.1;
    },
    sweep(b) {
        const m = muzzle(b);
        const dir = Math.random() < 0.5 ? -1 : 1;
        addLaser(b, {
            src: () => muzzle(b), a: aimAngle(m.lat, m.depth) - dir * 0.95,
            sweep: dir * 1.55, warn: 1.0, dur: 1.25, width: 34,
        });
        return 2.6;
    },
    twinSweep(b) {
        const m = muzzle(b);
        const a = aimAngle(m.lat, m.depth);
        addLaser(b, { src: () => muzzle(b), a: a - 1.05, sweep: 0.85, warn: 1.0, dur: 1.4, width: 30 });
        addLaser(b, { src: () => muzzle(b), a: a + 1.05, sweep: -0.85, warn: 1.0, dur: 1.4, width: 30 });
        return 2.8;
    },
    flower(b) {
        const off = Math.random() * TAU;
        for (let k = 0; k < 5; k++) later(b, k * 0.16, () => ring(b, 10, 200, 6, off + k * 0.13));
        return 1.7;
    },
    ringAimed(b) {
        ring(b, 12, 210, 6, Math.random());
        fan(b, 3, 0.12, 380, 6);
        return 1.25;
    },

    // --- Flieger-Ass ---
    stream(b) {
        for (let k = 0; k < 6; k++) {
            later(b, k * 0.09, () => {
                const m = muzzle(b);
                const a = aimAngle(m.lat, m.depth);
                shoot(b, m.lat - 14, m.depth, a, 480, 5);
                shoot(b, m.lat + 14, m.depth, a, 480, 5);
            });
        }
        return 1.25;
    },
    strafe(b) {
        b.way = { lat: b.lat < latMid() ? frame.latHi : frame.latLo, depth: frame.home + 60 };
        b.wayT = 1.3;
        for (let k = 0; k < 11; k++) later(b, k * 0.08, () => { const m = muzzle(b); shoot(b, m.lat, m.depth, 0, 430, 6); });
        return 1.35;
    },
    missiles(b, n = 2) {
        const m = muzzle(b);
        for (let i = 0; i < n; i++) {
            const k = n === 1 ? 0 : i / (n - 1) - 0.5;
            shoot(b, m.lat, m.depth, k * 1.6, 250, 8, { homing: true, homingTimer: 1.3 });
        }
        return 1.4;
    },
    fanBurst(b) {
        fan(b, 9, 0.5, 330, 6);
        return 1.0;
    },
    dash(b, count = 1) {
        b.dash = { state: 'warn', t: 0, left: count };
        addLane(b, b.lat, 0.7, 110);
        return 2.7 + (count - 1) * 1.2;
    },

    // --- Brut-Mutter ---
    eggs(b, n = 3) {
        const m = muzzle(b);
        const a = aimAngle(m.lat, m.depth);
        for (let i = 0; i < n; i++) {
            const k = n === 1 ? 0 : i / (n - 1) - 0.5;
            shoot(b, m.lat, m.depth, a + k * 1.0, rand(150, 200), 11, {
                egg: true, split: { t: rand(0.9, 1.3), n: 8, speed: 190, r: 5 },
            });
        }
        b.mouth = 1;
        return n > 3 ? 1.7 : 1.5;
    },
    acid(b) {
        const m = muzzle(b);
        for (let i = 0; i < 12; i++) {
            shoot(b, m.lat, m.depth, rand(-0.8, 0.8), rand(120, 260), 6, { curve: rand(-0.7, 0.7) });
        }
        b.mouth = 0.6;
        return 1.1;
    },
    tendrils(b) {
        const base = aimAngle(muzzle(b).lat, muzzle(b).depth);
        for (let k = 0; k < 10; k++) {
            later(b, k * 0.08, () => {
                for (const s of [-1, 1]) {
                    const m = muzzle(b);
                    shoot(b, m.lat, m.depth, base + s * 0.9, 230, 6, { curve: -s * 1.25 });
                    shoot(b, m.lat, m.depth, base + s * 0.45, 260, 5, { curve: -s * 0.6 });
                }
            });
        }
        return 1.9;
    },
    pulseRing(b) {
        const off = Math.random() * TAU;
        ring(b, 20, 180, 6, off);
        later(b, 0.3, () => ring(b, 20, 220, 6, off + Math.PI / 20));
        return 1.45;
    },
    brood(b) {
        const minions = state.enemies.filter(e => e.isMinion).length;
        if (minions >= 6) return A.acid(b);
        b.api.spawnMinions(2 + (b.phase >= 3 ? 1 : 0));
        b.mouth = 1;
        return 1.3;
    },
};

// ===================== TYPEN =====================

function box(b, lx, ly, a, c, extra) {
    const p = partWorld(b, lx, ly);
    const w = frame.vert ? c : a;
    const h = frame.vert ? a : c;
    return { x: p.x - w / 2, y: p.y - h / 2, w, h, mult: 1, ...extra };
}

function idleDepth(b, dt, off = 0) {
    b.depth = approach(b.depth, frame.home + off, 2.2, dt);
}

export const BOSS_TYPES = {
    // -------------------------------------------------- KREUZER
    cruiser: {
        title: 'SCHLACHTKREUZER',
        hint: 'Rote Warnlinie = Hauptkanone. Ausweichen!',
        color: '#f97316', accent: '#fde68a',
        w: 260, h: 170,
        muzzle: b => ({ lat: b.lat, depth: b.depth + 120 }),
        move(b, dt) {
            const p = playerLocal();
            if (b.phase === 1) b.lat = approach(b.lat, latMid() + Math.sin(b.t * 1.5) * latRange() * 0.8, 3, dt);
            else b.lat = approach(b.lat, p.lat + Math.sin(b.t * 2.5) * 60, b.phase === 2 ? 0.8 : 1.5, dt);
            idleDepth(b, dt, b.phase === 3 ? Math.sin(b.t * 1.8) * 50 : 0);
        },
        attacks: [
            [A.volley, A.aimedTriple, A.arc],
            [A.ringDrift, A.spiral, A.aimedScatter, A.curtain],
            [A.wideVolley, A.homingFan, A.doubleRing, A.mainCannon],
        ],
        hitboxes: b => [box(b, 0, 0, 260, 170)],
        draw: drawCruiser,
    },

    // -------------------------------------------------- FINALES FLAGGSCHIFF
    dreadnought: {
        title: 'FINALES FLAGGSCHIFF',
        hint: 'Es kennt die Tricks aller Bosse!',
        color: '#ef4444', accent: '#fca5a5',
        w: 280, h: 180,
        muzzle: b => ({ lat: b.lat, depth: b.depth + 120 }),
        move(b, dt) {
            const p = playerLocal();
            b.lat = approach(b.lat, b.phase === 1 ? latMid() + Math.sin(b.t * 1.3) * latRange() * 0.8 : p.lat, b.phase === 1 ? 3 : 1.1, dt);
            idleDepth(b, dt, Math.sin(b.t * 1.4) * 40);
        },
        attacks: [
            [A.volley, A.aimedTriple, b => A.boulder(b), b => A.missiles(b)],
            [A.ringDrift, A.sweep, b => A.eggs(b), A.curtain, A.stream],
            [A.wideVolley, A.twinSweep, A.mainCannon, b => A.missiles(b, 4), A.tendrils],
        ],
        hitboxes: b => [box(b, 0, 0, 280, 180)],
        draw: drawCruiser,
    },

    // -------------------------------------------------- BOHR-TITAN
    miner: {
        title: 'BOHR-TITAN',
        hint: 'Felsbrocken zerplatzen. Abstand halten!',
        color: '#f59e0b', accent: '#fde68a',
        w: 300, h: 200,
        muzzle: b => ({ lat: b.lat, depth: b.depth + 150 }),
        init(b) { b.drillSpin = 0; b.charge = null; },
        move(b, dt) {
            b.drillSpin += dt * (b.charge ? 16 : 5);
            const c = b.charge;
            if (c) {
                c.t += dt;
                if (c.state === 'warn') {
                    b.lat = approach(b.lat, c.lat, 6, dt);
                    b.depth = approach(b.depth, frame.home - 40, 3, dt);
                    if (c.t > 0.85) { c.state = 'go'; c.t = 0; state.screenShake = Math.max(state.screenShake, 12); }
                } else if (c.state === 'go') {
                    b.depth += 980 * dt;
                    c.spit -= dt;
                    if (c.spit <= 0) {
                        c.spit = 0.07;
                        const m = muzzle(b);
                        shoot(b, m.lat, m.depth - 120, Math.PI / 2 + rand(-0.2, 0.2), rand(160, 240), 5, { tint: ROCK });
                        shoot(b, m.lat, m.depth - 120, -Math.PI / 2 + rand(-0.2, 0.2), rand(160, 240), 5, { tint: ROCK });
                    }
                    if (b.depth > frame.depthMax * 0.63) { c.state = 'back'; c.t = 0; }
                } else {
                    b.depth = approach(b.depth, frame.home, 1.6, dt);
                    if (Math.abs(b.depth - frame.home) < 12) b.charge = null;
                }
                return;
            }
            b.lat = approach(b.lat, playerLocal().lat, 0.55 + b.phase * 0.15, dt);
            b.lat = clamp(b.lat, frame.latLo, frame.latHi);
            idleDepth(b, dt);
        },
        attacks: [
            [b => A.boulder(b), A.gravel, A.debris],
            [b => A.boulder(b, 2), A.gravel, A.drillCharge, A.debris],
            [b => A.boulder(b, 3), A.drillCharge, A.curtain, A.gravel],
        ],
        hitboxes: b => [
            box(b, 50, 0, 220, 190),
            box(b, -125, 0, 140, 110, { mult: 0.5 }),
        ],
        draw: drawMiner,
    },

    // -------------------------------------------------- WAECHTER-KERN
    core: {
        title: 'WÄCHTER-KERN',
        hint: 'Schild-Knoten abschießen, dann aufs Auge!',
        color: '#22d3ee', accent: '#f0abfc',
        w: 150, h: 150,
        init(b) {
            b.spin = 0;
            b.nodes = Array.from({ length: 8 }, (_, i) => ({ a: (i / 8) * TAU, hp: 6, dead: false, respawn: 0 }));
        },
        move(b, dt) {
            b.spin += dt * (0.6 + b.phase * 0.25);
            for (const n of b.nodes) {
                if (n.dead) {
                    n.respawn -= dt;
                    if (n.respawn <= 0) { n.dead = false; n.hp = 6; }
                }
            }
            b.lat = approach(b.lat, latMid() + Math.sin(b.t * 0.6) * latRange() * 0.7, 2, dt);
            idleDepth(b, dt, 40 + Math.sin(b.t * 1.2) * 45);
        },
        attacks: [
            [A.spiral, b => A.eyeBeam(b), A.ringAimed],
            [A.sweep, A.spiral, b => A.eyeBeam(b), A.flower],
            [A.twinSweep, A.flower, A.eyeBeamTriple, A.spiral],
        ],
        hitboxes: b => [box(b, 0, 0, 140, 140)],
        block(b, bullet) {
            for (const n of b.nodes) {
                if (n.dead) continue;
                const p = partWorld(b, Math.cos(n.a + b.spin) * 140, Math.sin(n.a + b.spin) * 140);
                const dx = bullet.x - p.x;
                const dy = bullet.y - p.y;
                const rr = 22 + (bullet.r || 4);
                if (dx * dx + dy * dy > rr * rr) continue;
                n.hp -= bullet.damage || 1;
                spawnHitSpark(p.x, p.y);
                if (n.hp <= 0) {
                    n.dead = true;
                    n.respawn = 7;
                    spawnExplosion(p.x, p.y, 0.7);
                    state.score += 150;
                }
                return true;
            }
            return false;
        },
        draw: drawCore,
    },

    // -------------------------------------------------- WAFFEN-PLATTFORM
    array: {
        title: 'WAFFEN-PLATTFORM',
        hint: 'Geschütztürme zerstören = Bonus-Schaden!',
        color: '#2dd4bf', accent: '#fef08a',
        w: 200, h: 150,
        muzzle: b => ({ lat: b.lat, depth: b.depth + 90 }),
        init(b) {
            const hp = Math.round(b.maxHp * 0.14);
            b.pods = [-1, 1].map(side => ({ side, off: side * 200, hp, max: hp, dead: false, glow: 0 }));
        },
        move(b, dt) {
            const maxSpread = latRange() - 20;
            const spread = 150 + (Math.sin(b.t * 0.9) * 0.5 + 0.5) * (maxSpread - 150);
            for (const pod of b.pods) {
                pod.off = approach(pod.off, pod.side * spread, 3, dt);
                pod.glow = Math.max(0, pod.glow - dt);
            }
            b.lat = approach(b.lat, latMid() + Math.sin(b.t * 0.5) * 40, 2, dt);
            idleDepth(b, dt);
        },
        attacks: [
            [b => podLaser(b), A.fanBurst, b => crossfire(b)],
            [b => podLaser(b, true), A.curtain, b => crossfire(b), A.aimedScatter],
            [laserGrid, b => podLaser(b, true), A.curtain, b => crossfire(b, true)],
        ],
        hitboxes(b) {
            const boxes = [box(b, 20, 0, 190, 150)];
            for (const pod of b.pods) {
                if (!pod.dead) boxes.push(box(b, 10, pod.off, 110, 80, { part: pod }));
            }
            return boxes;
        },
        draw: drawArray,
    },

    // -------------------------------------------------- NEON-WURM
    serpent: {
        title: 'NEON-WURM',
        hint: 'Der Kopf ist der Schwachpunkt!',
        color: '#a855f7', accent: '#f0abfc',
        w: 90, h: 90,
        worldDraw: true,
        init(b) {
            b.segs = [];
            for (let i = 1; i <= 14; i++) b.segs.push(toWorld(b.lat, b.depth - i * 34));
            b.lunge = null;
            b.heading = frame.vert ? Math.PI / 2 : Math.PI;
            b.mouth = 0;
        },
        move(b, dt) {
            const L = b.lunge;
            if (L) {
                L.t += dt;
                if (L.state === 'warn') {
                    L.target = { x: state.player.x, y: state.player.y };
                    if (L.t > 0.65) { L.state = 'go'; L.t = 0; b.mouth = 1; }
                } else if (L.state === 'go') {
                    const head = toWorld(b.lat, b.depth);
                    const dx = L.target.x - head.x;
                    const dy = L.target.y - head.y;
                    const d = Math.hypot(dx, dy) || 1;
                    const step = Math.min(d, 1000 * dt);
                    const nl = toLocal(head.x + (dx / d) * step, head.y + (dy / d) * step);
                    b.lat = nl.lat;
                    b.depth = nl.depth;
                    if (d < 30 || L.t > 0.85) { L.state = 'back'; L.t = 0; ring(b, 10, 200, 5, Math.random()); }
                } else {
                    b.depth = approach(b.depth, frame.home + 40, 1.8, dt);
                    if (L.t > 1.0) b.lunge = null;
                }
            } else {
                b.lat = approach(b.lat, latMid() + Math.sin(b.t * 1.1) * latRange() * 0.85, 2.2, dt);
                b.depth = approach(b.depth, frame.home + 40 + Math.sin(b.t * 0.75) * 90, 2, dt);
            }

            // Koerper folgt dem Kopf wie eine Kette
            let prev = toWorld(b.lat, b.depth);
            for (const s of b.segs) {
                const dx = s.x - prev.x;
                const dy = s.y - prev.y;
                const d = Math.hypot(dx, dy) || 1;
                if (d > 34) { s.x = prev.x + (dx / d) * 34; s.y = prev.y + (dy / d) * 34; }
                prev = s;
            }

            const head = toWorld(b.lat, b.depth);
            const want = Math.atan2(state.player.y - head.y, state.player.x - head.x);
            let diff = want - b.heading;
            while (diff > Math.PI) diff -= TAU;
            while (diff < -Math.PI) diff += TAU;
            b.heading += diff * Math.min(1, dt * 5);
            b.mouth = Math.max(0, b.mouth - dt * 2.5);
        },
        attacks: [
            [b => spit(b, 3), b => ripple(b), A.ringAimed],
            [lunge, b => ripple(b, true), b => spit(b, 5), A.ringAimed],
            [lunge, mines, A.spiral, b => ripple(b, true)],
        ],
        hitboxes(b) {
            const head = toWorld(b.lat, b.depth);
            const boxes = [{ x: head.x - 45, y: head.y - 45, w: 90, h: 90, mult: 1.5 }];
            b.segs.forEach((s, i) => {
                const sz = 54 - i * 1.6;
                boxes.push({ x: s.x - sz / 2, y: s.y - sz / 2, w: sz, h: sz, mult: 0.6 });
            });
            return boxes;
        },
        draw: drawSerpent,
    },

    // -------------------------------------------------- FLIEGER-ASS
    ace: {
        title: 'FLIEGER-ASS',
        hint: 'Warnstreifen = Sturzflug. Raus aus der Spur!',
        color: '#38bdf8', accent: '#f8fafc',
        w: 140, h: 90,
        muzzle: b => ({ lat: b.lat, depth: b.depth + 80 }),
        init(b) {
            b.way = { lat: b.lat, depth: frame.home };
            b.wayT = 0;
            b.dash = null;
            b.trail = [];
        },
        move(b, dt) {
            b.trail.unshift({ ...toWorld(b.lat, b.depth) });
            if (b.trail.length > 9) b.trail.pop();

            const D = b.dash;
            if (D) {
                D.t += dt;
                if (D.state === 'warn') {
                    b.depth = approach(b.depth, frame.home - 50, 3, dt);
                    if (D.t > 0.7) { D.state = 'go'; D.t = 0; state.screenShake = Math.max(state.screenShake, 8); }
                } else if (D.state === 'go') {
                    b.depth += 1550 * dt;
                    if (b.depth > frame.depthMax + 200) {
                        D.left--;
                        b.depth = -180;
                        if (D.left > 0) {
                            b.lat = clamp(playerLocal().lat, frame.latLo, frame.latHi);
                            D.state = 'warn';
                            D.t = 0;
                            addLane(b, b.lat, 0.7, 110);
                        } else {
                            b.lat = rand(frame.latLo, frame.latHi);
                            D.state = 'back';
                            D.t = 0;
                        }
                    }
                } else {
                    b.depth = approach(b.depth, frame.home, 2.5, dt);
                    if (D.t > 1.1) b.dash = null;
                }
                return;
            }

            b.wayT -= dt;
            if (b.wayT <= 0) {
                b.way = { lat: rand(frame.latLo, frame.latHi), depth: frame.home + rand(-30, 150) };
                b.wayT = 1.2 - b.phase * 0.2;
            }
            b.lat = approach(b.lat, b.way.lat, 3, dt);
            b.depth = approach(b.depth, b.way.depth, 2.5, dt);
        },
        attacks: [
            [A.stream, A.strafe, b => A.missiles(b)],
            [b => A.dash(b), A.fanBurst, b => A.missiles(b, 3), A.stream],
            [b => A.dash(b, 2), b => A.missiles(b, 4), A.ringAimed, A.stream],
        ],
        hitboxes: b => [box(b, 0, 0, 130, 80)],
        draw: drawAce,
    },

    // -------------------------------------------------- BRUT-MUTTER
    hive: {
        title: 'BRUT-MUTTER',
        hint: 'Eier platzen auf. Nicht zu nah ran!',
        color: '#84cc16', accent: '#fef08a',
        w: 230, h: 230,
        muzzle: b => ({ lat: b.lat, depth: b.depth + 110 }),
        init(b) { b.mouth = 0; },
        move(b, dt) {
            b.mouth = Math.max(0, b.mouth - dt * 2);
            b.lat = approach(b.lat, latMid() + Math.sin(b.t * 0.45) * latRange() * 0.6, 1.5, dt);
            idleDepth(b, dt, 25 + Math.sin(b.t * 0.8) * 30);
        },
        attacks: [
            [b => A.eggs(b), A.brood, A.acid],
            [b => A.eggs(b, 5), A.tendrils, A.brood, A.acid],
            [b => A.eggs(b, 5), A.tendrils, A.pulseRing, A.brood],
        ],
        hitboxes: b => [box(b, 0, 0, 200, 200)],
        draw: drawHive,
    },
};

// --- Typ-spezifische Angriffe ---

function podLaser(b, both = false) {
    const alive = b.pods.filter(p => !p.dead);
    if (!alive.length) return A.aimedScatter(b);
    b.podTurn = (b.podTurn || 0) + 1;
    const chosen = both ? alive : [alive[b.podTurn % alive.length]];
    for (const pod of chosen) {
        pod.glow = 1;
        addLaser(b, {
            src: () => ({ lat: b.lat + pod.off, depth: b.depth + 60 }),
            a: 0, warn: 1.0, dur: 0.7, width: 36, owner: pod,
        });
    }
    return both ? 1.7 : 1.3;
}

function crossfire(b, homing = false) {
    for (const pod of b.pods) {
        if (pod.dead) continue;
        const from = { lat: b.lat + pod.off, depth: b.depth + 60 };
        for (let i = 0; i < 5; i++) {
            shoot(b, from.lat, from.depth, -pod.side * (0.12 + i * 0.1), 330, 6);
        }
    }
    if (homing) fan(b, 2, 0.4, 260, 8);
    if (homing) for (const bullet of state.enemyBullets.slice(-2)) { bullet.homing = true; bullet.homingTimer = 1.1; }
    return 1.15;
}

function laserGrid(b) {
    podLaser(b, true);
    later(b, 0.45, () => A.eyeBeam(b, 0.8));
    return 2.3;
}

function spit(b, n) {
    const m = { lat: b.lat, depth: b.depth };
    fan(b, n, 0.13 * (n - 1) / 2 + 0.05, 370, 6, undefined, m);
    b.mouth = 1;
    return 1.0;
}

function ripple(b, both = false) {
    b.segs.forEach((s, i) => {
        later(b, i * 0.055, () => {
            const prev = i === 0 ? toWorld(b.lat, b.depth) : b.segs[i - 1];
            const ang = Math.atan2(prev.y - s.y, prev.x - s.x);
            shootWorld(b, s.x, s.y, ang + Math.PI / 2, 190, 5);
            if (both || i % 2 === 0) shootWorld(b, s.x, s.y, ang - Math.PI / 2, 190, 5);
        });
    });
    return 1.5;
}

function lunge(b) {
    b.lunge = { state: 'warn', t: 0, target: { x: state.player.x, y: state.player.y } };
    return 2.6;
}

function mines(b) {
    b.segs.forEach((s, i) => {
        if (i % 3 !== 1) return;
        shootWorld(b, s.x, s.y, rand(0, TAU), rand(20, 50), 9, { split: { t: rand(1.2, 1.7), n: 6, speed: 180, r: 5 } });
    });
    return 1.3;
}

// ===================== LAUFENDE EFFEKTE =====================

/** Verzoegerte Aktionen, Laser, Warnstreifen, Split- und Kurven-Kugeln */
export function updateBossExtras(b, dt, onPlayerHit) {
    for (let i = b.queue.length - 1; i >= 0; i--) {
        const q = b.queue[i];
        q.t -= dt;
        if (q.t <= 0) {
            b.queue.splice(i, 1);
            q.fn();
        }
    }

    for (let i = b.lanes.length - 1; i >= 0; i--) {
        b.lanes[i].t += dt;
        if (b.lanes[i].t > b.lanes[i].warn + 0.35) b.lanes.splice(i, 1);
    }

    for (let i = b.lasers.length - 1; i >= 0; i--) {
        const L = b.lasers[i];
        L.t += dt;
        if (L.owner && L.owner.dead) { b.lasers.splice(i, 1); continue; }
        if (L.t < L.track) {
            const o = L.src();
            L.a = approach(L.a, aimAngle(o.lat, o.depth) + (L.aimOffset || 0), 6, dt);
        }
        if (L.t > L.warn) {
            L.a += L.sweep * dt;
            if (!L.hit && laserHitsPlayer(L)) {
                L.hit = true;
                onPlayerHit();
            }
        }
        if (L.t > L.warn + L.dur) b.lasers.splice(i, 1);
    }

    const list = state.enemyBullets;
    for (let i = list.length - 1; i >= 0; i--) {
        const bullet = list[i];
        if (bullet.curve) {
            const c = Math.cos(bullet.curve * dt);
            const s = Math.sin(bullet.curve * dt);
            const vx = bullet.vx * c - bullet.vy * s;
            bullet.vy = bullet.vx * s + bullet.vy * c;
            bullet.vx = vx;
        }
        if (!bullet.split) continue;
        bullet.split.t -= dt;
        bullet.vx *= 1 - dt * 0.6;
        bullet.vy *= 1 - dt * 0.6;
        if (bullet.split.t > 0) continue;
        list.splice(i, 1);
        const { n, speed, r } = bullet.split;
        const off = Math.random() * TAU;
        for (let k = 0; k < n; k++) {
            shootWorld(b, bullet.x, bullet.y, off + (TAU / n) * k, speed, r, bullet.rock ? { tint: ROCK } : undefined);
        }
        if (bullet.rock) spawnExplosion(bullet.x, bullet.y, 0.5);
        else spawnShockwave(bullet.x, bullet.y, 60, b.pal.glow, 0.3);
    }
}

function laserOriginWorld(L) {
    const o = L.src();
    return toWorld(o.lat, o.depth);
}

function laserHitsPlayer(L) {
    if (state.player.invulnerable > 0) return false;
    const o = laserOriginWorld(L);
    const d = dirWorld(L.a);
    const px = state.player.x - o.x;
    const py = state.player.y - o.y;
    const proj = px * d.x + py * d.y;
    const dist = proj < 0 ? Math.hypot(px, py) : Math.abs(px * d.y - py * d.x);
    return dist < L.width / 2 + 7;
}

// ===================== FARBEN =====================

function hexToRgb(hex) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

export function makePalette(type, stage) {
    const main = stage.bossColor || type.color;
    const accent = stage.bossAccent || type.accent;
    return { main, accent, glow: hexToRgb(main), accentRgb: hexToRgb(accent) };
}

export function getBossType(stage) {
    return BOSS_TYPES[stage.bossType] || BOSS_TYPES.cruiser;
}

// ===================== ZEICHNEN =====================

function neon(ctx, color, glow, width, alpha = 1) {
    ctx.globalAlpha = alpha * 0.28;
    ctx.strokeStyle = `rgb(${glow})`;
    ctx.lineWidth = width * 3.5;
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.globalAlpha = 1;
}

function poly(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
}

function hullFill(ctx, P, x0, x1) {
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, '#0b1020');
    g.addColorStop(0.5, `rgba(${P.glow}, 0.22)`);
    g.addColorStop(1, '#070a14');
    ctx.fillStyle = '#0b1020';
    ctx.fill();
    ctx.fillStyle = g;
    ctx.fill();
}

function glowDot(ctx, x, y, r, rgb, alpha = 1) {
    ctx.globalAlpha = alpha * 0.25;
    ctx.fillStyle = `rgb(${rgb})`;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.2, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
}

function drawCruiser(ctx, b, P) {
    const frames = ['boss01', 'boss02', 'boss03', 'boss04'].map(k => assets.get(k)).filter(Boolean);
    const big = b.phase === 3;
    const width = big ? 540 : 512;
    const height = big ? 202 : 192;

    ctx.fillStyle = `rgba(${P.glow}, ${big ? 0.14 : 0.1})`;
    ctx.beginPath();
    ctx.arc(0, 0, width * 0.35, 0, TAU);
    ctx.fill();

    if (frames.length) {
        ctx.drawImage(frames[Math.floor(b.t * 8) % frames.length], -width / 2, -height / 2, width, height);
    } else {
        poly(ctx, [-130, -78, 120, -45, 92, 0, 120, 45, -130, 78, -72, 0]);
        hullFill(ctx, P, -130, 120);
        neon(ctx, P.main, P.glow, 3);
    }

    if (b.type === BOSS_TYPES.dreadnought) {
        const pulse = Math.sin(b.t * 5) * 0.5 + 0.5;
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(${P.glow}, ${0.1 + pulse * 0.1})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, width * 0.5, height * 0.55, 0, 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
    }
}

function drawMiner(ctx, b, P) {
    const hot = b.phase === 3 || b.charge;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Greifarme
    for (const s of [-1, 1]) {
        const wob = Math.sin(b.t * 3 + s) * 6;
        ctx.beginPath();
        ctx.moveTo(10, s * 80);
        ctx.lineTo(-70, s * (125 + wob));
        ctx.lineTo(-150, s * (92 + wob));
        neon(ctx, P.accent, P.glow, 6);
        ctx.fillStyle = P.main;
        glowDot(ctx, -150, s * (92 + wob), 9, P.glow);
    }

    // Rumpf
    poly(ctx, [-60, -72, 10, -102, 140, -92, 178, -42, 178, 42, 140, 92, 10, 102, -60, 72]);
    hullFill(ctx, P, -60, 178);
    neon(ctx, P.main, P.glow, 3);

    ctx.beginPath();
    ctx.moveTo(20, -100); ctx.lineTo(20, 100);
    ctx.moveTo(100, -95); ctx.lineTo(100, 95);
    ctx.moveTo(20, -50); ctx.lineTo(160, -50);
    ctx.moveTo(20, 50); ctx.lineTo(160, 50);
    neon(ctx, P.main, P.glow, 1.5, 0.45);

    // Kabine
    ctx.fillStyle = `rgba(${P.accentRgb}, 0.55)`;
    ctx.fillRect(38, -20, 46, 40);
    ctx.strokeStyle = P.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(38, -20, 46, 40);

    // Triebwerke
    const flick = 0.7 + Math.random() * 0.3;
    for (const y of [-55, 0, 55]) {
        ctx.fillStyle = `rgba(${P.glow}, ${0.5 * flick})`;
        ctx.beginPath();
        ctx.ellipse(192, y, 22 * flick, 11, 0, 0, TAU);
        ctx.fill();
    }

    // Bohrer
    poly(ctx, [-60, -74, -205, 0, -60, 74]);
    ctx.fillStyle = hot ? '#3b1a0c' : '#1e1b18';
    ctx.fill();
    neon(ctx, hot ? '#fb923c' : P.accent, hot ? '249, 115, 22' : P.glow, 3);
    ctx.save();
    poly(ctx, [-60, -74, -205, 0, -60, 74]);
    ctx.clip();
    ctx.strokeStyle = hot ? 'rgba(253, 186, 116, 0.8)' : `rgba(${P.accentRgb}, 0.55)`;
    ctx.lineWidth = 5;
    for (let k = 0; k < 7; k++) {
        const u = ((k / 7) + b.drillSpin * 0.06) % 1;
        const x = -60 - u * 145;
        const half = 74 * (1 - u);
        ctx.beginPath();
        ctx.moveTo(x + 10, -half);
        ctx.lineTo(x - 14, half);
        ctx.stroke();
    }
    ctx.restore();
    if (hot) glowDot(ctx, -200, 0, 8, '253, 186, 116', 0.8 + Math.random() * 0.2);
}

function drawCore(ctx, b, P) {
    const p = playerLocal();
    const pulse = Math.sin(b.t * 4) * 0.5 + 0.5;

    ctx.save();
    ctx.rotate(b.spin * 0.35);
    ctx.setLineDash([24, 14]);
    ctx.beginPath();
    ctx.arc(0, 0, 172, 0, TAU);
    neon(ctx, P.main, P.glow, 2.5, 0.7);
    ctx.setLineDash([]);
    ctx.restore();

    // Speichen zu den Knoten
    ctx.beginPath();
    for (const n of b.nodes) {
        if (n.dead) continue;
        const a = n.a + b.spin;
        ctx.moveTo(Math.cos(a) * 100, Math.sin(a) * 100);
        ctx.lineTo(Math.cos(a) * 124, Math.sin(a) * 124);
    }
    neon(ctx, P.main, P.glow, 2, 0.6);

    // Gehaeuse
    ctx.save();
    ctx.rotate(-b.spin * 0.2);
    const pts = [];
    for (let i = 0; i < 8; i++) pts.push(Math.cos(i / 8 * TAU) * 104, Math.sin(i / 8 * TAU) * 104);
    poly(ctx, pts);
    hullFill(ctx, P, -104, 104);
    neon(ctx, P.main, P.glow, 3);
    ctx.restore();

    // Auge
    const sclera = ctx.createRadialGradient(0, 0, 10, 0, 0, 66);
    sclera.addColorStop(0, '#f8fafc');
    sclera.addColorStop(1, `rgba(${P.accentRgb}, 0.85)`);
    ctx.fillStyle = sclera;
    ctx.beginPath();
    ctx.arc(0, 0, 64, 0, TAU);
    ctx.fill();

    if (b.phase === 3) {
        ctx.strokeStyle = 'rgba(220, 38, 38, 0.7)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 7; i++) {
            const a = i / 7 * TAU + 0.3;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * 62, Math.sin(a) * 62);
            ctx.quadraticCurveTo(Math.cos(a + 0.2) * 48, Math.sin(a + 0.2) * 48, Math.cos(a - 0.1) * 36, Math.sin(a - 0.1) * 36);
            ctx.stroke();
        }
    }

    let ix = -(p.depth - b.depth);
    let iy = p.lat - b.lat;
    const il = Math.hypot(ix, iy) || 1;
    ix = (ix / il) * 22;
    iy = (iy / il) * 22;
    const charging = b.lasers.some(L => L.t < L.warn);
    ctx.fillStyle = charging ? '#ef4444' : P.main;
    glowDot(ctx, ix, iy, 30 + pulse * 2, charging ? '239, 68, 68' : P.glow);
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.ellipse(ix, iy, 8, 22, Math.atan2(iy, ix), 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.arc(ix - 10, iy - 10, 6, 0, TAU);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, 66, 0, TAU);
    neon(ctx, P.main, P.glow, 3);

    // Schild-Knoten
    for (const n of b.nodes) {
        const a = n.a + b.spin;
        const x = Math.cos(a) * 140;
        const y = Math.sin(a) * 140;
        if (n.dead) {
            ctx.beginPath();
            ctx.arc(x, y, 14, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - n.respawn / 7));
            neon(ctx, P.main, P.glow, 2, 0.35);
            continue;
        }
        const hp = [];
        for (let i = 0; i < 6; i++) hp.push(x + Math.cos(i / 6 * TAU + a) * 20, y + Math.sin(i / 6 * TAU + a) * 20);
        poly(ctx, hp);
        ctx.fillStyle = '#0b1020';
        ctx.fill();
        neon(ctx, P.accent, P.accentRgb, 2.5);
        ctx.fillStyle = P.accent;
        glowDot(ctx, x, y, 4 + (n.hp / 6) * 5, P.accentRgb, 0.9);
    }
}

function drawArray(ctx, b, P) {
    // Energie-Leitungen
    for (const pod of b.pods) {
        if (pod.dead) continue;
        ctx.beginPath();
        ctx.moveTo(30, 0);
        ctx.lineTo(20, pod.off);
        neon(ctx, P.accent, P.accentRgb, 2, 0.4 + Math.random() * 0.3);
    }

    // Zentrale
    poly(ctx, [-70, -62, 60, -82, 118, -50, 118, 50, 60, 82, -70, 62, -98, 0]);
    hullFill(ctx, P, -98, 118);
    neon(ctx, P.main, P.glow, 3);
    ctx.beginPath();
    ctx.moveTo(10, -70); ctx.lineTo(10, 70);
    ctx.moveTo(60, -78); ctx.lineTo(60, 78);
    neon(ctx, P.main, P.glow, 1.5, 0.4);
    ctx.fillStyle = P.accent;
    glowDot(ctx, -46, 0, 20 + Math.sin(b.t * 5) * 3, P.accentRgb);

    // Geschuetztuerme
    for (const pod of b.pods) {
        const y = pod.off;
        if (pod.dead) {
            poly(ctx, [-30, y - 30, 30, y - 38, 52, y + 10, 10, y + 34, -40, y + 18]);
            ctx.fillStyle = '#111827';
            ctx.fill();
            neon(ctx, '#475569', '71, 85, 105', 2, 0.6);
            if (Math.random() < 0.3) glowDot(ctx, rand(-30, 40), y + rand(-25, 25), 3, '251, 146, 60');
            continue;
        }
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-78, y - 9, 56, 18);
        ctx.strokeStyle = P.accent;
        ctx.lineWidth = 2;
        ctx.strokeRect(-78, y - 9, 56, 18);
        poly(ctx, [-30, y - 40, 40, y - 44, 64, y, 40, y + 44, -30, y + 40, -46, y]);
        hullFill(ctx, P, -46, 64);
        neon(ctx, P.main, P.glow, 2.5);
        const charge = pod.glow > 0 ? pod.glow : 0;
        ctx.fillStyle = charge ? '#ef4444' : P.accent;
        glowDot(ctx, -80, y, 6 + charge * 6, charge ? '239, 68, 68' : P.accentRgb);
        // Lebensbalken
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(-10, y + 50, 60, 6);
        ctx.fillStyle = P.accent;
        ctx.fillRect(-10, y + 50, 60 * clamp(pod.hp / pod.max, 0, 1), 6);
    }
}

function drawSerpent(ctx, b, P) {
    for (let i = b.segs.length - 1; i >= 0; i--) {
        const s = b.segs[i];
        const prev = i === 0 ? toWorld(b.lat, b.depth) : b.segs[i - 1];
        const ang = Math.atan2(prev.y - s.y, prev.x - s.x);
        const r = 30 - i * 1.15;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(ang);
        const fin = Math.sin(b.t * 6 - i * 0.6) * 8;
        ctx.fillStyle = `rgba(${P.glow}, 0.5)`;
        for (const side of [-1, 1]) {
            poly(ctx, [-r * 0.1, side * r * 0.85, -r * 0.9, side * (r + 12 + fin), -r * 0.75, side * r * 0.45]);
            ctx.fill();
        }
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.15, r, 0, 0, TAU);
        ctx.fillStyle = '#0b0718';
        ctx.fill();
        neon(ctx, P.main, P.glow, 2.5);
        ctx.fillStyle = P.accent;
        glowDot(ctx, 0, 0, 3 + (Math.sin(b.t * 5 - i * 0.5) * 0.5 + 0.5) * 4, P.accentRgb, 0.9);
        ctx.restore();
    }

    const head = toWorld(b.lat, b.depth);
    ctx.save();
    ctx.translate(head.x, head.y);
    if (b.lunge && b.lunge.state === 'warn') ctx.translate(rand(-3, 3), rand(-3, 3));
    ctx.rotate(b.heading);
    const m = b.mouth;
    for (const s of [-1, 1]) {
        poly(ctx, [10, s * 10, 64, s * (6 + m * 22), 36, s * 30]);
        ctx.fillStyle = '#140a26';
        ctx.fill();
        neon(ctx, P.accent, P.accentRgb, 2.5);
        ctx.beginPath();
        ctx.moveTo(-20, s * 22);
        ctx.lineTo(-58, s * 40);
        neon(ctx, P.main, P.glow, 3);
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, 44, 32, 0, 0, TAU);
    ctx.fillStyle = '#0b0718';
    ctx.fill();
    neon(ctx, P.main, P.glow, 3.5);
    const angry = b.lunge || b.phase === 3;
    ctx.fillStyle = angry ? '#ef4444' : P.accent;
    for (const s of [-1, 1]) glowDot(ctx, 14, s * 13, 6, angry ? '239, 68, 68' : P.accentRgb);
    if (m > 0.1) {
        ctx.fillStyle = `rgba(${P.accentRgb}, ${m})`;
        glowDot(ctx, 52, 0, 8 * m, P.accentRgb, m);
    }
    ctx.restore();

    // Ziel-Linie vor dem Zustossen
    if (b.lunge && b.lunge.state === 'warn') {
        const t = b.lunge.target;
        ctx.save();
        ctx.setLineDash([14, 10]);
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.5 + Math.sin(b.t * 30) * 0.3})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(head.x, head.y);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(t.x, t.y, 26, 0, TAU);
        ctx.stroke();
        ctx.restore();
    }
}

function aceShape(ctx) {
    poly(ctx, [-96, 0, -30, -18, 18, -62, 60, -62, 40, -22, 72, -14, 72, 14, 40, 22, 60, 62, 18, 62, -30, 18]);
}

function drawAce(ctx, b, P) {
    const dashing = b.dash && b.dash.state === 'go';
    const flame = dashing ? 90 : 28 + Math.random() * 12;
    for (const y of [-11, 11]) {
        const g = ctx.createLinearGradient(72, 0, 72 + flame, 0);
        g.addColorStop(0, `rgba(${P.accentRgb}, 0.95)`);
        g.addColorStop(1, `rgba(${P.glow}, 0)`);
        ctx.fillStyle = g;
        poly(ctx, [70, y - 7, 72 + flame, y, 70, y + 7]);
        ctx.fill();
    }
    if (b.dash && b.dash.state === 'warn') ctx.translate(rand(-2, 2), rand(-2, 2));
    aceShape(ctx);
    hullFill(ctx, P, -96, 72);
    neon(ctx, b.phase === 3 ? '#f87171' : P.main, b.phase === 3 ? '248, 113, 113' : P.glow, 3);
    ctx.beginPath();
    ctx.moveTo(-60, 0); ctx.lineTo(60, 0);
    ctx.moveTo(18, -60); ctx.lineTo(10, -22);
    ctx.moveTo(18, 60); ctx.lineTo(10, 22);
    neon(ctx, P.main, P.glow, 1.5, 0.5);
    ctx.fillStyle = `rgba(${P.accentRgb}, 0.85)`;
    ctx.beginPath();
    ctx.ellipse(-26, 0, 22, 8, 0, 0, TAU);
    ctx.fill();
}

function drawAceGhosts(ctx, b, P) {
    b.trail.forEach((p, i) => {
        if (i % 2 === 0) return;
        ctx.save();
        ctx.translate(p.x, p.y);
        if (frame.vert) ctx.rotate(-Math.PI / 2);
        aceShape(ctx);
        ctx.globalAlpha = 0.16 * (1 - i / b.trail.length);
        ctx.fillStyle = P.main;
        ctx.fill();
        ctx.restore();
    });
    ctx.globalAlpha = 1;
}

function drawHive(ctx, b, P) {
    const pulse = Math.sin(b.t * 3) * 0.5 + 0.5;

    // Tentakel
    ctx.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
        const base = Math.PI * 0.55 + (k / 5) * Math.PI * 0.9 - Math.PI * 0.45;
        const dir = k < 4 ? 1 : -1;
        ctx.beginPath();
        let x = Math.cos(base) * 100 * dir;
        let y = Math.sin(base) * 100;
        ctx.moveTo(x, y);
        for (let s = 1; s <= 6; s++) {
            const wob = Math.sin(b.t * 2.5 + s * 0.8 + k) * 14;
            x += Math.cos(base) * 26 * dir;
            y += Math.sin(base) * 26 + wob * 0.5;
            ctx.lineTo(x + wob * 0.3, y);
        }
        neon(ctx, P.main, P.glow, 5, 0.65);
    }

    // Membran
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * TAU;
        const r = 112 + Math.sin(a * 5 + b.t * 2.2) * 7 + Math.sin(a * 3 - b.t * 1.4) * 5 + pulse * 6;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(0, 0, 10, 0, 0, 125);
    g.addColorStop(0, `rgba(${P.accentRgb}, 0.45)`);
    g.addColorStop(0.5, `rgba(${P.glow}, 0.25)`);
    g.addColorStop(1, '#07120a');
    ctx.fillStyle = '#07120a';
    ctx.fill();
    ctx.fillStyle = g;
    ctx.fill();
    neon(ctx, P.main, P.glow, 3);

    // Eiersaecke
    for (let i = 0; i < 5; i++) {
        const a = Math.PI * 0.35 + (i / 4) * Math.PI * 1.3;
        const r = 16 + Math.sin(b.t * 4 + i) * 3;
        ctx.fillStyle = P.accent;
        glowDot(ctx, Math.cos(a) * 72, Math.sin(a) * 72, r * 0.55, P.accentRgb, 0.7);
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 72, Math.sin(a) * 72, r, 0, TAU);
        neon(ctx, P.main, P.glow, 2, 0.8);
    }

    // Kern
    ctx.fillStyle = b.phase === 3 ? '#ef4444' : P.main;
    glowDot(ctx, 10, 0, 26 + pulse * 6, b.phase === 3 ? '239, 68, 68' : P.glow);

    // Maul
    const m = b.mouth;
    ctx.beginPath();
    ctx.ellipse(-104, 0, 16 + m * 6, 22 + m * 20, 0, 0, TAU);
    ctx.fillStyle = '#020617';
    ctx.fill();
    neon(ctx, P.accent, P.accentRgb, 2.5);
}

function drawLane(ctx, lane, P) {
    const k = clamp(lane.t / lane.warn, 0, 1);
    const flash = Math.floor(lane.t * 12) % 2 === 0;
    const alpha = lane.t > lane.warn ? Math.max(0, 1 - (lane.t - lane.warn) / 0.35) * 0.3 : 0.12 + k * 0.2 + (flash ? 0.08 : 0);
    const half = lane.width / 2;
    ctx.save();
    ctx.fillStyle = `rgba(239, 68, 68, ${alpha})`;
    if (frame.vert) ctx.fillRect(lane.lat - half, 0, lane.width, CONFIG.height);
    else ctx.fillRect(0, lane.lat - half, CONFIG.width, lane.width);

    ctx.strokeStyle = `rgba(254, 202, 202, ${alpha * 2.2})`;
    ctx.lineWidth = 3;
    const n = 7;
    for (let i = 0; i < n; i++) {
        const u = ((i / n) + lane.t * 0.9) % 1;
        const d = u * frame.depthMax;
        const p = toWorld(lane.lat, d);
        const f = dirWorld(0);
        const s = { x: -f.y, y: f.x };
        ctx.beginPath();
        ctx.moveTo(p.x - f.x * 14 + s.x * 22, p.y - f.y * 14 + s.y * 22);
        ctx.lineTo(p.x + f.x * 10, p.y + f.y * 10);
        ctx.lineTo(p.x - f.x * 14 - s.x * 22, p.y - f.y * 14 - s.y * 22);
        ctx.stroke();
    }
    ctx.restore();
}

function drawLaser(ctx, L, P) {
    const o = laserOriginWorld(L);
    const d = dirWorld(L.a);
    const end = { x: o.x + d.x * 2400, y: o.y + d.y * 2400 };
    ctx.save();
    ctx.lineCap = 'round';
    if (L.t < L.warn) {
        const k = L.t / L.warn;
        const flash = Math.floor(L.t * 14) % 2 === 0;
        ctx.setLineDash([18, 12]);
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.35 + k * 0.4 + (flash ? 0.15 : 0)})`;
        ctx.lineWidth = 2 + k * 3;
        ctx.beginPath();
        ctx.moveTo(o.x, o.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = `rgba(${P.glow}, ${0.3 + k * 0.5})`;
        ctx.beginPath();
        ctx.arc(o.x, o.y, 8 + k * L.width * 0.6, 0, TAU);
        ctx.fill();
        if (L.sweep) {
            const sweepEnd = dirWorld(L.a + L.sweep * L.dur);
            ctx.strokeStyle = `rgba(239, 68, 68, ${0.15 + k * 0.2})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(o.x, o.y);
            ctx.lineTo(o.x + sweepEnd.x * 2400, o.y + sweepEnd.y * 2400);
            ctx.stroke();
        }
    } else {
        const life = (L.t - L.warn) / L.dur;
        const fade = life > 0.8 ? (1 - life) / 0.2 : 1;
        const w = L.width * (0.85 + Math.random() * 0.25) * fade;
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(${P.glow}, 0.3)`;
        ctx.lineWidth = w * 2.4;
        ctx.beginPath();
        ctx.moveTo(o.x, o.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
        ctx.strokeStyle = `rgba(${P.glow}, 0.85)`;
        ctx.lineWidth = w;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.lineWidth = w * 0.35;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.beginPath();
        ctx.arc(o.x, o.y, w * 0.9, 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
}

export function drawBossType(ctx, b) {
    const T = b.type;
    const P = b.pal;

    for (const lane of b.lanes) drawLane(ctx, lane, P);
    if (T === BOSS_TYPES.ace) drawAceGhosts(ctx, b, P);

    ctx.save();
    if (T.worldDraw) {
        T.draw(ctx, b, P);
    } else {
        const p = toWorld(b.lat, b.depth);
        ctx.translate(p.x, p.y);
        if (frame.vert) ctx.rotate(-Math.PI / 2);
        T.draw(ctx, b, P);
    }
    ctx.restore();

    for (const L of b.lasers) drawLaser(ctx, L, P);
}
