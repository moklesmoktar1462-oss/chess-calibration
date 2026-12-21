// Sharded calibration runner: node run.mjs --shard K --shards N [--set file] [--out file] [--limit n]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { reviewGame, loadBook } from './review.bundle.mjs';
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

const setBytes = readFileSync(setPath);
const set = JSON.parse(setBytes.toString('utf8'));
const bundleText = readFileSync(new URL('./review.bundle.mjs', import.meta.url), 'utf8');
const codeSha = createHash('sha256').update(bundleText).digest('hex').slice(0, 16);
const buildId = (() => {
    const patterns = [
        /BUNDLE_BUILD\s*=\s*['"]([A-Za-z0-9._-]+)['"]/,
        /BUILD_ID\s*=\s*['"]([A-Za-z0-9._-]+)['"]/,
        /buildId\s*=\s*['"]([A-Za-z0-9._-]+)['"]/,
        /siteBuild\s*=\s*['"]([A-Za-z0-9._-]+)['"]/,
        /\bbuild[:=]\s*['"]?([A-Za-z0-9._-]{4,})['"]?/i,
        /\b(mxw[A-Za-z0-9]{4,})\b/,
    ];
    for (const re of patterns) {
        const hit = bundleText.match(re);
        if (hit) return hit[1];
    }
    return 'build-unstamped';
})();
const engineSha = createHash('sha256').update(readFileSync(new URL('./engine.mjs', import.meta.url))).digest('hex').slice(0, 16);
const setSha = createHash('sha256').update(setBytes).digest('hex').slice(0, 16);
const stamp = { codeSha, buildId, engineSha, setSha, shard, shards, depth, movetime };
const mine = set.games.filter((game, index) => index % shards === shard).slice(0, limit > 0 ? limit : undefined);
try {
  const b = await loadBook();
  const buf = existsSync('book.json') ? readFileSync('book.json') : null;
  console.log('BOOKCHECK cwd=' + process.cwd() + ' index_size=' + (b && b.size != null ? b.size : 'null') + ' bookjson_bytes=' + (buf ? buf.length : 'absent') + ' sha=' + (buf ? createHash('sha256').update(buf).digest('hex') : 'none'));
} catch (e) { console.log('BOOKCHECK error ' + String(e).slice(0,200)); }
const engine = await createEngine();
const results = [];
const write = () => writeFileSync(outPath, JSON.stringify({ shard, shards, model: 'book-v1', depth, movetime, set: setPath, codeSha, buildId, engineSha, setSha, count: results.length, results }, null, 1));

for (const game of mine) {
    const started = Date.now();
    try {
        const review = await reviewGame(engine, { pgn: game.pgn, color: 'w', depth, mode: 'cloud', rating: 1200 });
        results.push({
            url: game.url, plies: game.plies, band: game.band, truth: game.truth,
            ours: { w: review.accuracy, b: review.opponentAccuracy },
            counts: review.counts, opponentCounts: review.opponentCounts,
            seconds: Math.round((Date.now() - started) / 1000),
            phases: review.phases,
            opening: review.opening,
            ratings: review.ratings,
            acpl: review.acpl,
            depthReached: review.depth,
            ...stamp,
        });
    } catch (error) {
        results.push({ url: game.url, error: String((error && error.message) || error), ...stamp });
    }
    const last = results[results.length - 1];
    console.log(`${results.length}/${mine.length} ${game.url} ${last.ours ? last.ours.w + '/' + last.ours.b : 'ERR ' + last.error}`);
    write();
}
engine.close && engine.close();
write();
console.log('done ' + results.length);
