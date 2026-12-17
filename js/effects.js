import { state } from './state.js';
import { assets } from './assets.js';
import { audio } from './audio.js';
import { isVertical } from './direction.js';

// Particle Types: explosion, debris, thrust, hitSpark, comboText

export function spawnExplosion(x, y, size = 1) {
    audio.playSfx('explosion');

    // Haupt-Explosion
    state.particles.push({
        type: 'explosion',
        x,
        y,
        size,
        t: 0,
        duration: 0.42,
    });

    // Debris-Partikel (weniger auf Mobile)
    const debrisCount = Math.floor(3 + size * 3);
    for (let i = 0; i < debrisCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 80 + Math.random() * 200 * size;
        state.particles.push({
            type: 'debris',
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 2 + Math.random() * 4 * size,
            t: 0,
            duration: 0.3 + Math.random() * 0.5,
            color: Math.random() > 0.5 ? '#f97316' : '#facc15',
        });
    }

    state.screenFlash = Math.max(state.screenFlash, 0.18);
    state.screenShake = Math.max(state.screenShake, 8 * size);
}

export function spawnDebris(x, y, size = 1) {
    const count = Math.floor(2 + size * 2);
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 40 + Math.random() * 120 * size;
        state.particles.push({
            type: 'debris',
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 1 + Math.random() * 3,
            t: 0,
            duration: 0.2 + Math.random() * 0.3,
            color: Math.random() > 0.5 ? '#94a3b8' : '#f97316',
        });
    }
}

export function spawnThrustParticle(x, y) {
    const vert = isVertical();
    state.particles.push({
        type: 'thrust',
        x: x + (vert ? (Math.random() - 0.5) * 6 : 0),
        y: y + (vert ? 0 : (Math.random() - 0.5) * 6),
        vx: vert ? (Math.random() - 0.5) * 20 : -100 - Math.random() * 60,
        vy: vert ? 100 + Math.random() * 60 : (Math.random() - 0.5) * 20,
        size: 2 + Math.random() * 3,
        t: 0,
        duration: 0.1 + Math.random() * 0.06,
    });
}

export function spawnHitSpark(x, y) {
    const count = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 60 + Math.random() * 140;
        state.particles.push({
            type: 'hitSpark',
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 1 + Math.random() * 2,
            t: 0,
            duration: 0.08 + Math.random() * 0.12,
        });
    }
}

export function spawnComboText(x, y, combo, multiplier) {
    state.particles.push({
        type: 'comboText',
        x,
        y,
        t: 0,
        duration: 1.0,
        combo,
        multiplier,
    });
}

// Schwebende Punkte-Anzeige ("+250") beim Abschuss
export function spawnScorePopup(x, y, points, color = '#f8fafc') {
    // Nicht zu viele gleichzeitig (Bomben/Formationen)
    let popups = 0;
    for (const fx of state.particles) if (fx.type === 'scorePopup') popups++;
    if (popups > 24) return;

    state.particles.push({
        type: 'scorePopup',
        x: x + (Math.random() - 0.5) * 16,
        y,
        t: 0,
        duration: 0.75,
        text: '+' + points,
        color,
    });
}

// Expandierender Ring (Bombe, Spieler-Treffer, Boss-Kill)
export function spawnShockwave(x, y, maxRadius = 400, color = '255, 255, 255', duration = 0.55) {
    state.particles.push({
        type: 'shockwave',
        x,
        y,
        t: 0,
        duration,
        maxRadius,
        color,
    });
}

// Kleine cyanfarbene Funken beim Grazen
export function spawnGrazeSpark(x, y) {
    for (let i = 0; i < 2; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 50 + Math.random() * 90;
        state.particles.push({
            type: 'grazeSpark',
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 1.5 + Math.random() * 1.5,
            t: 0,
            duration: 0.18 + Math.random() * 0.1,
        });
    }
}

// Kurzes Einfrieren des Spiels fuer "Wucht" (Hit-Stop)
export function hitStop(seconds) {
    state.hitStop = Math.max(state.hitStop || 0, seconds);
}

// Vorgerenderte weiche Glow-Sprites (viel billiger als shadowBlur)
const glowCache = new Map();
export function getGlowSprite(color, size = 64) {
    const key = color + '|' + size;
    let sprite = glowCache.get(key);
    if (sprite) return sprite;

    sprite = document.createElement('canvas');
    sprite.width = size;
    sprite.height = size;
    const g = sprite.getContext('2d');
    const half = size / 2;
    const gradient = g.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, `rgba(${color}, 0.85)`);
    gradient.addColorStop(0.35, `rgba(${color}, 0.35)`);
    gradient.addColorStop(1, `rgba(${color}, 0)`);
    g.fillStyle = gradient;
    g.fillRect(0, 0, size, size);
    glowCache.set(key, sprite);
    return sprite;
}

export function updateEffects(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
        const fx = state.particles[i];

        fx.t += dt;

        if (fx.t >= fx.duration) {
            state.particles.splice(i, 1);
            continue;
        }

        if (fx.type === 'debris' || fx.type === 'hitSpark' || fx.type === 'grazeSpark') {
            fx.x += (fx.vx || 0) * dt;
            fx.y += (fx.vy || 0) * dt;
            if (fx.vx) fx.vx *= 0.96;
            if (fx.vy) fx.vy *= 0.96;
        }

        if (fx.type === 'thrust') {
            fx.x += (fx.vx || 0) * dt;
            fx.y += (fx.vy || 0) * dt;
        }

        if (fx.type === 'comboText') {
            fx.y -= 40 * dt;
        }

        if (fx.type === 'scorePopup') {
            fx.y -= 55 * dt * (1 - fx.t / fx.duration);
        }
    }
}

export function drawEffects(ctx) {
    const frames = [
        assets.get('explosion01'),
        assets.get('explosion02'),
        assets.get('explosion03'),
        assets.get('explosion04'),
        assets.get('explosion05'),
        assets.get('explosion06'),
    ].filter(Boolean);

    for (const fx of state.particles) {
        const progress = fx.t / fx.duration;

        switch (fx.type) {
            case 'explosion':
                drawExplosion(ctx, fx, frames, progress);
                break;
            case 'debris':
                drawDebris(ctx, fx, progress);
                break;
            case 'thrust':
                drawThrust(ctx, fx, progress);
                break;
            case 'hitSpark':
                drawHitSpark(ctx, fx, progress);
                break;
            case 'comboText':
                drawComboText(ctx, fx, progress);
                break;
            case 'scorePopup':
                drawScorePopup(ctx, fx, progress);
                break;
            case 'shockwave':
                drawShockwave(ctx, fx, progress);
                break;
            case 'grazeSpark':
                drawGrazeSpark(ctx, fx, progress);
                break;
        }
    }
}

function drawExplosion(ctx, fx, frames, progress) {
    const frameIndex = Math.min(
        frames.length - 1,
        Math.floor(progress * frames.length)
    );

    const sprite = frames[frameIndex];

    ctx.save();
    ctx.translate(fx.x, fx.y);

    if (sprite) {
        const size = 128 * fx.size;
        ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
    } else {
        // Fallback: Ohne shadowBlur, mit einfachen Kreisen
        ctx.globalAlpha = 1 - progress;

        // Aeussere Explosion (Glow via semi-transparente Kreise)
        const outerR = 48 * fx.size * (1 + progress * 0.8);
        ctx.fillStyle = 'rgba(249, 115, 22, 0.4)';
        ctx.beginPath();
        ctx.arc(0, 0, outerR * 1.3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(0, 0, outerR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(0, 0, outerR * 0.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, outerR * 0.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 1;
    }

    ctx.restore();
}

function drawDebris(ctx, fx, progress) {
    ctx.globalAlpha = 1 - progress;
    ctx.fillStyle = fx.color || '#f97316';
    ctx.fillRect(
        fx.x - fx.size / 2,
        fx.y - fx.size / 2,
        fx.size,
        fx.size
    );
    ctx.globalAlpha = 1;
}

function drawThrust(ctx, fx, progress) {
    // Einfache Rechteck statt Radial-Gradient — viel schneller
    ctx.globalAlpha = (1 - progress) * 0.7;
    const r = fx.size * (1 - progress * 0.5);
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(fx.x - r, fx.y - r * 0.6, r * 2, r * 1.2);
    ctx.globalAlpha = 1;
}

function drawHitSpark(ctx, fx, progress) {
    // Ohne shadowBlur, einfacher weisser Kreis
    ctx.globalAlpha = 1 - progress;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(fx.x, fx.y, fx.size * (1 - progress), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
}

function drawComboText(ctx, fx, progress) {
    ctx.save();

    ctx.globalAlpha = progress < 0.7 ? 1 : (1 - progress) / 0.3;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const scale = 1 + progress * 0.3;

    // Ohne shadowBlur — nur doppelter Text fuer "Glow"-Effekt
    ctx.fillStyle = 'rgba(250, 204, 21, 0.3)';
    ctx.font = `900 ${Math.floor(26 * scale)}px Arial`;
    ctx.fillText('x' + fx.multiplier, fx.x, fx.y);

    ctx.fillStyle = '#facc15';
    ctx.font = `900 ${Math.floor(22 * scale)}px Arial`;
    ctx.fillText('x' + fx.multiplier, fx.x, fx.y);

    ctx.fillStyle = '#fef3c7';
    ctx.font = `800 ${Math.floor(14 * scale)}px Arial`;
    ctx.fillText(fx.combo + ' COMBO', fx.x, fx.y + 20);

    ctx.restore();
}

function drawScorePopup(ctx, fx, progress) {
    ctx.save();
    ctx.globalAlpha = progress < 0.6 ? 1 : 1 - (progress - 0.6) / 0.4;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const pop = progress < 0.12 ? 1 + (0.12 - progress) * 4 : 1;
    ctx.font = `900 ${Math.round(16 * pop)}px Arial`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.strokeText(fx.text, fx.x, fx.y);
    ctx.fillStyle = fx.color;
    ctx.fillText(fx.text, fx.x, fx.y);
    ctx.restore();
}

function drawShockwave(ctx, fx, progress) {
    const ease = 1 - Math.pow(1 - progress, 3);
    const radius = 20 + ease * fx.maxRadius;
    ctx.save();
    ctx.globalAlpha = (1 - progress) * 0.85;
    ctx.strokeStyle = `rgb(${fx.color})`;
    ctx.lineWidth = 2 + (1 - progress) * 14;
    ctx.beginPath();
    ctx.arc(fx.x, fx.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = (1 - progress) * 0.12;
    ctx.fillStyle = `rgb(${fx.color})`;
    ctx.fill();
    ctx.restore();
}

function drawGrazeSpark(ctx, fx, progress) {
    ctx.globalAlpha = 1 - progress;
    ctx.fillStyle = '#67e8f9';
    ctx.fillRect(fx.x - fx.size / 2, fx.y - fx.size / 2, fx.size, fx.size);
    ctx.globalAlpha = 1;
}
