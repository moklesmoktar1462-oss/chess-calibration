// Merge every shard's results file into one, with the error per band.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] || 'artifacts';
const out = process.argv[3] || 'calibration-results.json';
const byUrl = new Map();
for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json') || !name.startsWith('results')) continue;
    let parsed;
    try { parsed = JSON.parse(readFileSync(join(dir, name), 'utf8')); } catch (error) { continue; }
    for (const row of parsed.results || []) {
        if (row && row.url && row.ours) byUrl.set(row.url, { codeSha: 'unknown', ...row });
    }
}
const rows = [...byUrl.values()];
const bands = {};
for (const row of rows) {
    const band = row.band || 'unknown';
    bands[band] = bands[band] || { games: 0, sides: 0, absError: 0, worst: [] };
    const entry = bands[band];
    entry.games += 1;
    for (const side of ['w', 'b']) {
        const error = Math.abs(row.ours[side] - row.truth[side]);
        entry.sides += 1;
        entry.absError += error;
        entry.worst.push({ url: row.url, side, ours: row.ours[side], truth: row.truth[side], error: Math.round(error * 10) / 10 });
    }
}
for (const key of Object.keys(bands)) {
    const entry = bands[key];
    entry.meanAbsError = entry.sides ? Math.round((entry.absError / entry.sides) * 100) / 100 : null;
    entry.worst = entry.worst.sort((a, b) => b.error - a.error).slice(0, 5);
    delete entry.absError;
}
const all = Object.values(bands).reduce((sum, entry) => sum + entry.absError || sum, 0);
const totals = rows.reduce((acc, row) => {
    acc.games += 1;
    for (const side of ['w', 'b']) { acc.sides += 1; acc.absError += Math.abs(row.ours[side] - row.truth[side]); }
    return acc;
}, { games: 0, sides: 0, absError: 0 });
writeFileSync(out, JSON.stringify({
    model: 'book-v1',
    mergedAt: new Date().toISOString(),
    games: totals.games,
    sides: totals.sides,
    meanAbsError: totals.sides ? Math.round((totals.absError / totals.sides) * 100) / 100 : null,
    bands,
    results: rows,
}, null, 1));
console.log(JSON.stringify({ games: totals.games, meanAbsError: totals.sides ? Math.round((totals.absError / totals.sides) * 100) / 100 : null, bands: Object.keys(bands) }));
