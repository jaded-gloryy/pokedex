import express from 'express';
import { readFile } from 'node:fs/promises';
import pokemonRouter from '../routes/pokemon.js';
import movesRouter from '../routes/moves.js';
import battleRouter from '../routes/battle.js';
import playersRouter from '../routes/players.js';
import { query } from '../db.js';
import { addPokemon, getAllPokemon } from '../store.js';
import { clearBattles } from '../battleStore.js';

// Tests always use the test database, never the one the dev server uses.
// db.js connects lazily, so setting this after the imports above still works.
process.env.DATABASE_URL =
    process.env.TEST_DATABASE_URL || 'postgres://pokedex:pokedex@localhost:5432/pokemon_db_test';

// Creates the tables once per test file. init.sql is safe to run again.
let schemaReady;
const ensureSchema = () => {
    schemaReady ??= readFile(new URL('../init.sql', import.meta.url), 'utf8').then((sql) => query(sql));
    return schemaReady;
};

// Fills in the fields a seed can leave out, e.g. { id, name }. Seeds fight at level 50, which
// the battle math in these tests is worked out for; pass `level` for another.
const seedPokemon = (pokemon) =>
    addPokemon({
        level: 50,
        imageUrl: null,
        stats: {},
        types: [],
        moves: [],
        learnedMoves: [],
        ...pokemon,
    });

// Adds a player and returns their id. Pass `id` for a fixed one (it's reused if it exists).
export const addPlayer = async (name, id = null) => {
    await ensureSchema();
    const { rows } = await query(
        `INSERT INTO players (id, name) VALUES (coalesce($1::uuid, gen_random_uuid()), $2)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [id, name]
    );
    return rows[0].id;
};

// Builds the same app as index.js, but listens on a random free port
// so tests never collide with a dev server running on 3000.
// Every server starts with empty tables (the seeded player stays).
// Pass `seed` ({ pokemon: [...] }) to start with pokemon in the pokedex.
export const startServer = async ({ seed } = {}) => {
    await ensureSchema();
    await query('TRUNCATE owned_pokemon, pokemon, battles');
    clearBattles();
    for (const pokemon of seed?.pokemon ?? []) {
        await seedPokemon(pokemon);
    }

    const server = await listen();
    return {
        ...server,
        // The pokedex as saved in the database
        readData: async () => ({ pokemon: await getAllPokemon() }),
    };
};

const listen = () =>
    new Promise((resolve) => {
        const app = express();
        app.use(express.json());
        app.use('/pokemon', pokemonRouter);
        app.use('/moves', movesRouter);
        app.use('/battle', battleRouter);
        app.use('/players', playersRouter);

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
