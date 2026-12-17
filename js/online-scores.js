// ===================== ONLINE-HIGHSCORES =====================
// Spricht mit api/scores.php. Faellt still auf "offline" zurueck, wenn das
// Spiel ohne PHP (z.B. per Doppelklick auf index.html) laeuft.

const API_URL = 'api/scores.php';
const TIMEOUT_MS = 6000;

export const onlineBoard = {
    all: [],
    today: [],
    status: 'idle', // idle | loading | ok | offline
    lastRank: null,
    lastRankToday: null,
    lastError: null,
};

async function request(options = {}) {
    if (location.protocol === 'file:') {
        throw new Error('offline');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        const res = await fetch(API_URL, { ...options, signal: controller.signal, cache: 'no-store' });
        const data = await res.json().catch(() => ({ ok: false, error: 'Ungueltige Antwort' }));
        if (!res.ok || !data.ok) {
            throw new Error(data.error || 'HTTP ' + res.status);
        }
        return data;
    } finally {
        clearTimeout(timer);
    }
}

function applyBoards(data) {
    onlineBoard.all = Array.isArray(data.all) ? data.all : [];
    onlineBoard.today = Array.isArray(data.today) ? data.today : [];
    onlineBoard.status = 'ok';
}

export async function fetchOnlineScores() {
    onlineBoard.status = 'loading';
    try {
        applyBoards(await request());
    } catch (error) {
        onlineBoard.status = 'offline';
        onlineBoard.lastError = error.message;
    }
    return onlineBoard;
}

export async function submitOnlineScore(entry) {
    onlineBoard.status = 'loading';
    onlineBoard.lastRank = null;
    onlineBoard.lastRankToday = null;
    try {
        const data = await request({
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: entry.name,
                score: Math.floor(entry.score),
                level: entry.level,
                combo: entry.combo || 0,
                graze: entry.graze || 0,
                perks: entry.perks || [],
            }),
        });
        applyBoards(data);
        onlineBoard.lastRank = data.rank;
        onlineBoard.lastRankToday = data.rankToday;
        onlineBoard.lastError = null;
    } catch (error) {
        // Bei Fehler trotzdem die aktuelle Liste versuchen
        onlineBoard.lastError = error.message;
        await fetchOnlineScores();
        if (onlineBoard.status === 'ok') onlineBoard.lastError = error.message;
    }
    return onlineBoard;
}
