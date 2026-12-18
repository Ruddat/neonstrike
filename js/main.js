import { CONFIG } from './config.js';
import { state } from './state.js';
import { applyIngamePolish } from './ingame-polish.js';
import { initInput, consumePause, consumeFullscreen, consumeMute, pollGamepad, gamepad, touch, getTouchButtons, isMobile } from './input.js';
import { isVertical } from './direction.js';
import {
    resetPlayer,
    updatePlayer,
    updateBullets,
    drawPlayer,
    drawBullets,
} from './player.js';

import {
    resetEnemies,
    updateEnemies,
    drawEnemies,
    drawEnemyBullets,
} from './enemies.js';

import { updateCollisions } from './collisions.js';
import { audio } from './audio.js';
import { getStage, getScrollDirection } from './stages.js';
import {
    resetPerks,
    openPerkChoice,
    updatePerkChoice,
    drawPerkChoice,
    updateDrones,
    drawDrones,
    onStageStart,
    initPerkInput,
} from './perks.js';
import { isVertical as checkVertical } from './direction.js';

import {
    updateBackground,
    drawBackground,
    resetBgImageScroll,
} from './background.js';

import { assets } from './assets.js';

import {
    updatePowerups,
    drawPowerups,
} from './powerups.js';


import {
    updateBoss,
    drawBoss,
    drawBossHud,
} from './boss.js';

import {
    initIntro,
    updateIntro,
    drawIntro,
} from './intro.js';

import {
    updateEffects,
    drawEffects,
} from './effects.js';

import {
    loadHighscore,
    saveHighscoreIfNeeded,
    addHighscoreEntry,
    getLastName,
    rememberName,
} from './highscore.js';
import { onlineBoard, fetchOnlineScores, submitOnlineScore } from './online-scores.js';
import { arcade } from './arcade-bridge.js';
import { updateUnderworld, drawUnderworldForeground } from './underworld.js';


let introActive = true;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const overlay = document.getElementById('overlay');
const startButton = document.getElementById('startButton');
const fsButton = document.getElementById('fullscreenBtn');
let highscoreButton = null; // Wird in boot() gesetzt

// ===================== FULLSCREEN =====================
export function toggleFullscreen() {
    const shell = document.querySelector('.game-shell');
    if (!document.fullscreenElement) {
        shell.requestFullscreen().catch(() => {});
    } else {
        document.exitFullscreen().catch(() => {});
    }
}

// Fullscreen-Change Styling
document.addEventListener('fullscreenchange', () => {
    const shell = document.querySelector('.game-shell');
    if (document.fullscreenElement) {
        shell.style.width = '100vw';
        shell.style.height = '100vh';
        shell.style.borderRadius = '0';
        shell.style.border = 'none';
    } else {
        shell.style.width = '';
        shell.style.height = '';
        shell.style.borderRadius = '';
        shell.style.border = '';
    }
});

if (fsButton) {
    fsButton.addEventListener('click', toggleFullscreen);
}

// ===================== BOMB FRAGMENT REWARD =====================
export function addBombFragment() {
    const player = state.player;
    player.bombFragments++;
    if (player.bombFragments >= player.maxBombFragments) {
        player.bombFragments = 0;
        player.bombs = Math.min(player.bombs + 1, player.maxBombs);
        // Feedback wenn neue Bombe fertig
        state.screenFlash = Math.max(state.screenFlash, 0.2);
    }
}

function resetGame() {
    // Spielhalle: neuer Lauf (Server startet die Zeitmessung)
    arcade.start();
    document.body.classList.add('is-playing');
    setArcadeResult('', '');

    audio.playIngame();
    state.running = true;
    state.paused = false;
    state.score = 0;
    state.bullets.length = 0;
    state.particles.length = 0;
    state.enemyBullets.length = 0;
    state.enemies.length = 0;
    state.powerups.length = 0;
    state.gameOver = false;
    state.gameOverShown = false;
    state.victory = false;
    state.nameEntry = false;
    state.nameChars = ['A', 'A', 'A'];
    state.nameCursor = 0;
    state.pendingHighscore = null;

    // Graze / Hit-Stop Reset
    state.grazeCount = 0;
    state.grazeFlash = 0;
    state.hitStop = 0;
    state.frameDt = 0;

    // Roguelite-Perks Reset
    resetPerks();

    state.boss = null;
    state.bossActive = false;
    state.bossWarning = false;
    state.bossWarningTimer = 0;
    state.killsThisStage = 0;
    state.killsForBoss = 25;
    state.stageIndex = 0;
    state.stageTransition = false;
    state.stageTransitionTimer = 0;
    state.directionChange = false;
    state.directionChangeTimer = 0;
    state.prevScrollDirection = 'horizontal';
    state.hyperspaceJump = false;
    state.hyperspaceTimer = 0;
    state.warpStars.length = 0;
    state.formationTimer = 0;
    state.formationWave = 0;

    // Scroll-Richtung aus Stage setzen
    const initialStage = getStage(0);
    state.scrollDirection = initialStage.scrollDirection || 'horizontal';

    // Combo Reset
    state.comboCount = 0;
    state.comboTimer = 0;
    state.comboMultiplier = 1;
    state.maxCombo = 0;

    // Overdrive Reset
    state.overdrive = false;
    state.overdriveTimer = 0;
    state.overdriveGlow = 0;

    // Slow-Motion Reset
    state.slowMotion = false;
    state.slowMotionTimer = 0;
    state.slowMotionFactor = 1;

    // Wave System Reset
    state.currentWave = 1;
    state.totalWaves = 5;
    state.waveKills = 0;
    state.waveKillsNeeded = 8;
    state.waveTransition = false;
    state.waveTransitionTimer = 0;

    resetPlayer();
    resetEnemies();

    // Background Cache invalidieren
    backgroundDirty = true;

    overlay.classList.add('is-hidden');
    state.lastTime = performance.now();

    requestAnimationFrame(loop);
}

function loop(time) {
    // Fullscreen-Toggle pruefen
    if (consumeFullscreen()) {
        toggleFullscreen();
    }

    // Name entry input handling
    if (state.nameEntry) {
        handleNameEntryInput();
    }

    // Gamepad abfragen (Buttons setzen Pause/Fire/Bomb-Flags)
    pollGamepad();

    // Sound an/aus (M)
    if (consumeMute()) {
        const muted = audio.toggleMute();
        state.muteToast = { text: muted ? 'SOUND OFF' : 'SOUND ON', timer: 1.4 };
    }

    // Pause-Toggle pruefen
    if (consumePause()) {
        if (state.running && !state.gameOver) {
            state.paused = !state.paused;
            if (!state.paused) {
                state.lastTime = time;
                backgroundDirty = true;
            }
        }
    }

    const dt = Math.min((time - state.lastTime) / 1000, 0.033);
    state.lastTime = time;

    state.frameDt = 0;
    if (state.running && !state.paused) {
        update(dt);
    }

    if (state.muteToast && state.muteToast.timer > 0) {
        state.muteToast.timer -= dt;
    }

    render();

    // Pause-Overlay zeichnen
    if (state.paused) {
        drawPauseOverlay();
    }

    // Name entry overlay
    if (state.nameEntry) {
        drawNameEntryOverlay();
    }

    if (state.running || state.paused || state.nameEntry) {
        requestAnimationFrame(loop);
    }

    // Game-Over nur EINMAL anzeigen
    if (state.gameOver && !state.gameOverShown) {
        state.gameOverShown = true;
        showGameOver();
    }

    // Victory: show once
    if (state.victory && !state.gameOverShown) {
        state.gameOverShown = true;
        showVictory();
    }
}

function update(dt) {
    // === HIT-STOP: Spiel friert fuer ein paar Frames ein (Treffer-Wucht) ===
    if (state.hitStop > 0) {
        state.hitStop -= dt;
        if (state.screenFlash > 0) state.screenFlash -= dt * 1.8;
        return;
    }

    if (state.grazeFlash > 0) {
        state.grazeFlash = Math.max(0, state.grazeFlash - dt * 4);
    }

    // === PERK-AUSWAHL: Spiel steht, nur Warp-Sterne laufen weiter ===
    if (state.perkChoice) {
        updatePerkChoice(dt);
        if (state.hyperspaceJump) updateWarpStars(dt * 0.25);
        return;
    }
    if (state.perkPending && !state.slowMotion) {
        openPerkChoice();
        if (state.perkChoice) return;
    }

    // === SLOW-MOTION (Boss Finisher) ===
    let effectiveDt = dt;
    if (state.slowMotion) {
        state.slowMotionTimer -= dt;
        // Smooth ease-out: starts at 0.15x, returns to 1x
        const progress = 1 - (state.slowMotionTimer / 1.8);
        state.slowMotionFactor = 0.15 + progress * progress * 0.85;
        effectiveDt = dt * state.slowMotionFactor;
        if (state.slowMotionTimer <= 0) {
            state.slowMotion = false;
            state.slowMotionFactor = 1;
        }
    }

    state.frameDt = effectiveDt;

    updateBackground(effectiveDt);
    updatePlayer(effectiveDt);
    updateDrones(effectiveDt);
    updateBullets(effectiveDt);

    // Waehrend Hyperspace-Jump: keine Gegner/Boss/Kollisionen
    if (!state.hyperspaceJump) {
        updateEnemies(effectiveDt);
        updateBoss(effectiveDt);
        updateCollisions();
    }

    // Sektor Unterwelt: Fels scrollt immer, Gefahren/Kollisionen nur im Spiel
    updateUnderworld(effectiveDt);

    updatePowerups(effectiveDt);
    updateEffects(effectiveDt);

    // === OVERDRIVE MODE ===
    if (state.comboMultiplier >= 5 && !state.overdrive) {
        state.overdrive = true;
        state.overdriveTimer = 0;
        state.overdriveGlow = 0;
        state.screenFlash = 0.6;
        state.screenShake = 20;
    }
    if (state.overdrive) {
        state.overdriveTimer += dt;
        state.overdriveGlow = Math.sin(state.overdriveTimer * 6) * 0.3 + 0.7;
        // Overdrive ends when combo drops below x5
        if (state.comboMultiplier < 5) {
            state.overdrive = false;
            state.overdriveGlow = 0;
        }
    }

    // === SHIELD-BASH ===
    if (state.player.shieldBashActive) {
        state.player.shieldBashTimer -= dt;
        if (state.player.shieldBashTimer <= 0) {
            state.player.shieldBashActive = false;
        }
    }
    if (state.player.shieldBashCooldown > 0) {
        state.player.shieldBashCooldown -= dt;
    }

    // Combo Timer
    if (state.comboTimer > 0) {
        state.comboTimer -= dt;
        if (state.comboTimer <= 0) {
            state.comboCount = 0;
            state.comboMultiplier = 1;
        }
    }

    // === WAVE SYSTEM ===
    if (state.waveTransition) {
        state.waveTransitionTimer -= dt;
        if (state.waveTransitionTimer <= 0) {
            state.waveTransition = false;
        }
    }

    // Stage Transition
    if (state.stageTransition) {
        state.stageTransitionTimer -= dt;
        if (state.stageTransitionTimer <= 0) {
            state.stageTransition = false;
        }
    }

    // Hyperspace Jump
    if (state.hyperspaceJump) {
        state.hyperspaceTimer -= dt;
        updateWarpStars(dt);
        // Spieler wackelt beim Warp
        state.player.shakeTimer = 0.05;
        if (state.hyperspaceTimer <= 0) {
            state.hyperspaceJump = false;
            state.warpStars.length = 0;
            state.stageIndex++;
            // Scroll-Richtung aus neuer Stage setzen
            const nextStage = getStage(state.stageIndex);
            const newDirection = nextStage.scrollDirection || 'horizontal';
            const prevDirection = state.scrollDirection;

            // Richtungswechsel erkennen
            if (prevDirection !== newDirection) {
                state.directionChange = true;
                state.directionChangeTimer = 2.5;
                state.prevScrollDirection = prevDirection;
            }

            state.scrollDirection = newDirection;
            // Hintergrund-Bild-Scroll zuruecksetzen
            resetBgImageScroll();
            // Richtungsabhaengige Musik schalten
            audio.switchToLevelMusic(newDirection === 'vertical');
            // Spieler-Repositionierung bei Richtungswechsel
            if (newDirection === 'vertical') {
                state.player.x = CONFIG.width / 2;
                state.player.y = CONFIG.height - 80;
            } else {
                state.player.x = 120;
                state.player.y = CONFIG.height / 2;
            }
            // Boss braucht spaeter mehr Kills - more aggressive scaling at higher levels
            state.killsForBoss = Math.min(60, state.killsForBoss + 3 + Math.floor(state.stageIndex * 0.2));
            state.stageTransition = true;
            state.stageTransitionTimer = 3.0;
            backgroundDirty = true;
            // Wave System Reset fuer neue Stage
            state.currentWave = 1;
            state.totalWaves = 5;
            state.waveKills = 0;
            state.waveKillsNeeded = 8 + state.stageIndex;
            onStageStart();
        }
    }

    // Direction Change Timer
    if (state.directionChange) {
        state.directionChangeTimer -= dt;
        if (state.directionChangeTimer <= 0) {
            state.directionChange = false;
        }
    }

    if (state.screenFlash > 0) {
        state.screenFlash -= dt * 1.8;
    }

    if (state.screenShake > 0) {
        state.screenShake -= dt * 28;
    }
}


function introLoop(time) {
    if (!introActive) return;

    const dt = 0.016;

    updateIntro(dt);

    ctx.clearRect(0, 0, CONFIG.width, CONFIG.height);
    drawIntro(ctx, time);

    requestAnimationFrame(introLoop);
}

// --- Background Cache (Offscreen Canvas) ---
let bgCanvas = null;
let bgCtx = null;
let bgStageIndex = -1;
let backgroundDirty = true;

function ensureBgCanvas() {
    if (!bgCanvas) {
        bgCanvas = document.createElement('canvas');
        bgCanvas.width = CONFIG.width;
        bgCanvas.height = CONFIG.height;
        bgCtx = bgCanvas.getContext('2d');
    }
}

function render() {
    ctx.save();

    const shakeX = (Math.random() - 0.5) * state.screenShake;
    const shakeY = (Math.random() - 0.5) * state.screenShake;

    ctx.translate(shakeX, shakeY);

    // Background: Multi-Layer Parallax
    drawBackground(ctx);

    // Stage Transition Overlay
    if (state.stageTransition) {
        const alpha = Math.min(1, state.stageTransitionTimer * 0.8);
        ctx.fillStyle = `rgba(2, 6, 23, ${alpha})`;
        ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

        if (state.stageTransitionTimer > 1.5) {
            const stage = getStage(state.stageIndex);
            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            // Glow via dickerer Text statt shadowBlur
            ctx.fillStyle = 'rgba(249, 115, 22, 0.3)';
            ctx.font = '900 68px Arial';
            ctx.fillText('LEVEL ' + stage.level + '/99', CONFIG.width / 2, CONFIG.height / 2 - 30);

            ctx.fillStyle = '#f97316';
            ctx.font = '900 64px Arial';
            ctx.fillText('LEVEL ' + stage.level + '/99', CONFIG.width / 2, CONFIG.height / 2 - 30);

            ctx.fillStyle = 'rgba(56, 189, 248, 0.3)';
            ctx.font = '800 30px Arial';
            ctx.fillText(stage.name.toUpperCase(), CONFIG.width / 2, CONFIG.height / 2 + 30);

            ctx.fillStyle = '#bae6fd';
            ctx.font = '800 28px Arial';
            ctx.fillText(stage.name.toUpperCase(), CONFIG.width / 2, CONFIG.height / 2 + 30);

            // Sektor Unterwelt
            if (stage.theme === 'underworld') {
                ctx.fillStyle = 'rgba(236, 72, 153, 0.3)';
                ctx.font = '800 22px Arial';
                ctx.fillText('SEKTOR UNTERWELT · ' + (stage.underworld?.part || 1) + ' / 3', CONFIG.width / 2, CONFIG.height / 2 + 65);
                ctx.fillStyle = '#f472b6';
                ctx.font = '800 20px Arial';
                ctx.fillText('SEKTOR UNTERWELT · ' + (stage.underworld?.part || 1) + ' / 3', CONFIG.width / 2, CONFIG.height / 2 + 65);
            } else if (stage.scrollDirection === 'vertical') {
                ctx.fillStyle = 'rgba(239, 68, 68, 0.3)';
                ctx.font = '800 22px Arial';
                ctx.fillText('VERTICAL SCROLL — 1945 STYLE', CONFIG.width / 2, CONFIG.height / 2 + 65);

                ctx.fillStyle = '#ef4444';
                ctx.font = '800 20px Arial';
                ctx.fillText('VERTICAL SCROLL — 1945 STYLE', CONFIG.width / 2, CONFIG.height / 2 + 65);
            }


            ctx.restore();
        }
    }

    // Direction Change Transition Overlay
    if (state.directionChange) {
        drawDirectionChangeOverlay(ctx);
    }

    // Victory overlay on canvas
    if (state.victory && !state.nameEntry) {
        drawVictoryOverlay();
    }

    // Altes HUD deaktiviert. Neues HUD kommt ueber applyIngamePolish().
    // drawHud();

    drawBossHud(ctx);
    drawBullets(ctx);
    drawEnemyBullets(ctx);
    drawEnemies(ctx);
    drawBoss(ctx);
    drawUnderworldForeground(ctx);
    drawEffects(ctx);
    drawPowerups(ctx);
    drawDrones(ctx);
    drawPlayer(ctx);

    applyIngamePolish(performance.now());

    // Hyperspace Warp Effect (ueber alles)
    if (state.hyperspaceJump) {
        drawHyperspaceEffect(ctx);
    }

    // === OVERDRIVE GLOW (Screen-Overlay wenn aktiv) ===
    if (state.overdrive) {
        ctx.save();
        const glowAlpha = state.overdriveGlow * 0.08;
        ctx.fillStyle = `rgba(249, 115, 22, ${glowAlpha})`;
        ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
        // Vignette
        const vg = ctx.createRadialGradient(
            CONFIG.width / 2, CONFIG.height / 2, CONFIG.height * 0.3,
            CONFIG.width / 2, CONFIG.height / 2, CONFIG.height * 0.8
        );
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(1, `rgba(249, 115, 22, ${glowAlpha * 2})`);
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
        ctx.restore();
    }

    // === SLOW-MOTION OVERLAY ===
    if (state.slowMotion) {
        ctx.save();
        // Leichter Blau-Stich fuer Slow-Mo
        ctx.fillStyle = `rgba(56, 189, 248, ${0.06 * (1 - (state.slowMotionTimer / 1.8))})`;
        ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
        // Scan-Linien
        const scanAlpha = 0.05 * (state.slowMotionTimer / 1.8);
        for (let y = 0; y < CONFIG.height; y += 6) {
            ctx.fillStyle = `rgba(56, 189, 248, ${scanAlpha})`;
            ctx.fillRect(0, y, CONFIG.width, 1);
        }
        ctx.restore();
    }

    // === WAVE TRANSITION ===
    if (state.waveTransition) {
        ctx.save();
        const alpha = Math.min(1, state.waveTransitionTimer * 1.5);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = `rgba(56, 189, 248, ${0.3 * alpha})`;
        ctx.font = '900 48px Arial';
        ctx.fillText('WAVE ' + state.currentWave, CONFIG.width / 2, CONFIG.height / 2 - 20);
        ctx.fillStyle = `rgba(56, 189, 248, ${alpha})`;
        ctx.font = '900 44px Arial';
        ctx.fillText('WAVE ' + state.currentWave, CONFIG.width / 2, CONFIG.height / 2 - 20);
        ctx.fillStyle = `rgba(186, 230, 253, ${0.7 * alpha})`;
        ctx.font = '800 22px Arial';
        ctx.fillText('INCOMING', CONFIG.width / 2, CONFIG.height / 2 + 25);
        ctx.restore();
    }

    drawFlash();

    // Upgrade-Auswahl nach Boss-Kill (ueber allem ausser Touch-Controls)
    drawPerkChoice(ctx);

    // Touch-Controls zeichnen (nur auf Touch-Geraeten)
    if (touch.active) {
        drawTouchControls(ctx);
    }

    drawMuteToast();

    ctx.restore();
}

// ===================== VICTORY OVERLAY =====================
function drawVictoryOverlay() {
    ctx.save();

    ctx.fillStyle = 'rgba(2, 6, 23, 0.75)';
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // YOU WIN!
    ctx.fillStyle = 'rgba(250, 204, 21, 0.3)';
    ctx.font = '900 88px Arial';
    ctx.fillText('YOU WIN!', CONFIG.width / 2, CONFIG.height / 2 - 80);

    ctx.fillStyle = '#facc15';
    ctx.font = '900 84px Arial';
    ctx.fillText('YOU WIN!', CONFIG.width / 2, CONFIG.height / 2 - 80);

    // Score
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 36px Arial';
    ctx.fillText('SCORE: ' + String(state.score).padStart(7, '0'), CONFIG.width / 2, CONFIG.height / 2 - 10);

    ctx.fillStyle = '#bae6fd';
    ctx.font = '800 22px Arial';
    ctx.fillText('Level 99 erreicht! Max Combo: x' + state.maxCombo, CONFIG.width / 2, CONFIG.height / 2 + 30);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 18px Arial';
    ctx.fillText('Druecke ENTER fuer Highscore-Eintrag', CONFIG.width / 2, CONFIG.height / 2 + 70);

    ctx.restore();
}

// ===================== NAME ENTRY =====================
function handleNameEntryInput() {
    // Handled via keydown event listener below
}

// Name entry key handler - set up separately
let nameEntryKeyListener = null;

const NAME_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function cycleNameChar(direction) {
    const current = NAME_ALPHABET.indexOf(state.nameChars[state.nameCursor]);
    const next = (current + direction + NAME_ALPHABET.length) % NAME_ALPHABET.length;
    state.nameChars[state.nameCursor] = NAME_ALPHABET[next];
}

function startNameEntry() {
    state.nameEntry = true;
    state.nameChars = getLastName().split('');
    state.nameCursor = 0;
    state.nameEntryPad = { x: 0, y: 0, fire: true };

    if (nameEntryKeyListener) {
        document.removeEventListener('keydown', nameEntryKeyListener);
    }

    nameEntryKeyListener = (e) => {
        if (!state.nameEntry) {
            document.removeEventListener('keydown', nameEntryKeyListener);
            nameEntryKeyListener = null;
            return;
        }

        e.preventDefault();

        if (e.key === 'ArrowUp') {
            cycleNameChar(1);
        } else if (e.key === 'ArrowDown') {
            cycleNameChar(-1);
        } else if (e.key === 'ArrowLeft' || e.key === 'Backspace') {
            state.nameCursor = Math.max(0, state.nameCursor - 1);
        } else if (e.key === 'ArrowRight') {
            state.nameCursor = Math.min(2, state.nameCursor + 1);
        } else if (e.key === 'Enter') {
            confirmNameEntry();
        } else if (/^[a-z0-9]$/i.test(e.key)) {
            // Direkt tippen: Buchstabe setzen und weiterspringen
            state.nameChars[state.nameCursor] = e.key.toUpperCase();
            state.nameCursor = Math.min(2, state.nameCursor + 1);
        }
    };

    document.addEventListener('keydown', nameEntryKeyListener);
}

// Gamepad-Steuerung der Namenseingabe (flankengesteuert)
function updateNameEntryGamepad() {
    const pad = state.nameEntryPad;
    if (!pad || !gamepad.connected) return;
    const gx = gamepad.x > 0.5 ? 1 : gamepad.x < -0.5 ? -1 : 0;
    const gy = gamepad.y > 0.5 ? 1 : gamepad.y < -0.5 ? -1 : 0;
    if (gx !== pad.x && gx !== 0) state.nameCursor = Math.max(0, Math.min(2, state.nameCursor + gx));
    if (gy !== pad.y && gy !== 0) cycleNameChar(-gy);
    if (gamepad.fire && !pad.fire) confirmNameEntry();
    pad.x = gx;
    pad.y = gy;
    pad.fire = gamepad.fire;
}

// Geometrie der Namensfelder (fuer Zeichnen und Touch/Klick)
function nameEntryLayout() {
    const boxWidth = 72;
    const boxHeight = 80;
    const gap = 20;
    const totalWidth = boxWidth * 3 + gap * 2;
    const startX = CONFIG.width / 2 - totalWidth / 2;
    const boxY = CONFIG.height / 2 - 20;
    const okButton = { x: CONFIG.width / 2 - 80, y: boxY + boxHeight + 78, w: 160, h: 48 };
    return { boxWidth, boxHeight, gap, startX, boxY, okButton };
}

// Touch/Maus: Feld oben = Buchstabe hoch, unten = runter, OK = bestaetigen
canvas.addEventListener('pointerdown', (event) => {
    if (!state.nameEntry) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * CONFIG.width;
    const y = ((event.clientY - rect.top) / rect.height) * CONFIG.height;
    const L = nameEntryLayout();

    const ok = L.okButton;
    if (x >= ok.x && x <= ok.x + ok.w && y >= ok.y && y <= ok.y + ok.h) {
        confirmNameEntry();
        return;
    }

    for (let i = 0; i < 3; i++) {
        const bx = L.startX + i * (L.boxWidth + L.gap);
        if (x >= bx && x <= bx + L.boxWidth && y >= L.boxY - 30 && y <= L.boxY + L.boxHeight + 30) {
            state.nameCursor = i;
            cycleNameChar(y < L.boxY + L.boxHeight / 2 ? 1 : -1);
            return;
        }
    }
});

function confirmNameEntry() {
    if (!state.nameEntry) return;
    const entry = state.pendingHighscore;
    let highlight = null;

    if (entry) {
        entry.name = state.nameChars.join('');
        rememberName(entry.name);
        highlight = { name: entry.name, score: entry.score };

        if (entry.qualifiesLocal) {
            addHighscoreEntry(entry);
        }

        // Online einreichen und Tabelle aktualisieren, sobald die Antwort da ist
        submitOnlineScore(entry).then(() => refreshHighscoreView());
        state.pendingHighscore = null;
    }
    state.nameEntry = false;

    if (nameEntryKeyListener) {
        document.removeEventListener('keydown', nameEntryKeyListener);
        nameEntryKeyListener = null;
    }

    showHighscores({ afterGame: true, highlight, tab: 'all' });
}

function drawNameEntryOverlay() {
    ctx.save();

    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Title
    const localBest = state.pendingHighscore && state.pendingHighscore.qualifiesLocal;
    ctx.fillStyle = '#facc15';
    ctx.font = '900 48px Arial';
    ctx.fillText(localBest ? 'HIGHSCORE!' : 'ONLINE-RANGLISTE', CONFIG.width / 2, CONFIG.height / 2 - 120);

    // Score
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 28px Arial';
    ctx.fillText('SCORE: ' + String(state.score).padStart(7, '0'), CONFIG.width / 2, CONFIG.height / 2 - 70);

    // Name entry boxes
    updateNameEntryGamepad();
    const { boxWidth, boxHeight, gap, startX, boxY, okButton } = nameEntryLayout();

    for (let i = 0; i < 3; i++) {
        const bx = startX + i * (boxWidth + gap);
        const isActive = i === state.nameCursor;

        // Box background
        ctx.fillStyle = isActive ? 'rgba(56, 189, 248, 0.2)' : 'rgba(30, 41, 59, 0.8)';
        ctx.fillRect(bx, boxY, boxWidth, boxHeight);

        // Box border
        ctx.strokeStyle = isActive ? '#38bdf8' : '#475569';
        ctx.lineWidth = isActive ? 3 : 2;
        ctx.strokeRect(bx, boxY, boxWidth, boxHeight);

        // Letter
        ctx.fillStyle = isActive ? '#facc15' : '#f8fafc';
        ctx.font = '900 48px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(state.nameChars[i], bx + boxWidth / 2, boxY + boxHeight / 2);

        // Up/Down arrows
        if (isActive) {
            // Up arrow
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.moveTo(bx + boxWidth / 2, boxY - 18);
            ctx.lineTo(bx + boxWidth / 2 - 12, boxY - 4);
            ctx.lineTo(bx + boxWidth / 2 + 12, boxY - 4);
            ctx.closePath();
            ctx.fill();

            // Down arrow
            ctx.beginPath();
            ctx.moveTo(bx + boxWidth / 2, boxY + boxHeight + 18);
            ctx.lineTo(bx + boxWidth / 2 - 12, boxY + boxHeight + 4);
            ctx.lineTo(bx + boxWidth / 2 + 12, boxY + boxHeight + 4);
            ctx.closePath();
            ctx.fill();
        }
    }

    // Instructions
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 18px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('Tippen oder Pfeiltasten: Name waehlen · ENTER: Bestaetigen', CONFIG.width / 2, boxY + boxHeight + 50);

    // OK-Button (Touch/Maus/Gamepad A)
    ctx.fillStyle = 'rgba(249, 115, 22, 0.9)';
    ctx.fillRect(okButton.x, okButton.y, okButton.w, okButton.h);
    ctx.fillStyle = '#020617';
    ctx.font = '900 20px Arial';
    ctx.fillText('OK', CONFIG.width / 2, okButton.y + okButton.h / 2);

    ctx.restore();
}

// ===================== HIGHSCORE TABLE =====================
// Eine Tabelle mit drei Tabs: Online (alle Zeiten), Heute, Lokal.
const highscoreView = { open: false, tab: 'all', highlight: null, afterGame: false, timer: null };

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[c]);
}

function highscoreRows(entries, showGraze) {
    if (entries.length === 0) {
        return `<tr><td colspan="${showGraze ? 7 : 6}" class="hs-empty">Noch keine Eintraege</td></tr>`;
    }
    const hl = highscoreView.highlight;
    let highlighted = false;
    return entries.map((entry, i) => {
        const isMine = !highlighted && hl && entry.name === hl.name && entry.score === hl.score;
        if (isMine) highlighted = true;
        const classes = [i === 0 ? 'hs-row-top' : '', isMine ? 'hs-row-me' : ''].join(' ').trim();
        return `<tr class="${classes}">`
            + `<td class="hs-rank">${i + 1}</td>`
            + `<td class="hs-name">${escapeHtml(entry.name || '---')}</td>`
            + `<td class="hs-score">${String(Number(entry.score) || 0).padStart(7, '0')}</td>`
            + `<td class="hs-level">${escapeHtml(entry.level || '-')}</td>`
            + `<td class="hs-combo">x${escapeHtml(entry.combo || 0)}</td>`
            + (showGraze ? `<td class="hs-combo">${escapeHtml(entry.graze || 0)}</td>` : '')
            + `<td class="hs-date">${escapeHtml(entry.date || '-')}</td>`
            + '</tr>';
    }).join('');
}

function renderHighscoreView() {
    const container = document.getElementById('highscoreTable');
    if (!container || !highscoreView.open) return;

    const tab = highscoreView.tab;
    const online = tab !== 'local';
    let entries = state.highscores;
    if (tab === 'all') entries = onlineBoard.all;
    if (tab === 'today') entries = onlineBoard.today;

    let status = '';
    if (online && onlineBoard.status === 'loading') status = 'Lade Online-Rangliste …';
    else if (online && onlineBoard.status === 'offline') status = 'Online-Rangliste nicht erreichbar (Spiel ueber einen Webserver mit PHP starten).';
    else if (onlineBoard.lastError && highscoreView.afterGame && online) status = 'Eintrag nicht gespeichert: ' + onlineBoard.lastError;
    else if (highscoreView.afterGame && online && onlineBoard.lastRank) {
        status = `Dein Platz: #${onlineBoard.lastRank} weltweit · #${onlineBoard.lastRankToday} heute`;
    }

    const tabButton = (id, text) => `<button type="button" class="hs-tab${tab === id ? ' is-active' : ''}" data-tab="${id}">${text}</button>`;

    container.innerHTML = `
        <div class="hs-panel">
            <h2 class="hs-title">${tab === 'local' ? 'TOP 10 · DIESES GERÄT' : tab === 'today' ? 'TOP 20 · HEUTE' : 'TOP 50 · ONLINE'}</h2>
            <div class="hs-tabs">${tabButton('all', 'Online')}${tabButton('today', 'Heute')}${tabButton('local', 'Lokal')}</div>
            ${status ? `<p class="hs-status">${escapeHtml(status)}</p>` : ''}
            <div class="hs-scroll">
                <table class="hs-table">
                    <thead><tr><th>#</th><th>Name</th><th>Score</th><th>Level</th><th>Combo</th>${online ? '<th>Graze</th>' : ''}<th>Datum</th></tr></thead>
                    <tbody>${highscoreRows(entries, online)}</tbody>
                </table>
            </div>
            <p class="hs-hint">${highscoreView.afterGame ? 'ENTER / Klick daneben: weiter' : 'ESC / Klick daneben: schliessen'}</p>
        </div>`;

    const mine = container.querySelector('.hs-row-me');
    if (mine) mine.scrollIntoView({ block: 'nearest' });
}

function refreshHighscoreView() {
    renderHighscoreView();
}

function closeHighscores() {
    if (!highscoreView.open) return;
    highscoreView.open = false;
    clearTimeout(highscoreView.timer);
    const container = document.getElementById('highscoreTable');
    if (container) container.classList.add('is-hidden');

    if (highscoreView.afterGame) {
        // Restart-Overlay zeigen
        overlay.querySelector('.eyebrow').textContent = state.victory ? 'Sieg!' : 'Game Over';
        overlay.querySelector('h1').textContent = String(state.score).padStart(7, '0');
        overlay.querySelector('.subtitle').textContent = 'Max Combo: x' + state.maxCombo + ' · Graze: ' + (state.grazeCount || 0) + ' · Druecke Restart';
        startButton.textContent = 'Restart';
        overlay.classList.remove('is-hidden');

        audio.stopIngame();
        audio.stopVertical();
        audio.playMenu();
    }
}

function showHighscores({ afterGame = false, highlight = null, tab = 'all' } = {}) {
    const container = document.getElementById('highscoreTable');
    if (!container) return;

    highscoreView.open = true;
    highscoreView.afterGame = afterGame;
    highscoreView.highlight = highlight;
    highscoreView.tab = tab;
    container.classList.remove('is-hidden');

    if (!afterGame) {
        fetchOnlineScores().then(refreshHighscoreView);
    }
    renderHighscoreView();

    // Nach dem Spiel automatisch weiter (laenger als frueher, damit man die Liste lesen kann)
    clearTimeout(highscoreView.timer);
    if (afterGame) {
        highscoreView.timer = setTimeout(closeHighscores, 20000);
    }
}

function initHighscoreView() {
    const container = document.getElementById('highscoreTable');
    if (!container) return;

    container.addEventListener('click', (event) => {
        const tabButton = event.target.closest('.hs-tab');
        if (tabButton) {
            highscoreView.tab = tabButton.dataset.tab;
            renderHighscoreView();
            if (highscoreView.tab !== 'local' && onlineBoard.status !== 'loading') {
                fetchOnlineScores().then(refreshHighscoreView);
            }
            return;
        }
        // Klick ausserhalb des Panels schliesst
        if (!event.target.closest('.hs-panel')) closeHighscores();
    });

    document.addEventListener('keydown', (event) => {
        if (!highscoreView.open || state.nameEntry) return;
        if (['Enter', 'Escape', 'Space'].includes(event.code)) {
            event.preventDefault();
            closeHighscores();
        }
    });
}

// ===================== SPIELHALLE: ERGEBNIS =====================
function setArcadeResult(text, kind) {
    const el = document.getElementById('arcadeResult');
    if (!el) return;
    el.textContent = text;
    el.className = 'arcade-result' + (kind ? ' is-' + kind : '');
    el.hidden = !text;
}

function showArcadeResult(result) {
    if (result.ok) {
        const message = String(result.message || 'Punkte gespeichert.').replace(/ · /g, ' · ');
        setArcadeResult(message, result.record ? 'gold' : 'ok');
    } else {
        setArcadeResult(result.message || 'Punkte konnten nicht gespeichert werden.', 'bad');
    }
}

// ===================== HYPERSPACE WARP =====================
function initWarpStars() {
    state.warpStars = [];
    for (let i = 0; i < 150; i++) {
        state.warpStars.push({
            angle: Math.random() * Math.PI * 2,
            distance: Math.random() * 40,
            speed: 180 + Math.random() * 500,
            length: 0,
            brightness: 0.3 + Math.random() * 0.7,
            hue: Math.random() > 0.7 ? '#facc15' : Math.random() > 0.5 ? '#f97316' : '#38bdf8',
        });
    }
}

function updateWarpStars(dt) {
    // Warp-Stars beim ersten Aufruf initialisieren
    if (state.warpStars.length === 0) {
        initWarpStars();
    }

    const progress = 1 - (state.hyperspaceTimer / 3.5);
    const maxDist = Math.max(CONFIG.width, CONFIG.height) * 0.9;

    for (const star of state.warpStars) {
        star.distance += star.speed * dt * (1 + progress * 4);
        star.length = 8 + star.distance * (0.2 + progress * 1.2);

        if (star.distance > maxDist) {
            star.distance = Math.random() * 20;
            star.angle = Math.random() * Math.PI * 2;
            star.speed = 180 + Math.random() * 500;
        }
    }
}

function drawHyperspaceEffect(ctx) {
    const progress = 1 - (state.hyperspaceTimer / 3.5);
    const cx = CONFIG.width / 2;
    const cy = CONFIG.height / 2;

    ctx.save();

    // Dunkles Overlay mit Blau-Stich
    const overlayAlpha = 0.3 + progress * 0.4;
    ctx.fillStyle = `rgba(2, 6, 23, ${overlayAlpha})`;
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    // Warp-Streaks (Sternenstreifen vom Zentrum nach aussen)
    for (const star of state.warpStars) {
        const x1 = cx + Math.cos(star.angle) * star.distance;
        const y1 = cy + Math.sin(star.angle) * star.distance;
        const x2 = cx + Math.cos(star.angle) * (star.distance + star.length);
        const y2 = cy + Math.sin(star.angle) * (star.distance + star.length);

        const alpha = star.brightness * Math.min(1, progress * 2.5);

        ctx.strokeStyle = star.hue;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 1 + progress * 2.5;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Zentraler Glow
    const glowR = 60 + progress * 250;
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR);
    gradient.addColorStop(0, `rgba(56, 189, 248, ${0.4 * progress})`);
    gradient.addColorStop(0.3, `rgba(56, 189, 248, ${0.15 * progress})`);
    gradient.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Rand-Vignette (Tunnel-Effekt)
    const vignette = ctx.createRadialGradient(cx, cy, CONFIG.height * 0.2, cx, cy, CONFIG.height * 0.7);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, `rgba(2, 6, 23, ${0.5 + progress * 0.4})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    // HYPERSPACE Text (ohne shadowBlur)
    if (progress > 0.2 && progress < 0.88) {
        const textIn = Math.min(1, (progress - 0.2) * 4);
        const textOut = progress > 0.75 ? 1 - (progress - 0.75) / 0.13 : 1;
        const textAlpha = Math.min(textIn, textOut);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Glow via breiterer Text dahinter
        ctx.fillStyle = `rgba(56, 189, 248, ${textAlpha * 0.3})`;
        ctx.font = '900 60px Arial';
        ctx.fillText('HYPERSPACE', cx, cy - 35);

        ctx.fillStyle = `rgba(56, 189, 248, ${textAlpha})`;
        ctx.font = '900 56px Arial';
        ctx.fillText('HYPERSPACE', cx, cy - 35);

        // Naechste Stage Info
        if (state.stageIndex + 1 < state.maxLevel) {
            const nextStage = getStage(state.stageIndex + 1);
            ctx.fillStyle = `rgba(249, 115, 22, ${textAlpha * 0.3})`;
            ctx.font = '800 28px Arial';
            ctx.fillText('NEXT: LEVEL ' + nextStage.level + '/99 — ' + nextStage.name.toUpperCase(), cx, cy + 25);

            ctx.fillStyle = `rgba(249, 115, 22, ${textAlpha * 0.9})`;
            ctx.font = '800 26px Arial';
            ctx.fillText('NEXT: LEVEL ' + nextStage.level + '/99 — ' + nextStage.name.toUpperCase(), cx, cy + 25);
        }
    }

    // Weisser Flash am Ende des Warps
    if (progress > 0.88) {
        const flashAlpha = ((progress - 0.88) / 0.12) * 0.85;
        ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
        ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
    }

    ctx.restore();
}

// ===================== TOUCH CONTROLS =====================
function drawTouchControls(ctx) {
    const { fireBtn, bombBtn, shieldBashBtn, pauseBtn } = getTouchButtons();

    ctx.save();

    // === Virtueller Joystick ===
    if (touch.joyActive) {
        // Aussenring
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(touch.joyOriginX, touch.joyOriginY, 90, 0, Math.PI * 2);
        ctx.stroke();

        // Knopf
        const knobX = touch.joyOriginX + touch.joyX * 90;
        const knobY = touch.joyOriginY + touch.joyY * 90;

        const knobGradient = ctx.createRadialGradient(knobX, knobY, 0, knobX, knobY, 36);
        knobGradient.addColorStop(0, 'rgba(56, 189, 248, 0.6)');
        knobGradient.addColorStop(1, 'rgba(56, 189, 248, 0.15)');
        ctx.fillStyle = knobGradient;
        ctx.beginPath();
        ctx.arc(knobX, knobY, 36, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
    } else {
        // Inaktiver Joystick-Hinweis (links)
        const hintX = 110;
        const hintY = CONFIG.height - 110;
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hintX, hintY, 70, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.beginPath();
        ctx.arc(hintX, hintY, 70, 0, Math.PI * 2);
        ctx.fill();

        // Pfeil-Hinweis
        ctx.fillStyle = 'rgba(56, 189, 248, 0.3)';
        ctx.font = '700 28px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+', hintX, hintY);
    }

    // === Feuer-Button ===
    const fireGradient = ctx.createRadialGradient(fireBtn.x, fireBtn.y, 0, fireBtn.x, fireBtn.y, fireBtn.r);
    if (touch.focus) {
        fireGradient.addColorStop(0, 'rgba(249, 115, 22, 0.7)');
        fireGradient.addColorStop(1, 'rgba(249, 115, 22, 0.25)');
    } else {
        fireGradient.addColorStop(0, 'rgba(249, 115, 22, 0.45)');
        fireGradient.addColorStop(1, 'rgba(249, 115, 22, 0.1)');
    }
    ctx.fillStyle = fireGradient;
    ctx.beginPath();
    ctx.arc(fireBtn.x, fireBtn.y, fireBtn.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = touch.focus ? 'rgba(249, 115, 22, 0.8)' : 'rgba(249, 115, 22, 0.4)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(fireBtn.x, fireBtn.y, fireBtn.r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = touch.focus ? '#fff' : 'rgba(249, 115, 22, 0.9)';
    ctx.font = '900 24px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FOKUS', fireBtn.x, fireBtn.y - 6);
    ctx.font = '800 11px Arial';
    ctx.fillText('AUTO-FEUER AN', fireBtn.x, fireBtn.y + 16);

    // === Bomben-Button ===
    const bombGradient = ctx.createRadialGradient(bombBtn.x, bombBtn.y, 0, bombBtn.x, bombBtn.y, bombBtn.r);
    if (touch.bomb) {
        bombGradient.addColorStop(0, 'rgba(239, 68, 68, 0.7)');
        bombGradient.addColorStop(1, 'rgba(239, 68, 68, 0.25)');
    } else {
        bombGradient.addColorStop(0, 'rgba(239, 68, 68, 0.4)');
        bombGradient.addColorStop(1, 'rgba(239, 68, 68, 0.1)');
    }
    ctx.fillStyle = bombGradient;
    ctx.beginPath();
    ctx.arc(bombBtn.x, bombBtn.y, bombBtn.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = touch.bomb ? 'rgba(239, 68, 68, 0.8)' : 'rgba(239, 68, 68, 0.4)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(bombBtn.x, bombBtn.y, bombBtn.r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = touch.bomb ? '#fff' : 'rgba(239, 68, 68, 0.9)';
    ctx.font = '900 18px Arial';
    ctx.fillText('BOMB', bombBtn.x, bombBtn.y);

    // Bomben-Anzahl neben dem Button
    ctx.fillStyle = 'rgba(250, 204, 21, 0.8)';
    ctx.font = '800 16px Arial';
    ctx.fillText('x' + state.player.bombs, bombBtn.x, bombBtn.y + bombBtn.r + 18);

    // === Shield-Bash Button (nur wenn Schild aktiv) ===
    if (state.player.shieldTimer > 0) {
        const bashReady = state.player.shieldBashCooldown <= 0;
        const bashGradient = ctx.createRadialGradient(shieldBashBtn.x, shieldBashBtn.y, 0, shieldBashBtn.x, shieldBashBtn.y, shieldBashBtn.r);
        if (bashReady) {
            bashGradient.addColorStop(0, 'rgba(34, 197, 94, 0.6)');
            bashGradient.addColorStop(1, 'rgba(34, 197, 94, 0.15)');
        } else {
            bashGradient.addColorStop(0, 'rgba(34, 197, 94, 0.25)');
            bashGradient.addColorStop(1, 'rgba(34, 197, 94, 0.05)');
        }
        ctx.fillStyle = bashGradient;
        ctx.beginPath();
        ctx.arc(shieldBashBtn.x, shieldBashBtn.y, shieldBashBtn.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = bashReady ? 'rgba(34, 197, 94, 0.8)' : 'rgba(34, 197, 94, 0.3)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(shieldBashBtn.x, shieldBashBtn.y, shieldBashBtn.r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = bashReady ? '#fff' : 'rgba(34, 197, 94, 0.7)';
        ctx.font = '900 13px Arial';
        ctx.fillText('BASH', shieldBashBtn.x, shieldBashBtn.y);
    }

    // === Pause-Button ===
    ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.beginPath();
    ctx.arc(pauseBtn.x, pauseBtn.y, pauseBtn.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(pauseBtn.x, pauseBtn.y, pauseBtn.r, 0, Math.PI * 2);
    ctx.stroke();

    // Pause-Icon (zwei Balken)
    ctx.fillStyle = 'rgba(148, 163, 184, 0.7)';
    ctx.fillRect(pauseBtn.x - 7, pauseBtn.y - 8, 5, 16);
    ctx.fillRect(pauseBtn.x + 2, pauseBtn.y - 8, 5, 16);

    ctx.restore();
}

// ===================== DIRECTION CHANGE OVERLAY =====================
function drawDirectionChangeOverlay(ctx) {
    const t = state.directionChangeTimer;
    const maxT = 2.5;
    const progress = 1 - (t / maxT); // 0→1

    ctx.save();

    // Dunkles Overlay
    const overlayAlpha = t > 2.0 ? (2.5 - t) / 0.5  // Fade in
        : t < 0.5 ? t / 0.5                            // Fade out
        : 1;
    ctx.fillStyle = `rgba(2, 6, 23, ${0.8 * overlayAlpha})`;
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const cx = CONFIG.width / 2;
    const cy = CONFIG.height / 2;

    // Rotierender Pfeil-Effekt
    const isNowVertical = state.scrollDirection === 'vertical';
    const arrowAngle = isNowVertical ? 0 : -Math.PI / 2; // Pfeil zeigt nach unten (vertical) oder nach rechts (horizontal)
    const rotProgress = Math.min(1, progress * 2.5); // Schnelle Rotation am Anfang
    const currentAngle = arrowAngle * rotProgress + (isNowVertical ? -Math.PI / 2 : 0) * (1 - rotProgress);

    // Glow-Kreis
    const glowR = 80 + Math.sin(progress * Math.PI * 4) * 20;
    const gradient = ctx.createRadialGradient(cx, cy - 30, 0, cx, cy - 30, glowR);
    gradient.addColorStop(0, `rgba(56, 189, 248, ${0.3 * overlayAlpha})`);
    gradient.addColorStop(0.5, `rgba(56, 189, 248, ${0.1 * overlayAlpha})`);
    gradient.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cx, cy - 30, glowR, 0, Math.PI * 2);
    ctx.fill();

    // DREHENDER PFEIL
    ctx.save();
    ctx.translate(cx, cy - 30);
    ctx.rotate(currentAngle + Math.sin(progress * Math.PI * 6) * 0.15 * (1 - rotProgress));
    ctx.strokeStyle = `rgba(56, 189, 248, ${0.9 * overlayAlpha})`;
    ctx.lineWidth = 4;
    ctx.fillStyle = `rgba(56, 189, 248, ${0.8 * overlayAlpha})`;

    // Pfeil-Körper
    ctx.beginPath();
    ctx.moveTo(-35, 0);
    ctx.lineTo(25, 0);
    ctx.stroke();

    // Pfeil-Spitze
    ctx.beginPath();
    ctx.moveTo(35, 0);
    ctx.lineTo(18, -12);
    ctx.lineTo(18, 12);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // DIRECTION CHANGE Text
    const titleAlpha = overlayAlpha;
    ctx.fillStyle = `rgba(249, 115, 22, ${0.3 * titleAlpha})`;
    ctx.font = '900 56px Arial';
    ctx.fillText('DIRECTION CHANGE', cx, cy + 55);

    ctx.fillStyle = `rgba(249, 115, 22, ${titleAlpha})`;
    ctx.font = '900 52px Arial';
    ctx.fillText('DIRECTION CHANGE', cx, cy + 55);

    // Neue Richtung anzeigen
    const dirLabel = isNowVertical ? 'VERTICAL SCROLL — 1945 STYLE' : 'HORIZONTAL SCROLL — SIDESCROLLER';
    const dirColor = isNowVertical ? '#ef4444' : '#38bdf8';

    ctx.fillStyle = `rgba(${isNowVertical ? '239, 68, 68' : '56, 189, 248'}, ${0.3 * titleAlpha})`;
    ctx.font = '800 28px Arial';
    ctx.fillText(dirLabel, cx, cy + 100);

    ctx.fillStyle = dirColor;
    ctx.globalAlpha = titleAlpha;
    ctx.font = '800 26px Arial';
    ctx.fillText(dirLabel, cx, cy + 100);
    ctx.globalAlpha = 1;

    // Scan-Linien Effekt
    if (progress < 0.6) {
        const scanAlpha = (1 - progress / 0.6) * 0.15;
        for (let y = 0; y < CONFIG.height; y += 4) {
            ctx.fillStyle = `rgba(56, 189, 248, ${scanAlpha})`;
            ctx.fillRect(0, y, CONFIG.width, 1);
        }
    }

    ctx.restore();
}

function drawMuteToast() {
    const toast = state.muteToast;
    if (!toast || toast.timer <= 0) return;

    ctx.save();
    ctx.globalAlpha = Math.min(1, toast.timer * 2);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.8)';
    ctx.fillRect(CONFIG.width / 2 - 110, CONFIG.height - 90, 220, 44);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    ctx.strokeRect(CONFIG.width / 2 - 110, CONFIG.height - 90, 220, 44);
    ctx.fillStyle = '#bae6fd';
    ctx.font = '900 20px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(toast.text, CONFIG.width / 2, CONFIG.height - 68);
    ctx.restore();
}

function drawFlash() {
    if (state.screenFlash <= 0) return;

    ctx.save();

    ctx.globalAlpha = state.screenFlash * 0.35;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    ctx.restore();
}


function drawHud() {
    const player = state.player;
    const stage = getStage(state.stageIndex);

    ctx.save();

    // SCORE
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 24px Arial';
    ctx.fillText('SCORE', 34, 44);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 24px Arial';
    ctx.fillText(String(state.score).padStart(7, '0'), 34, 76);

    // HI-SCORE
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 24px Arial';
    ctx.fillText('HI-SCORE', CONFIG.width - 210, 44);

    ctx.fillStyle = '#f8fafc';
    ctx.fillText(String(state.highscore || 0).padStart(7, '0'), CONFIG.width - 210, 76);

    // COMBO (Katakis-Style) — ohne shadowBlur
    if (state.comboCount >= 3) {
        ctx.save();
        // Glow via breiterer Text dahinter
        ctx.fillStyle = 'rgba(250, 204, 21, 0.2)';
        ctx.font = '900 36px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('x' + state.comboMultiplier + ' COMBO!', CONFIG.width / 2, 50);

        ctx.fillStyle = '#facc15';
        ctx.font = '900 32px Arial';
        ctx.fillText('x' + state.comboMultiplier + ' COMBO!', CONFIG.width / 2, 50);

        ctx.fillStyle = '#fef3c7';
        ctx.font = '800 18px Arial';
        ctx.fillText(state.comboCount + ' KILLS', CONFIG.width / 2, 76);
        ctx.restore();
    }

    // LIVES
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 24px Arial';
    ctx.textAlign = 'left';
    ctx.fillText('LIVES', 34, 118);

    for (let i = 0; i < player.lives; i++) {
        drawMiniShip(ctx, 48 + i * 34, 145);
    }

    // BOMBS + Fragment Bar
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 24px Arial';
    ctx.fillText('BOMBS', 34, 196);

    for (let i = 0; i < player.bombs; i++) {
        drawBombIcon(ctx, 48 + i * 30, 224);
    }

    // Bomb Fragment Fortschritt
    if (player.bombFragments > 0) {
        const fragX = 48 + player.bombs * 30 + 8;
        ctx.fillStyle = '#94a3b8';
        ctx.font = '800 14px Arial';
        ctx.fillText('NEXT:', fragX, 218);

        // Fragment-Balken
        for (let i = 0; i < player.maxBombFragments; i++) {
            const filled = i < player.bombFragments;
            ctx.fillStyle = filled ? '#f97316' : 'rgba(148,163,184,.25)';
            ctx.fillRect(fragX + i * 16, 224, 12, 12);
        }
    }

    // WEAPON LEVEL BAR (Katakis-Style)
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 18px Arial';
    const weaponLabel = String(player.weaponType || 'laser').toUpperCase();
    ctx.fillText('WPN: ' + weaponLabel + ' LV.' + player.weaponLevel, 34, CONFIG.height - 96);

    // Level-Balken
    const maxBars = player.maxWeaponLevel;
    const activeBars = player.weaponLevel;
    for (let i = 0; i < maxBars; i++) {
        const isActive = i < activeBars;
        if (isActive) {
            const levelColor = player.weaponLevel >= 4 ? '#ef4444'
                : player.weaponLevel >= 3 ? '#f97316'
                : '#22c55e';
            ctx.fillStyle = levelColor;
        } else {
            ctx.fillStyle = 'rgba(148,163,184,.28)';
        }
        ctx.fillRect(34 + i * 36, CONFIG.height - 72, 30, 18);
    }

    // Weapon Timer Balken
    if (player.weaponType !== 'laser' && player.weaponTimer > 0) {
        const maxDuration = player.weaponType === 'spread' ? 16
            : player.weaponType === 'plasma' ? 12
            : player.weaponType === 'railgun' ? 8
            : 14;
        const pct = player.weaponTimer / maxDuration;
        const barW = maxBars * 36 - 6;

        ctx.fillStyle = 'rgba(0,0,0,.4)';
        ctx.fillRect(34, CONFIG.height - 48, barW, 8);

        ctx.fillStyle = pct < 0.25 ? '#ef4444' : '#facc15';
        ctx.fillRect(34, CONFIG.height - 48, barW * pct, 8);
    }

    // SHIELD TIMER
    if (player.shieldTimer > 0) {
        ctx.fillStyle = '#22c55e';
        ctx.font = '800 18px Arial';
        ctx.fillText('SHIELD: ' + player.shieldTimer.toFixed(1) + 's', 34, CONFIG.height - 28);
    }

    // RAPID FIRE TIMER
    if (player.rapidTimer > 0) {
        ctx.fillStyle = '#facc15';
        ctx.font = '800 18px Arial';
        const rapidX = player.shieldTimer > 0 ? 260 : 34;
        ctx.fillText('RAPID: ' + player.rapidTimer.toFixed(1) + 's', rapidX, CONFIG.height - 28);
    }

    // LEVEL X/99
    ctx.textAlign = 'right';
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 24px Arial';
    ctx.fillText('LEVEL ' + stage.level + '/99', CONFIG.width - 34, CONFIG.height - 68);

    ctx.fillStyle = 'rgba(248,250,252,.82)';
    ctx.font = '700 16px Arial';
    ctx.fillText(stage.name.toUpperCase(), CONFIG.width - 34, CONFIG.height - 40);

    // Scroll-Modus Anzeige (vertikal)
    if (isVertical()) {
        ctx.fillStyle = '#ef4444';
        ctx.font = '700 13px Arial';
        ctx.fillText('VERTICAL SCROLL', CONFIG.width - 34, CONFIG.height - 22);
    }

    // === WAVE INDICATOR (zentriert oben) ===
    if (!state.bossActive && !state.bossWarning) {
        ctx.textAlign = 'center';
        const waveColor = state.overdrive ? '#f97316' : '#38bdf8';
        ctx.fillStyle = waveColor;
        ctx.font = '800 14px Arial';
        ctx.fillText('WAVE ' + state.currentWave + '/' + state.totalWaves, CONFIG.width / 2, 20);

        // Wave Progress Bar
        const barW = 120;
        const barH = 4;
        const barX = CONFIG.width / 2 - barW / 2;
        const barY = 26;
        ctx.fillStyle = 'rgba(30, 41, 59, 0.6)';
        ctx.fillRect(barX, barY, barW, barH);
        const wavePct = Math.min(1, state.waveKills / state.waveKillsNeeded);
        ctx.fillStyle = waveColor;
        ctx.fillRect(barX, barY, barW * wavePct, barH);
    }

    // === OVERDRIVE INDICATOR ===
    if (state.overdrive) {
        ctx.textAlign = 'center';
        ctx.fillStyle = `rgba(249, 115, 22, ${state.overdriveGlow})`;
        ctx.font = '900 18px Arial';
        ctx.fillText('OVERDRIVE', CONFIG.width / 2, 44);
    }

    // === SHIELD-BASH STATUS ===
    if (state.player.shieldTimer > 0) {
        ctx.textAlign = 'left';
        const bashReady = state.player.shieldBashCooldown <= 0;
        ctx.fillStyle = bashReady ? '#22c55e' : '#475569';
        ctx.font = '700 12px Arial';
        ctx.fillText(bashReady ? 'BASH [E] READY' : 'BASH [E] ' + Math.ceil(state.player.shieldBashCooldown) + 's', 34, CONFIG.height - 8);
    }

    // FULLSCREEN HINT (nur Desktop)
    if (!touch.active) {
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(148,163,184,.4)';
        ctx.font = '700 12px Arial';
        ctx.fillText('F = Fullscreen', CONFIG.width - 34, 20);
    }

    ctx.restore();
}

function drawMiniShip(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(0.55, 0.55);

    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.moveTo(28, 0);
    ctx.lineTo(-18, -14);
    ctx.lineTo(-8, 0);
    ctx.lineTo(-18, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-7, -5, 13, 10);

    ctx.fillStyle = '#f97316';
    ctx.fillRect(-20, -3, 8, 6);

    ctx.restore();
}

function drawBombIcon(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);

    // Glow via semi-transparente Form statt shadowBlur
    ctx.fillStyle = 'rgba(249, 115, 22, 0.15)';
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(3, -3, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
}

function drawPauseOverlay() {
    ctx.save();

    ctx.fillStyle = 'rgba(2, 6, 23, 0.65)';
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Glow via dickerer Text statt shadowBlur
    ctx.fillStyle = 'rgba(249, 115, 22, 0.3)';
    ctx.font = '900 68px Arial';
    ctx.fillText('PAUSE', CONFIG.width / 2, CONFIG.height / 2 - 30);

    ctx.fillStyle = '#f97316';
    ctx.font = '900 64px Arial';
    ctx.fillText('PAUSE', CONFIG.width / 2, CONFIG.height / 2 - 30);

    ctx.fillStyle = '#bae6fd';
    ctx.font = '800 22px Arial';
    ctx.fillText(touch.active ? 'Tap Pause um fortzufahren' : 'P druecken um fortzufahren', CONFIG.width / 2, CONFIG.height / 2 + 30);

    ctx.restore();
}

function showGameOver() {
    document.body.classList.remove('is-playing');
    state.gameOverAt = performance.now();
    // Spielhalle: Punkte melden. Eingebettet fuehrt die Website die Bestenliste,
    // daher keine eigene Namenseingabe / Online-Liste.
    arcade.score(state.score);
    const entry = arcade.embedded ? null : saveHighscoreIfNeeded();

    if (entry) {
        // Score qualifies for top 10 - show name entry
        state.pendingHighscore = entry;
        startNameEntry();
        requestAnimationFrame(loop);
    } else {
        // No highscore - show standard game over
        overlay.querySelector('.eyebrow').textContent = 'Game Over';
        overlay.querySelector('h1').textContent = String(state.score).padStart(7, '0');

        let subtitle = 'Max Combo: x' + state.maxCombo + ' · Druecke Restart';
        overlay.querySelector('.subtitle').textContent = subtitle;

        startButton.textContent = 'Restart';
        overlay.classList.remove('is-hidden');

        audio.stopIngame();
        audio.stopVertical();
        audio.playMenu();
    }
}

function showVictory() {
    document.body.classList.remove('is-playing');
    state.gameOverAt = performance.now();
    arcade.score(state.score);
    const entry = arcade.embedded ? null : saveHighscoreIfNeeded();

    if (entry) {
        // Score qualifies for top 10 - show name entry
        state.pendingHighscore = entry;
        startNameEntry();
        requestAnimationFrame(loop);
    } else {
        // No highscore - show victory overlay directly
        overlay.querySelector('.eyebrow').textContent = 'Sieg!';
        overlay.querySelector('h1').textContent = String(state.score).padStart(7, '0');

        let subtitle = 'Level 99 erreicht! Max Combo: x' + state.maxCombo + ' · Druecke Restart';
        overlay.querySelector('.subtitle').textContent = subtitle;

        startButton.textContent = 'Restart';
        overlay.classList.remove('is-hidden');

        audio.stopIngame();
        audio.stopVertical();
        audio.playMenu();
    }
}


async function boot() {
    initInput(canvas);
    initPerkInput(canvas);
    audio.init();
    loadHighscore();

    overlay.classList.add('is-hidden');

    try {
        await assets.loadAll();
    } catch (error) {
        console.error(error);
    }

    startButton.addEventListener('click', resetGame);

    // Highscore button handler
    highscoreButton = document.getElementById('highscoreButton');
    if (highscoreButton) {
        highscoreButton.addEventListener('click', () => {
            showHighscores({ tab: 'all' });
        });
    }

    initHighscoreView();

    if (arcade.embedded) {
        // In der Spielhalle zeigt die Website Bestenliste und Taler
        if (highscoreButton) highscoreButton.hidden = true;
        arcade.onResult(showArcadeResult);
    } else {
        // Online-Highscore fuer das HUD vorladen: HI-SCORE zeigt den Weltrekord
        fetchOnlineScores().then(() => {
            const best = onlineBoard.all[0];
            if (best) state.highscore = Math.max(state.highscore || 0, best.score);
        });
    }

    document.addEventListener('click', () => {
        if (skipIntro()) return;

        // Menue-Musik nur starten, wenn sie nicht schon laeuft (sonst springt sie bei jedem Klick auf Anfang)
        if (!state.running && audio.menuMusic && audio.menuMusic.paused) {
            audio.playMenu();
        }
    }, { once: false });

    // Tastatur im Menue: Leertaste/Enter ueberspringt das Intro bzw. startet das Spiel
    document.addEventListener('keydown', (event) => {
        if (event.code !== 'Space' && event.code !== 'Enter') return;
        if (event.repeat || state.running || state.nameEntry || state.perkChoice || highscoreView.open) return;
        if (event.target && event.target.tagName === 'BUTTON') return; // Button-Fokus loest selbst aus
        event.preventDefault();
        if (skipIntro()) {
            audio.playMenu();
            return;
        }
        if (!overlay.classList.contains('is-hidden') && menuReady()) startButton.click();
    });

    initIntro();
    requestAnimationFrame(introLoop);
    requestAnimationFrame(menuGamepadLoop);
}

// Kurze Sperre nach Game Over, damit Dauerfeuer nicht sofort neu startet
function menuReady() {
    return performance.now() - (state.gameOverAt || 0) > 1200;
}

function skipIntro() {
    if (!introActive) return false;
    introActive = false;
    overlay.classList.remove('is-hidden');
    render();
    return true;
}

// ===================== GAMEPAD IM MENUE =====================
// Im Spiel fragt die Hauptschleife das Gamepad ab. Ausserhalb (Intro, Startmenue, Game Over, Highscores)
// macht das diese kleine Schleife: A oder Start = weiter / Spiel starten.
let menuPadPrev = true;

function menuGamepadLoop() {
    requestAnimationFrame(menuGamepadLoop);
    if (state.running || state.nameEntry) {
        menuPadPrev = true;
        return;
    }

    pollGamepad();
    const pressed = gamepad.fire || consumePause();
    if (!gamepad.connected) return;

    if (pressed && !menuPadPrev) {
        if (skipIntro()) {
            audio.playMenu();
        } else if (highscoreView.open) {
            closeHighscores();
        } else if (!overlay.classList.contains('is-hidden') && menuReady()) {
            startButton.click();
        }
    }
    menuPadPrev = pressed;
}

boot();
