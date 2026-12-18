import { CONFIG } from './config.js';
import { state } from './state.js';
import { getStage, stages } from './stages.js';
import { audio } from './audio.js';
import { maybeDropPowerup } from './powerups.js';
import { spawnExplosion, spawnDebris, spawnShockwave } from './effects.js';
import { damagePlayer, PLAYER_CORE_RADIUS } from './collisions.js';
import { getBossType, makePalette, syncFrame, frame, toWorld, updateBossExtras, drawBossType } from './boss-types.js';
import { isVertical } from './direction.js';

export function startBossWarning() {
    if (state.bossActive || state.bossWarning) return;
    audio.playSfx('bossWarning');
    state.bossWarning = true;
    state.bossWarningTimer = 3.2;
    state.screenFlash = 1;
    state.screenShake = 18;
    audio.playBoss(state.stageIndex);
}

export function updateBoss(dt) {
    if (state.bossWarning) {
        state.bossWarningTimer -= dt;

        if (state.bossWarningTimer <= 0) {
            spawnBoss();
        }

        return;
    }

    if (!state.boss) return;

    const boss = state.boss;
    syncFrame();

    boss.t += dt;

    // Einfliegen, danach typ-eigene Bewegung
    if (boss.entering) {
        boss.depth += 190 * dt;
        if (boss.depth >= frame.home) boss.entering = false;
        if (boss.type.worldDraw) boss.type.move(boss, 0);
    } else {
        boss.type.move(boss, dt);
    }

    const pos = toWorld(boss.lat, boss.depth);
    boss.x = pos.x;
    boss.y = pos.y;

    // Phase Transitions
    if (boss.hp < boss.maxHp * 0.66 && boss.phase === 1) {
        boss.phase = 2;
        boss.fireTimer = 0.6;
        state.screenFlash = 0.6;
        state.screenShake = 16;
        spawnBossMinions(2);
    }
    if (boss.hp < boss.maxHp * 0.33 && boss.phase === 2) {
        boss.phase = 3;
        boss.fireTimer = 0.4;
        state.screenFlash = 0.8;
        state.screenShake = 22;
        spawnBossMinions(3);
    }

    // Minion-Respawn Timer
    boss.minionTimer -= dt;
    if (boss.minionTimer <= 0 && boss.phase >= 2) {
        const activeMinions = state.enemies.filter(e => e.isMinion).length;
        if (activeMinions < 3 + boss.phase) {
            spawnBossMinions(1);
        }
        boss.minionTimer = 4;
    }

    // Angriffe: zufaellig aus dem Repertoire der aktuellen Phase, nie zweimal hintereinander gleich
    boss.fireTimer -= dt;
    if (boss.fireTimer <= 0 && !boss.entering && !boss.dash && !boss.charge && !boss.lunge) {
        const pool = boss.type.attacks[boss.phase - 1];
        let pick = Math.floor(Math.random() * pool.length);
        if (pool.length > 1 && pool[pick] === boss.lastAttack) pick = (pick + 1) % pool.length;
        boss.lastAttack = pool[pick];
        boss.fireTimer = pool[pick](boss) / boss.rage;
    }

    updateBossExtras(boss, dt, damagePlayer);
    if (state.boss === boss) checkBossContact(boss);

    // Damage Flash
    if (boss.damageFlash > 0) {
        boss.damageFlash -= dt * 4;
    }
}

function checkBossContact(boss) {
    const player = state.player;
    if (player.invulnerable > 0 || boss.entering) return;
    const r = PLAYER_CORE_RADIUS;
    for (const b of boss.type.hitboxes(boss)) {
        const sx = b.w * 0.12;
        const sy = b.h * 0.12;
        const nx = Math.max(b.x + sx, Math.min(player.x, b.x + b.w - sx));
        const ny = Math.max(b.y + sy, Math.min(player.y, b.y + b.h - sy));
        if ((player.x - nx) ** 2 + (player.y - ny) ** 2 < r * r) {
            damagePlayer();
            return;
        }
    }
}

function spawnBoss() {
    const stage = getStage(state.stageIndex);
    const type = getBossType(stage);
    const cycle = Math.floor(state.stageIndex / stages.length);
    syncFrame();

    state.bossWarning = false;
    state.bossActive = true;

    const baseHp = 180 + state.stageIndex * 55 + (stage.bossHpBonus || 0);

    const boss = {
        name: stage.bossName || 'Dread Cruiser',
        type,
        pal: makePalette(type, stage),
        lat: (frame.latLo + frame.latHi) / 2,
        depth: -260,
        entering: true,
        x: 0,
        y: 0,
        w: type.w,
        h: type.h,
        hp: baseHp,
        maxHp: baseHp,
        phase: 1,
        fireTimer: 1.2,
        rage: 1 + cycle * 0.15,
        t: 0,
        minionTimer: 5,
        damageFlash: 0,
        queue: [],
        lasers: [],
        lanes: [],
        api: { spawnMinions: spawnBossMinions },
    };
    if (type.init) type.init(boss);
    const pos = toWorld(boss.lat, boss.depth);
    boss.x = pos.x;
    boss.y = pos.y;
    state.boss = boss;

    state.screenFlash = 0.7;
    state.screenShake = 14;
}

function spawnBossMinions(count) {
    const boss = state.boss;
    if (!boss) return;
    for (let i = 0; i < count; i++) {
        const spawnRange = 200;
        state.enemies.push({
            type: 'drone',
            x: boss.x + (isVertical() ? (Math.random() - 0.5) * spawnRange : -60 + Math.random() * 120),
            y: boss.y + (isVertical() ? -60 + Math.random() * 120 : (Math.random() - 0.5) * spawnRange),
            baseX: isVertical() ? boss.x + (Math.random() - 0.5) * spawnRange : undefined,
            baseY: isVertical() ? undefined : boss.y + (Math.random() - 0.5) * spawnRange,
            w: 44,
            h: 26,
            speed: 140 + Math.random() * 40,
            hp: 2,
            points: 100,
            wave: 30,
            t: Math.random() * 10,
            fireTimer: 1.5 + Math.random(),
            isMinion: true,
        });
    }
}

/** Trefferzonen des Bosses in Weltkoordinaten (fuer Kollisionen) */
export function getBossHitboxes() {
    if (!state.boss) return [];
    syncFrame();
    return state.boss.type.hitboxes(state.boss);
}

/** Schild faengt Kugel ab? (z.B. Schild-Knoten des Waechter-Kerns) */
export function bossBlocksBullet(bullet) {
    const boss = state.boss;
    if (!boss || !boss.type.block) return false;
    return boss.type.block(boss, bullet);
}

/** Treffer auf eine Trefferzone: Schwachpunkte, Panzerung, zerstoerbare Teile */
export function hitBossBox(box, damage) {
    const boss = state.boss;
    if (!boss) return false;
    const part = box.part;
    if (part && !part.dead) {
        part.hp -= damage;
        if (part.hp <= 0) {
            part.dead = true;
            const cx = box.x + box.w / 2;
            const cy = box.y + box.h / 2;
            spawnExplosion(cx, cy, 2.2);
            spawnShockwave(cx, cy, 220, boss.pal.glow, 0.5);
            state.screenShake = Math.max(state.screenShake, 18);
            state.score += 1500;
            boss.fireTimer += 1.2;
            return damageBoss(damage * (box.mult || 1) + boss.maxHp * 0.06);
        }
    }
    return damageBoss(damage * (box.mult || 1));
}

export function damageBoss(amount) {
    if (!state.boss) return false;

    state.boss.hp -= amount;
    state.boss.damageFlash = 1;
    state.screenShake = Math.max(state.screenShake, 4);

    // Debris bei Boss-Treffer
    spawnDebris(state.boss.x - 60 + Math.random() * 80, state.boss.y + (Math.random() - 0.5) * 100, 0.5);

    if (state.boss.hp <= 0) {
        killBoss();
        audio.stopBoss();
        return true;
    }

    return false;
}

function killBoss() {
    state.score += 5000 + state.stageIndex * 1000;

    // === BOSS FINISHER: SLOW-MOTION ===
    state.slowMotion = true;
    state.slowMotionTimer = 1.8;
    state.slowMotionFactor = 0.15;

    // Epische Boss-Kill-Sequenz (mehr Explosionen waehrend Slow-Mo)
    for (let i = 0; i < 8; i++) {
        setTimeout(() => {
            spawnExplosion(
                state.boss ? state.boss.x + (Math.random() - 0.5) * 200 : CONFIG.width / 2,
                state.boss ? state.boss.y + (Math.random() - 0.5) * 150 : CONFIG.height / 2,
                2 + Math.random() * 1.5
            );
        }, i * 150);
    }

    // Boss loeschen
    state.boss = null;
    state.bossActive = false;
    state.bossWarning = false;
    state.bossWarningTimer = 0;
    state.enemyBullets.length = 0;
    state.enemies.length = 0;
    state.killsThisStage = 0;

    // Check for victory at level 99
    if (state.stageIndex >= 98) {
        state.victory = true;
        state.running = false;
        state.screenFlash = 1;
        state.screenShake = 30;
        audio.stopBoss();
        return;
    }

    // Roguelite: Nach der Slow-Motion 1 von 3 Upgrades waehlen
    state.perkPending = true;

    // Hyperspace Jump zum naechsten Level starten
    state.hyperspaceJump = true;
    state.hyperspaceTimer = 3.5;
    state.warpStars = [];

    state.screenFlash = 1;
    state.screenShake = 30;
    audio.stopBoss();

    // Grosse Powerup-Drops nach Boss-Kill
    for (let i = 0; i < 4; i++) {
        maybeDropPowerup(
            CONFIG.width / 2 + (i - 1.5) * 80,
            CONFIG.height / 2
        );
    }
    // Garantiertes Weapon-Up!
    state.powerups.push({
        x: CONFIG.width / 2,
        y: CONFIG.height / 2 + 60,
        type: 'weaponUp',
        speed: 80,
        r: 22,
        t: 0,
    });

    // Garantierte Bombe nach Boss-Kill!
    state.player.bombs = Math.min(state.player.bombs + 1, state.player.maxBombs);

    audio.switchToLevelMusic(isVertical());
}

export function drawBoss(ctx) {
    if (!state.boss) return;
    syncFrame();
    drawBossType(ctx, state.boss);
}

export function drawBossHud(ctx) {
    if (state.bossWarning) {
        ctx.save();

        const flash = Math.floor(performance.now() / 180) % 2 === 0;
        ctx.textAlign = 'center';

        ctx.shadowBlur = 0;
        ctx.fillStyle = flash ? '#ef4444' : '#facc15';
        ctx.font = '900 46px Arial';
        ctx.fillText('WARNING', CONFIG.width / 2, 120);

        ctx.shadowBlur = 0;
        ctx.fillStyle = '#f8fafc';
        ctx.fillText('BOSS INCOMING', CONFIG.width / 2, 158);

        ctx.restore();
        return;
    }

    if (!state.boss) return;

    const boss = state.boss;
    const barWidth = 560;
    const barHeight = 24;
    const x = CONFIG.width / 2 - barWidth / 2;
    const y = 26;

    ctx.save();

    // HP Bar Background
    ctx.fillStyle = 'rgba(15,23,42,.82)';
    ctx.fillRect(x, y, barWidth, barHeight);

    // HP Bar Fill
    const hpPct = boss.hp / boss.maxHp;
    const barColor = boss.phase === 3 ? '#ef4444' : boss.phase === 2 ? '#f97316' : '#facc15';
    ctx.fillStyle = barColor;
    ctx.fillRect(x + 3, y + 3, (barWidth - 6) * hpPct, barHeight - 6);

    // Low HP Pulse
    if (hpPct < 0.25) {
        const pulse = Math.sin(performance.now() * 0.01) * 0.3 + 0.5;
        ctx.fillStyle = `rgba(239, 68, 68, ${pulse})`;
        ctx.fillRect(x + 3, y + 3, (barWidth - 6) * hpPct, barHeight - 6);
    }

    // Border
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, barWidth, barHeight);

    // Boss Name + Phase
    ctx.textAlign = 'center';
    ctx.font = '800 18px Arial';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(boss.name.toUpperCase() + ' \u00B7 PHASE ' + boss.phase, CONFIG.width / 2, y + 48);

    ctx.restore();
}
