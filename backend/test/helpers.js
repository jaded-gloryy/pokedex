import express from 'express';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pokemonRouter from '../routes/pokemon.js';
import movesRouter from '../routes/moves.js';
import battleRouter from '../routes/battle.js';

// Builds the same app as index.js, but listens on a random free port
// so tests never collide with a dev server running on 3000.
// The pokedex is saved to a fresh temp file, never the real data.json.
// Pass `seed` to start with existing file contents (a string or an object).
export const startServer = async ({ seed } = {}) => {
    const dataDir = await mkdtemp(join(tmpdir(), 'pokedex-test-'));
    const dataFile = join(dataDir, 'data.json');
    if (seed !== undefined) {
        await writeFile(dataFile, typeof seed === 'string' ? seed : JSON.stringify(seed));
    }
    process.env.POKEDEX_DATA_FILE = dataFile;

    const server = await listen();
    return {
        ...server,
        dataFile,
        readData: async () => JSON.parse(await readFile(dataFile, 'utf8')),
        close: async () => {
            await server.close();
            delete process.env.POKEDEX_DATA_FILE;
            await rm(dataDir, { recursive: true, force: true });
        },
    };
};

const listen = () =>
    new Promise((resolve) => {
        const app = express();
        app.use(express.json());
        app.use('/pokemon', pokemonRouter);
        app.use('/moves', movesRouter);
        app.use('/battle', battleRouter);

        const server = app.listen(0, () => {
            const { port } = server.address();
            resolve({
                baseUrl: `http://127.0.0.1:${port}`,
                close: () =>
                    new Promise((done) => {
                        // Drop hung requests (e.g. handlers that never respond)
                        server.closeAllConnections();
                        server.close(done);
                    }),
            });
        });
    });

// Calls an endpoint and returns { status, body }. Times out instead of
// hanging forever when a handler never sends a response.
export const call = async (baseUrl, method, path, body, timeoutMs = 2000) => {
    const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    let parsed;
    try {
        parsed = text ? JSON.parse(text) : undefined;
    } catch {
        parsed = text;
    }
    return { status: res.status, body: parsed };
};

// Replaces global fetch so calls to pokeapi.co are served from `routes`
// ({ '/api/v2/pokemon/1': jsonBody | null }). null means a 404.
// Calls to the local test server pass through to the real fetch.
export const mockPokeApi = (routes) => {
    const realFetch = globalThis.fetch;
    const requested = [];

    globalThis.fetch = async (input, init) => {
        const url = new URL(typeof input === 'string' ? input : input.url);
        if (url.hostname !== 'pokeapi.co') {
            return realFetch(input, init);
        }
        // Collapse duplicate slashes so ".../move//tackle" still matches.
        const path = url.pathname.replace(/\/+/g, '/').replace(/\/$/, '');
        requested.push(path);

        if (!(path in routes)) {
            throw new Error(`Unmocked PokeAPI request: ${path}`);
        }
        const data = routes[path];
        if (data === null) {
            return new Response('Not Found', { status: 404 });
        }
        return new Response(JSON.stringify(data), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
        });
    };

    return {
        requested,
        restore: () => {
            globalThis.fetch = realFetch;
        },
    };
};
