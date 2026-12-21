// The same Stockfish 19 lite wasm the site uses, driven directly in Node.
const factory = (await import('./stockfish-19-lite-single.js')).default;

export async function createEngine() {
    const wasm = await factory();
    const queue = [];
    const waiters = [];
    wasm.listener = (line) => {
        const text = String(line);
        queue.push(text);
        for (const waiter of [...waiters]) {
            if (waiter.predicate(text)) {
                waiters.splice(waiters.indexOf(waiter), 1);
                waiter.resolve(text);
            }
        }
    };
    const send = (cmd) => {
        if (wasm.processCommand) wasm.processCommand(cmd);
        else wasm.postMessage(cmd);
    };
    const waitFor = (predicate, ms) => new Promise((resolve, reject) => {
        const hit = queue.find(predicate);
        if (hit) return resolve(hit);
        const waiter = { predicate, resolve };
        waiters.push(waiter);
        if (ms) setTimeout(() => {
            const at = waiters.indexOf(waiter);
            if (at >= 0) { waiters.splice(at, 1); reject(new Error('timeout')); }
        }, ms);
    });
    send('uci');
    await waitFor((l) => l.startsWith('uciok'), 20000);
    send('setoption name Threads value 1');
    send('setoption name Hash value 16');
    send('isready');
    await waitFor((l) => l === 'readyok', 20000);

    return {
        async search(fen, options = {}) {
            const depth = options.depth ?? 18;
            const multipv = options.multipv ?? 1;
            const movetime = options.movetime;
            queue.length = 0;
            send('setoption name MultiPV value ' + multipv);
            send('ucinewgame');
            send('position fen ' + fen);
            const go = movetime && depth ? `go depth ${depth} movetime ${movetime}` : movetime ? `go movetime ${movetime}` : `go depth ${depth}`;
            send(go);
            const best = await waitFor((l) => l.startsWith('bestmove'), (movetime || depth * 4000) + 30000);
            const lines = [];
            for (const line of queue) {
                if (!line.startsWith('info ') || line.indexOf(' pv ') < 0) continue;
                const parts = line.split(/\s+/);
                const out = { multipv: 1, depth: 0, pv: [], cp: undefined, mate: undefined };
                for (let i = 1; i < parts.length; i++) {
                    const token = parts[i];
                    if (token === 'depth') out.depth = Number(parts[++i]) || 0;
                    else if (token === 'multipv') out.multipv = Number(parts[++i]) || 1;
                    else if (token === 'score') {
                        const kind = parts[++i];
                        const value = Number(parts[++i]);
                        if (kind === 'cp') out.cp = value; else if (kind === 'mate') out.mate = value;
                    } else if (token === 'pv') { out.pv = parts.slice(i + 1); break; }
                }
                lines.push(out);
            }
            const last = (n) => [...lines].reverse().find((l) => l.multipv === n);
            const first = last(1);
            return {
                best: best.split(/\s+/)[1] || (first && first.pv[0]) || '',
                cp: first ? first.cp : undefined,
                mate: first ? first.mate : undefined,
                pv: first ? first.pv : [],
                depth: first ? first.depth : 0,
                lines,
            };
        },
        close() { try { send('quit'); wasm.terminate && wasm.terminate(); } catch (e) { /* done */ } },
    };
}
