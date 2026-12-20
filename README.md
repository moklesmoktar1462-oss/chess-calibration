# Calibration bundle

Reviews chess.com games with the same Stockfish 19 lite wasm and the same labelling code the site uses,
and compares our accuracy with chess.com's own accuracy for the same game.

No browser and no network: the engine wasm, the ECO book and the 550-game calibration set are all here.

## Run locally

    node run.mjs --shard 0 --shards 1 --limit 3 --out results-0.json

## Run in GitHub Actions

Workflow: `.github/workflows/calibrate.yml`, triggered by hand (Actions -> calibrate -> Run workflow).
It fans out one job per shard on separate runners, uploads each shard's JSON, then a merge job writes
`calibration-results.json` with the error per band.

Recommended: 20 shards (20 parallel runners on the free plan), 0 limit. That is about 28 games per
runner. Each game costs roughly its ply count times the per-position budget, so a 240-ply game is
about four minutes at depth 18 with a 900 ms cap.

## Files

- `run.mjs` shard runner (`--shard`, `--shards`, `--set`, `--out`, `--limit`, `--depth`, `--movetime`)
- `merge.mjs` combines every `results-*.json` into one file with per-band errors
- `engine.mjs` Stockfish 19 lite in Node, same search interface as the site
- `review.bundle.mjs` the site's review and labelling code, bundled for Node
- `calibration-set.json` 550 games with chess.com accuracy as truth (400 over 2000, 100 under 1000, 50 between)
- `openings.json` the ECO catalogue the review uses as its book
- `stockfish-19-lite-single.js` / `.wasm` the engine

## Notes

- Results are tagged `book-v1`: book plies are labelled from the ECO catalogue and never searched.
- A shard rewrites its own JSON after every game, so a rerun of the same shard is safe and a crashed
  shard loses at most one game.
