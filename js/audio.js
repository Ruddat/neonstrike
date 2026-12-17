export const audio = {
    menuMusic: null,
    ingameMusic: null,
    verticalMusic: null,
    bossMusic: null,
    sfx: {},

    init() {
        this.menuMusic = new Audio('assets/audio/menu-theme.mp3');
        this.menuMusic.loop = true;
        this.menuMusic.volume = 0.45;

        this.ingameMusic = new Audio('assets/audio/ingame-theme.mp3');
        this.ingameMusic.loop = true;
        this.ingameMusic.volume = 0.45;

        this.verticalMusic = new Audio('assets/audio/vertical-theme.mp3');
        this.verticalMusic.loop = true;
        this.verticalMusic.volume = 0.55;

        this.bossMusic = new Audio('assets/audio/boss-theme.mp3');
        this.bossMusic.loop = true;
        this.bossMusic.volume = 0.42;

        // Zweites Boss-Theme: wechselt sich mit dem ersten ab
        this.bossMusicAlt = new Audio('assets/audio/boss-theme-2.mp3');
        this.bossMusicAlt.loop = true;
        this.bossMusicAlt.volume = 0.42;
        this.bossTracks = [this.bossMusic, this.bossMusicAlt];

        this.sfx = {
            shoot: this.createSfx('assets/audio/sfx/shoot1.wav', 0.25),
            explosion: this.createSfx('assets/audio/sfx/explosion1.mp3', 0.45),
            powerup: this.createSfx('assets/audio/sfx/powerup.mp3', 0.5),
            hit: this.createSfx('assets/audio/sfx/hit.mp3', 0.35),
            bomb: this.createSfx('assets/audio/sfx/bomb.mp3', 0.6),
            bossWarning: this.createSfx('assets/audio/sfx/boss-warning.mp3', 0.55),
        };

        for (const music of [this.menuMusic, this.ingameMusic, this.verticalMusic, this.bossMusic, this.bossMusicAlt]) {
            music.muted = this.muted;
        }
    },

    // ===================== SFX (Web Audio) =====================
    // Statt pro Schuss ein <audio>-Element zu klonen (teuer, laggt bei
    // Dauerfeuer), werden die SFX einmal dekodiert und ueber Web Audio
    // abgespielt. Pro Sound gibt es ein Mindest-Intervall, damit z.B.
    // 10 gleichzeitige Explosionen nicht 10x uebereinander knallen.
    ctx: null,
    sfxGain: null,
    buffers: {},
    lastPlayed: {},
    muted: localStorage.getItem('neonStrikeMuted') === '1',

    sfxThrottle: {
        shoot: 0.05,
        explosion: 0.06,
        hit: 0.08,
        graze: 0.05,
    },

    createSfx(src, volume = 0.4) {
        const entry = { src, volume, fallback: null };
        this.ensureContext();
        if (this.ctx) {
            fetch(src)
                .then((res) => res.arrayBuffer())
                .then((data) => this.ctx.decodeAudioData(data))
                .then((buffer) => { entry.buffer = buffer; })
                .catch(() => { entry.fallback = this.createFallback(src, volume); });
        } else {
            entry.fallback = this.createFallback(src, volume);
        }
        return entry;
    },

    createFallback(src, volume) {
        const sound = new Audio(src);
        sound.volume = volume;
        sound.preload = 'auto';
        return sound;
    },

    ensureContext() {
        if (this.ctx) return;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.muted ? 0 : 1;
        this.sfxGain.connect(this.ctx.destination);

        // Browser starten den AudioContext erst nach einer Benutzeraktion.
        const unlock = () => {
            if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        };
        window.addEventListener('pointerdown', unlock);
        window.addEventListener('keydown', unlock);
        window.addEventListener('touchstart', unlock);
    },

    playSfx(name, { volume = 1, rate = 1 } = {}) {
        if (this.muted) return;
        const sound = this.sfx[name];
        if (!sound) return;

        const now = performance.now() / 1000;
        const minGap = this.sfxThrottle[name] || 0;
        if (minGap && now - (this.lastPlayed[name] || 0) < minGap) return;
        this.lastPlayed[name] = now;

        if (sound.buffer && this.ctx) {
            const source = this.ctx.createBufferSource();
            source.buffer = sound.buffer;
            // Leichte Tonhoehen-Variation, damit Dauerfeuer nicht monoton klingt
            source.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
            const gain = this.ctx.createGain();
            gain.gain.value = sound.volume * volume;
            source.connect(gain);
            gain.connect(this.sfxGain);
            source.start();
            return;
        }

        if (sound.fallback) {
            const clone = sound.fallback.cloneNode();
            clone.volume = Math.min(1, sound.volume * volume);
            clone.play().catch(() => {});
        }
    },

    /** Kurzer synthetischer "Graze"-Ton (kein Asset noetig) */
    playGraze() {
        if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
        const now = performance.now() / 1000;
        if (now - (this.lastPlayed.graze || 0) < this.sfxThrottle.graze) return;
        this.lastPlayed.graze = now;

        const t = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1400 + Math.random() * 300, t);
        osc.frequency.exponentialRampToValueAtTime(2600, t + 0.06);
        gain.gain.setValueAtTime(0.06, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.09);
    },

    toggleMute() {
        this.muted = !this.muted;
        localStorage.setItem('neonStrikeMuted', this.muted ? '1' : '0');
        if (this.sfxGain) this.sfxGain.gain.value = this.muted ? 0 : 1;
        for (const music of [this.menuMusic, this.ingameMusic, this.verticalMusic, this.bossMusic, this.bossMusicAlt]) {
            if (music) music.muted = this.muted;
        }
        return this.muted;
    },


    playMenu() {
        if (!this.menuMusic) this.init();

        this.stopIngame();
        this.stopVertical();
        this.stopBoss();

        this.menuMusic.currentTime = 0;
        this.menuMusic.play().catch(() => {
            console.log('Menu-Audio wartet auf Benutzeraktion.');
        });
    },

    stopMenu() {
        if (!this.menuMusic) return;

        this.menuMusic.pause();
        this.menuMusic.currentTime = 0;
    },

    playIngame() {
        if (!this.ingameMusic) this.init();

        this.stopMenu();
        this.stopVertical();
        this.stopBoss();

        this.ingameMusic.currentTime = 0;
        this.ingameMusic.play().catch(() => {
            console.log('Ingame-Audio wartet auf Benutzeraktion.');
        });
    },

    stopIngame() {
        if (!this.ingameMusic) return;

        this.ingameMusic.pause();
        this.ingameMusic.currentTime = 0;
    },

    playVertical() {
        if (!this.verticalMusic) this.init();

        this.stopMenu();
        this.stopIngame();
        this.stopBoss();

        this.verticalMusic.currentTime = 0;
        this.verticalMusic.play().catch(() => {
            console.log('Vertical-Audio wartet auf Benutzeraktion.');
        });
    },

    stopVertical() {
        if (!this.verticalMusic) return;

        this.verticalMusic.pause();
        this.verticalMusic.currentTime = 0;
    },

    /** Richtungsabhaengige Musik: Vertikal oder Horizontal */
    switchToLevelMusic(vertical) {
        if (vertical) {
            this.stopIngame();
            this.playVertical();
        } else {
            this.stopVertical();
            this.playIngame();
        }
    },

    playBoss(variant = 0) {
        if (!this.bossMusic) this.init();

        this.stopMenu();
        this.stopIngame();
        this.stopVertical();
        this.stopBoss();

        this.currentBossMusic = this.bossTracks[variant % this.bossTracks.length] || this.bossMusic;
        this.currentBossMusic.currentTime = 0;
        this.currentBossMusic.play().catch(() => {
            console.log('Boss-Audio wartet auf Benutzeraktion.');
        });
    },

    stopBoss() {
        if (!this.bossTracks) return;

        for (const track of this.bossTracks) {
            track.pause();
            track.currentTime = 0;
        }
    },

    stopAll() {
        this.stopMenu();
        this.stopIngame();
        this.stopVertical();
        this.stopBoss();
    },
};