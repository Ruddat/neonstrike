// ===================== BRÜCKE ZUR UNTERWELT-SPIELHALLE =====================
// Läuft Neon Strike eingebettet (iframe auf finsterkaff.de/spielhalle/neon-strike), meldet es per postMessage:
//   {fk:'arcade', type:'start'}               – ein neuer Lauf beginnt
//   {fk:'arcade', type:'score', score: 12345} – Lauf vorbei (genau einmal je Lauf)
// Die Seite holt beim Server die Lauf-Kennung, trägt die Punkte ein und schickt
//   {fk:'arcade', type:'result', ok, message, reward_tenths, record, …}
// zurück. Ohne Einbettung tut die Brücke nichts (eigene Highscores bleiben aktiv).

const framed = (() => {
    try { return window.self !== window.top; } catch { return true; }
})();
const embedParam = new URLSearchParams(location.search).has('embed');

let active = false;
const resultListeners = new Set();

function send(type, extra = {}) {
    if (!framed) return;
    try {
        window.parent.postMessage({ fk: 'arcade', type, ...extra }, '*');
    } catch {
        // Elternseite nicht erreichbar – Spiel laeuft einfach weiter
    }
}

export const arcade = {
    /** true, wenn das Spiel in der Spielhalle eingebettet ist */
    embedded: framed || embedParam,
    /** Ist ein Spieler auf der Website angemeldet? (kommt mit 'hello', null = unbekannt) */
    loggedIn: null,
    /** Letzte Antwort der Seite zu einem Lauf */
    result: null,

    /** Neuer Lauf beginnt (Start Game / Restart). */
    start() {
        active = true;
        arcade.result = null;
        send('start');
    },

    /** Lauf vorbei: Punkte melden, nur einmal je Lauf. */
    score(points) {
        if (!active) return;
        active = false;
        send('score', { score: Math.max(0, Math.floor(Number(points) || 0)) });
    },

    get running() {
        return active;
    },

    /** Callback, wenn die Seite das Ergebnis eines Laufs schickt. */
    onResult(fn) {
        resultListeners.add(fn);
        return () => resultListeners.delete(fn);
    },
};

window.addEventListener('message', (event) => {
    if (!framed || event.source !== window.parent) return;
    const data = event.data;
    if (!data || data.fk !== 'arcade') return;

    if (data.type === 'hello') {
        arcade.loggedIn = Boolean(data.logged);
    } else if (data.type === 'result') {
        arcade.result = data;
        for (const fn of resultListeners) fn(data);
    }
});

if (arcade.embedded) {
    document.documentElement.classList.add('embed');
}
if (framed) send('hello');
