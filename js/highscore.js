import { CONFIG } from './config.js';
import { state } from './state.js';

const HIGHSCORE_KEY = CONFIG.storageKey;
const MAX_ENTRIES = 10;

export function loadHighscore() {
    try {
        const data = JSON.parse(localStorage.getItem(HIGHSCORE_KEY) || '[]');
        state.highscores = Array.isArray(data) ? data : [];
    } catch {
        state.highscores = [];
    }
    state.highscore = state.highscores.length > 0 ? state.highscores[0].score : 0;
}

const NAME_KEY = 'neonStrikeName';

export function getLastName() {
    const name = (localStorage.getItem(NAME_KEY) || '').toUpperCase();
    return /^[A-Z0-9]{3}$/.test(name) ? name : 'AAA';
}

export function rememberName(name) {
    localStorage.setItem(NAME_KEY, name);
}

// Liefert einen Eintrag fuer jeden Run mit Punkten: lokal zaehlt er nur,
// wenn er in die Top 10 kommt, online wird er immer eingereicht.
export function saveHighscoreIfNeeded() {
    if (state.score <= 0) return null;

    const perks = [];
    for (const [id, lv] of Object.entries(state.perks || {})) {
        for (let i = 0; i < lv; i++) perks.push(id);
    }

    return {
        score: state.score,
        level: state.stageIndex + 1,
        combo: state.maxCombo,
        graze: state.grazeCount || 0,
        perks,
        name: '', // Will be filled by name entry
        date: new Date().toLocaleDateString('de-DE'),
        qualifiesLocal: state.highscores.length < MAX_ENTRIES
            || state.score > state.highscores[state.highscores.length - 1].score,
    };
}

export function addHighscoreEntry(entry) {
    const { qualifiesLocal, perks, ...stored } = entry;
    state.highscores.push(stored);
    state.highscores.sort((a, b) => b.score - a.score);
    state.highscores = state.highscores.slice(0, MAX_ENTRIES);
    state.highscore = state.highscores[0].score;
    localStorage.setItem(HIGHSCORE_KEY, JSON.stringify(state.highscores));
}
