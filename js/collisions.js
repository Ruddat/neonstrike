import { state } from './state.js';
import { clamp } from './utils.js';
import { maybeDropPowerup } from './powerups.js';
import { startBossWarning, getBossHitboxes, bossBlocksBullet, hitBossBox } from './boss.js';
import { spawnExplosion, spawnHitSpark, spawnComboText, spawnScorePopup, spawnShockwave, spawnGrazeSpark, hitStop } from './effects.js';
import { audio } from './audio.js';
import { comboWindow, onGraze, onPlayerLostLife, perkLevel } from './perks.js';

// Kleine, faire Hitbox (Shmup-Standard): nur der Cockpit-Kern zaehlt bei Kugeln.
export const PLAYER_CORE_RADIUS = 9;
// Koerper-Kollision mit Gegnern etwas groesser als der Kern, aber kleiner als das Sprite.
const PLAYER_BODY_W = 44;
const PLAYER_BODY_H = 22;
// Kugeln, die naeher als dieser Abstand vorbeifliegen, zaehlen als "Graze".
const GRAZE_RADIUS = 38;
import { addBombFragment } from './main.js';

export function updateCollisions() {
    handlePlayerBulletsVsEnemies();
    handleEnemiesVsPlayer();
    handleEnemyBulletsVsPlayer();
}

function handlePlayerBulletsVsEnemies() {
    handlePlayerBulletsVsBoss();

    for (let i = state.enemies.length - 1; i >= 0; i--) {
        const enemy = state.enemies[i];

        for (let j = state.bullets.length - 1; j >= 0; j--) {
            const bullet = state.bullets[j];

            if (
                circleRect(
                    bullet.x,
                    bullet.y,
                    bullet.r,
                    enemy.x - enemy.w / 2,
                    enemy.y - enemy.h / 2,
                    enemy.w,
                    enemy.h
                )
            ) {
                // Hit Spark
                spawnHitSpark(bullet.x, bullet.y);

                if (bullet.pierce && bullet.pierce > 0) {
                    bullet.pierce--;
                } else {
                    state.bullets.splice(j, 1);
                }

                enemy.hp -= bullet.damage;

                if (enemy.hp <= 0) {
                    // Combo System
                    state.comboCount++;
                    state.comboTimer = comboWindow(); // 2 s, mit Perk laenger

                    // Multiplier berechnen
                    if (state.comboCount >= 20) {
                        state.comboMultiplier = 5;
                    } else if (state.comboCount >= 15) {
                        state.comboMultiplier = 4;
                    } else if (state.comboCount >= 10) {
                        state.comboMultiplier = 3;
                    } else if (state.comboCount >= 5) {
                        state.comboMultiplier = 2;
                    } else {
                        state.comboMultiplier = 1;
                    }

                    // Combo Bomb Reward: Bei jedem Multiplier-Sprung = Bomb-Fragment
                    if (state.comboCount === 5 || state.comboCount === 10 ||
                        state.comboCount === 15 || state.comboCount === 20) {
                        addBombFragment();
                    }

                    // Max Combo tracken
                    if (state.comboCount > state.maxCombo) {
                        state.maxCombo = state.comboCount;
                    }

                    // Score mit Multiplier
                    const points = enemy.points * state.comboMultiplier;
                    state.score += points;
                    spawnScorePopup(enemy.x, enemy.y - 10, points,
                        state.comboMultiplier >= 3 ? '#facc15' : state.comboMultiplier === 2 ? '#fde68a' : '#f8fafc');

                    // Kurzer Hit-Stop bei dicken Brocken gibt den Kills Wucht
                    if (enemy.type === 'heavy' || enemy.type === 'wobble') {
                        hitStop(0.05);
                    }
                    state.killsThisStage++;
                    state.waveKills++;

                    // Wave System: Pruefen ob Wave abgeschlossen
                    if (state.waveKills >= state.waveKillsNeeded && state.currentWave < state.totalWaves && !state.bossActive) {
                        state.currentWave++;
                        state.waveKills = 0;
                        state.waveKillsNeeded = 8 + state.stageIndex + state.currentWave * 2;
                        state.waveTransition = true;
                        state.waveTransitionTimer = 1.5;
                        state.screenFlash = 0.2;
                    }

                    // Combo Text anzeigen
                    if (state.comboCount >= 3) {
                        spawnComboText(enemy.x, enemy.y - 30, state.comboCount, state.comboMultiplier);
                    }

                    maybeDropPowerup(enemy.x, enemy.y);

                    // Explosion size based on enemy type
                    let explosionScale = 1;
                    if (enemy.type === 'heavy') {
                        explosionScale = 1.4;
                    } else if (enemy.type === 'wobble') {
                        explosionScale = 1.6;
                    } else if (enemy.type === 'derp') {
                        explosionScale = 0.8;
                    } else if (enemy.type === 'drunk') {
                        explosionScale = 1.0;
                    }
                    spawnExplosion(enemy.x, enemy.y, explosionScale);

                    if (state.killsThisStage >= state.killsForBoss && !state.bossActive) {
                        startBossWarning();
                    }

                    state.enemies.splice(i, 1);
                }

                break;
            }
        }
    }
}

function handleEnemiesVsPlayer() {
    if (state.player.invulnerable > 0) return;

    const player = state.player;

    for (let i = state.enemies.length - 1; i >= 0; i--) {
        const enemy = state.enemies[i];

        // Wobble uses circle collision since it's round
        let hit = false;
        if (enemy.type === 'wobble' || enemy.type === 'derp') {
            // Circle-circle collision for round enemies
            const dx = player.x - enemy.x;
            const dy = player.y - enemy.y;
            const playerR = 16;
            const enemyR = enemy.w / 2;
            hit = dx * dx + dy * dy < (playerR + enemyR) * (playerR + enemyR);
        } else {
            hit = rectsOverlap(
                player.x - PLAYER_BODY_W / 2,
                player.y - PLAYER_BODY_H / 2,
                PLAYER_BODY_W,
                PLAYER_BODY_H,
                enemy.x - enemy.w / 2,
                enemy.y - enemy.h / 2,
                enemy.w,
                enemy.h
            );
        }

        if (hit) {
            // Kamikaze explodiert beim Kontakt
            if (enemy.type === 'kamikaze') {
                spawnExplosion(enemy.x, enemy.y, 1.6);
            } else if (enemy.type === 'wobble') {
                // Wobble: big explosion
                spawnExplosion(enemy.x, enemy.y, 1.8);
            } else {
                spawnExplosion(enemy.x, enemy.y, 0.8);
            }
            state.enemies.splice(i, 1);
            damagePlayer();
            break;
        }
    }
}

function handleEnemyBulletsVsPlayer() {
    if (state.player.invulnerable > 0) return;

    const player = state.player;

    for (let i = state.enemyBullets.length - 1; i >= 0; i--) {
        const bullet = state.enemyBullets[i];
        const dx = bullet.x - player.x;
        const dy = bullet.y - player.y;
        const distSq = dx * dx + dy * dy;

        const hitR = bullet.r + PLAYER_CORE_RADIUS;
        if (distSq < hitR * hitR) {
            state.enemyBullets.splice(i, 1);
            damagePlayer();
            break;
        }

        // GRAZE: knapp vorbei = Bonuspunkte + haelt die Combo am Leben
        if (!bullet.grazed) {
            const grazeR = bullet.r + GRAZE_RADIUS;
            if (distSq < grazeR * grazeR) {
                bullet.grazed = true;
                state.grazeCount = (state.grazeCount || 0) + 1;
                const grazePoints = 10 * state.comboMultiplier;
                state.score += grazePoints;
                state.grazeFlash = 1;
                if (state.comboTimer > 0) {
                    state.comboTimer = Math.min(comboWindow(), state.comboTimer + 0.3);
                }
                spawnGrazeSpark(player.x + dx * 0.5, player.y + dy * 0.5);
                audio.playGraze();
                onGraze();
            }
        }
    }
}

function handlePlayerBulletsVsBoss() {
    if (!state.boss) return;

    const boxes = getBossHitboxes();

    for (let j = state.bullets.length - 1; j >= 0; j--) {
        if (!state.boss) return;
        const bullet = state.bullets[j];

        // Schild-Knoten fangen Kugeln ab
        if (bossBlocksBullet(bullet)) {
            state.bullets.splice(j, 1);
            continue;
        }

        for (const box of boxes) {
            if (box.part && box.part.dead) continue;
            if (!circleRect(bullet.x, bullet.y, bullet.r, box.x, box.y, box.w, box.h)) continue;
            if (bullet.pierce && bullet.pierce > 0) {
                bullet.pierce--;
            } else {
                state.bullets.splice(j, 1);
            }
            hitBossBox(box, bullet.damage);
            break;
        }
    }
}


export function damagePlayer() {
    const player = state.player;

    // Combo wird bei Treffer zurueckgesetzt
    state.comboCount = 0;
    state.comboMultiplier = 1;
    state.comboTimer = 0;

    if (player.shieldTimer > 0) {
        player.shieldTimer = 0;
        player.invulnerable = 1.2;
        state.screenFlash = 0.35;
        state.screenShake = 10;
        spawnShockwave(player.x, player.y, 160, '34, 197, 94', 0.4);
        audio.playSfx('hit');
        clearBulletsAround(player.x, player.y, 140);
        hitStop(0.06);
        return;
    }

    // Waffen-Level verliert 1 Stufe bei Tod (Katakis-Style)
    player.lives--;
    player.invulnerable = 2.0;

    // Deutliches Feedback: Explosion, Schockwelle, Sound, kurzer Freeze
    audio.playSfx('hit', { volume: 1.4 });
    spawnExplosion(player.x, player.y, 1.3);
    spawnShockwave(player.x, player.y, 260, '248, 113, 113', 0.6);
    state.screenFlash = Math.max(state.screenFlash, 0.7);
    state.screenShake = Math.max(state.screenShake, 22);
    hitStop(0.18);

    // Gnaden-Radius: Kugeln um den Spieler herum verschwinden
    clearBulletsAround(player.x, player.y, 260);

    // Weapon Downgrade bei Tod (Perk "Veteran" verhindert das)
    if (player.weaponLevel > 1 && !perkLevel('veteran')) {
        player.weaponLevel--;
    }

    if (player.lives <= 0) {
        player.lives = 0;
        state.gameOver = true;
        state.running = false;
    } else {
        onPlayerLostLife();
    }
}

function clearBulletsAround(x, y, radius) {
    const rr = radius * radius;
    for (let i = state.enemyBullets.length - 1; i >= 0; i--) {
        const b = state.enemyBullets[i];
        const dx = b.x - x;
        const dy = b.y - y;
        if (dx * dx + dy * dy < rr) {
            spawnHitSpark(b.x, b.y);
            state.enemyBullets.splice(i, 1);
        }
    }
}

function circleRect(cx, cy, cr, rx, ry, rw, rh) {
    const closestX = clamp(cx, rx, rx + rw);
    const closestY = clamp(cy, ry, ry + rh);
    const dx = cx - closestX;
    const dy = cy - closestY;

    return dx * dx + dy * dy < cr * cr;
}

function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}
