<?php
/**
 * Neon Strike – Online-Highscore-API
 *
 * GET  api/scores.php            -> { all: [...Top 50], today: [...Top 20 heute] }
 * POST api/scores.php  (JSON)    -> { ok, rank, rankToday, all, today }
 *      Body: { name, score, level, combo, graze, perks }
 *
 * Speicherung: data/scores.json (mit File-Lock, keine Datenbank noetig).
 * Hinweis: Ein Browserspiel kann Scores nie absolut faelschungssicher
 * machen – hier gibt es Plausibilitaets-Checks und ein Rate-Limit.
 */

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const DATA_DIR = __DIR__ . '/../data';
const SCORES_FILE = DATA_DIR . '/scores.json';
const RATE_FILE = DATA_DIR . '/ratelimit.json';
const MAX_STORED = 1000;
const TOP_ALL = 50;
const TOP_TODAY = 20;
const RATE_LIMIT_SECONDS = 15;
const MAX_POINTS_PER_LEVEL = 400000; // grobe Obergrenze gegen offensichtliche Fakes

function respond(int $status, array $payload): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function ensureDataDir(): void
{
    if (!is_dir(DATA_DIR) && !mkdir(DATA_DIR, 0775, true) && !is_dir(DATA_DIR)) {
        respond(500, ['ok' => false, 'error' => 'Speicher nicht verfuegbar']);
    }
}

/** Liest + schreibt eine JSON-Datei atomar unter exklusivem Lock. */
function withLockedJson(string $file, callable $fn)
{
    ensureDataDir();
    $handle = fopen($file, 'c+');
    if ($handle === false) {
        respond(500, ['ok' => false, 'error' => 'Speicher nicht verfuegbar']);
    }

    try {
        flock($handle, LOCK_EX);
        $raw = stream_get_contents($handle);
        $data = json_decode($raw ?: '[]', true);
        if (!is_array($data)) {
            $data = [];
        }

        [$newData, $result] = $fn($data);

        if ($newData !== null) {
            ftruncate($handle, 0);
            rewind($handle);
            fwrite($handle, json_encode($newData, JSON_UNESCAPED_UNICODE));
            fflush($handle);
        }

        return $result;
    } finally {
        flock($handle, LOCK_UN);
        fclose($handle);
    }
}

function readScores(): array
{
    if (!is_file(SCORES_FILE)) {
        return [];
    }
    $data = json_decode((string) file_get_contents(SCORES_FILE), true);
    return is_array($data) ? $data : [];
}

function today(): string
{
    return gmdate('Y-m-d');
}

function sortScores(array $scores): array
{
    usort($scores, static function ($a, $b) {
        return [$b['score'], $a['ts']] <=> [$a['score'], $b['ts']];
    });
    return $scores;
}

function publicEntry(array $e): array
{
    return [
        'name' => $e['name'],
        'score' => $e['score'],
        'level' => $e['level'],
        'combo' => $e['combo'],
        'graze' => $e['graze'],
        'perks' => $e['perks'],
        'date' => gmdate('d.m.Y', $e['ts']),
    ];
}

function buildBoards(array $scores): array
{
    $sorted = sortScores($scores);
    $today = array_values(array_filter($sorted, static fn ($e) => $e['day'] === today()));

    return [
        'all' => array_map('publicEntry', array_slice($sorted, 0, TOP_ALL)),
        'today' => array_map('publicEntry', array_slice($today, 0, TOP_TODAY)),
    ];
}

function intField(array $body, string $key, int $min, int $max): int
{
    $value = $body[$key] ?? null;
    if (!is_int($value) && !(is_float($value) && floor($value) === $value)) {
        respond(400, ['ok' => false, 'error' => "Ungueltiges Feld: $key"]);
    }
    $value = (int) $value;
    if ($value < $min || $value > $max) {
        respond(400, ['ok' => false, 'error' => "Wert ausserhalb des Bereichs: $key"]);
    }
    return $value;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    respond(200, ['ok' => true] + buildBoards(readScores()));
}

if ($method !== 'POST') {
    header('Allow: GET, POST');
    respond(405, ['ok' => false, 'error' => 'Methode nicht erlaubt']);
}

$raw = file_get_contents('php://input', false, null, 0, 4096);
$body = json_decode((string) $raw, true);
if (!is_array($body)) {
    respond(400, ['ok' => false, 'error' => 'Ungueltiges JSON']);
}

// --- Validierung ---
$name = strtoupper(trim((string) ($body['name'] ?? '')));
if (!preg_match('/^[A-Z0-9]{3}$/', $name)) {
    respond(400, ['ok' => false, 'error' => 'Name muss aus 3 Zeichen A-Z/0-9 bestehen']);
}

$level = intField($body, 'level', 1, 99);
$score = intField($body, 'score', 1, $level * MAX_POINTS_PER_LEVEL);
$combo = intField($body, 'combo', 0, 100000);
$graze = intField($body, 'graze', 0, 1000000);

$perks = [];
if (isset($body['perks']) && is_array($body['perks'])) {
    foreach ($body['perks'] as $perk) {
        if (is_string($perk) && preg_match('/^[a-zA-Z]{1,20}$/', $perk) && count($perks) < 40) {
            $perks[] = $perk;
        }
    }
}

// --- Rate-Limit pro IP (IP wird nur gehasht gespeichert) ---
$ipHash = hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? 'unknown') . '|neon-strike');
$now = time();

$limited = withLockedJson(RATE_FILE, static function (array $rates) use ($ipHash, $now) {
    foreach ($rates as $key => $ts) {
        if ($now - (int) $ts > RATE_LIMIT_SECONDS * 4) {
            unset($rates[$key]);
        }
    }
    if (isset($rates[$ipHash]) && $now - (int) $rates[$ipHash] < RATE_LIMIT_SECONDS) {
        return [null, true];
    }
    $rates[$ipHash] = $now;
    return [$rates, false];
});

if ($limited) {
    respond(429, ['ok' => false, 'error' => 'Zu viele Eintraege – bitte kurz warten']);
}

// --- Speichern ---
$entry = [
    'name' => $name,
    'score' => $score,
    'level' => $level,
    'combo' => $combo,
    'graze' => $graze,
    'perks' => $perks,
    'ts' => $now,
    'day' => today(),
    'id' => bin2hex(random_bytes(8)),
];

$result = withLockedJson(SCORES_FILE, static function (array $scores) use ($entry) {
    $scores[] = $entry;
    $scores = sortScores($scores);

    // Platzierung bestimmen
    $rank = 0;
    $rankToday = 0;
    $todayCount = 0;
    foreach ($scores as $i => $e) {
        if ($e['day'] === $entry['day']) {
            $todayCount++;
        }
        if ($e['id'] === $entry['id']) {
            $rank = $i + 1;
            $rankToday = $todayCount;
            break;
        }
    }

    // Alte Eintraege begrenzen, aber heutige behalten
    if (count($scores) > MAX_STORED) {
        $keep = array_slice($scores, 0, MAX_STORED);
        foreach (array_slice($scores, MAX_STORED) as $e) {
            if ($e['day'] === today()) {
                $keep[] = $e;
            }
        }
        $scores = $keep;
    }

    return [$scores, ['rank' => $rank, 'rankToday' => $rankToday, 'boards' => buildBoards($scores)]];
});

respond(200, [
    'ok' => true,
    'rank' => $result['rank'],
    'rankToday' => $result['rankToday'],
] + $result['boards']);
