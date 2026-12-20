// Sharded calibration runner: node run.mjs --shard K --shards N [--set file] [--out file] [--limit n]
import { readFileSync, writeFileSync } from 'node:fs';
import { reviewGame } from './review.bundle.mjs';
import { createEngine } from './engine.mjs';

const argv = process.argv.slice(2);
const arg = (name, fallback) => { const at = argv.indexOf('--' + name); return at >= 0 ? argv[at + 1] : fallback; };
const setPath = arg('set', './calibration-set.json');
const shard = Number(arg('shard', '0'));
const shards = Number(arg('shards', '1'));
const outPath = arg('out', `results-${shard}.json`);
const limit = Number(arg('limit', '0'));
const depth = Number(arg('depth', '18'));
const movetime = Number(arg('movetime', '900'));

const set = JSON.parse(readFileSync(setPath, 'utf8'));
const mine = set.games.filter((game, index) => index % shards === shard).slice(0, limit > 0 ? limit : undefined);
const engine = await createEngine();
const results = [];
const write = () => writeFileSync(outPath, JSON.stringify({ shard, shards, model: 'book-v1', depth, movetime, set: setPath, count: results.length, results }, null, 1));

for (const game of mine) {
    const started = Date.now();
    try {
        const review = await reviewGame(engine, { pgn: game.pgn, color: 'w', depth, mode: 'cloud', rating: 1200 });
        results.push({
            url: game.url, plies: game.plies, band: game.band, truth: game.truth,
            ours: { w: review.accuracy, b: review.opponentAccuracy },
            counts: review.counts, opponentCounts: review.opponentCounts,
            seconds: Math.round((Date.now() - started) / 1000),
        });
    } catch (error) {
        results.push({ url: game.url, error: String((error && error.message) || error) });
    }
    const last = results[results.length - 1];
    console.log(`${results.length}/${mine.length} ${game.url} ${last.ours ? last.ours.w + '/' + last.ours.b : 'ERR ' + last.error}`);
    write();
}
engine.close && engine.close();
write();
console.log('done ' + results.length);
