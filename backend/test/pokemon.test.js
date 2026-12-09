import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, call, mockPokeApi } from './helpers.js';
import { bulbasaurApi, charmanderApi } from './fixtures.js';

// The pokedex is an in-memory array shared across requests, so these tests
// run in order and build on each other's state. Each test file runs in its
// own process, so moves tests never see this state.

describe('/pokemon routes', () => {
    let server;
    let api;

    before(async () => {
        api = mockPokeApi({
            '/api/v2/pokemon/1': bulbasaurApi,
            '/api/v2/pokemon/4': charmanderApi,
            '/api/v2/pokemon/150': null, // simulate PokeAPI 404
        });
        server = await startServer();
    });

    after(async () => {
        await server.close();
        api.restore();
    });

    describe('GET /pokemon', () => {
        it('returns an empty pokedex at start', async () => {
            const res = await call(server.baseUrl, 'GET', '/pokemon');
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, []);
        });
    });

    describe('POST /pokemon', () => {
        it('adds a pokemon fetched from PokeAPI and returns 201', async () => {
            const res = await call(server.baseUrl, 'POST', '/pokemon', { id: 1 });
            assert.equal(res.status, 201);
            assert.deepEqual(res.body, {
                id: 1,
                name: 'bulbasaur',
                imageUrl: 'https://img.example/1.png',
                stats: {
                    hp: 45,
                    attack: 49,
                    defense: 49,
                    specialAttack: 65,
                    specialDefense: 65,
                    speed: 45,
                },
                // Only names are stored, so urls use the name rather than the PokeAPI id
                types: [
                    { name: 'grass', url: 'https://pokeapi.co/api/v2/type/grass/' },
                    { name: 'poison', url: 'https://pokeapi.co/api/v2/type/poison/' },
                ],
                moves: [{ name: 'tackle', url: 'https://pokeapi.co/api/v2/move/tackle/' }],
                learnedMoves: [{ name: 'tackle', url: 'https://pokeapi.co/api/v2/move/tackle/' }],
                // The fixture has no level-up data, base experience or species
                levelUpMoves: [],
                baseExperience: null,
                growthRate: null,
                // No level given, so it starts at the starter level
                level: 5,
                xp: 125,
                levelXp: 125,
                nextLevelXp: 216,
                learnableMoves: [],
            });
        });

        it('accepts an id sent as a numeric string', async () => {
            const res = await call(server.baseUrl, 'POST', '/pokemon', { id: '4' });
            assert.equal(res.status, 201);
            assert.equal(res.body.name, 'charmander');
        });

        it('rejects a pokemon that is already in the pokedex', async () => {
            const res = await call(server.baseUrl, 'POST', '/pokemon', { id: 1 });
            assert.equal(res.status, 400);
            assert.match(res.body.error, /already exists/);
        });

        for (const id of ['abc', 1.5, -1, 151]) {
            it(`rejects invalid id ${JSON.stringify(id)} with 400`, async () => {
                const res = await call(server.baseUrl, 'POST', '/pokemon', { id });
                assert.equal(res.status, 400);
                assert.match(res.body.error, /Invalid Pokemon ID/);
            });
        }

        it('rejects a body with no id with 400', async () => {
            const res = await call(server.baseUrl, 'POST', '/pokemon', {});
            assert.equal(res.status, 400);
        });

        it('rejects a request with no body with 400', async () => {
            const res = await call(server.baseUrl, 'POST', '/pokemon');
            assert.equal(res.status, 400);
        });

        it('returns 404 when PokeAPI does not know the pokemon', async () => {
            const res = await call(server.baseUrl, 'POST', '/pokemon', { id: 150 });
            assert.equal(res.status, 404);
            assert.match(res.body.error, /not found/);
        });
    });

    describe('GET /pokemon (after adding)', () => {
        it('lists every pokemon in the pokedex', async () => {
            const res = await call(server.baseUrl, 'GET', '/pokemon');
            assert.equal(res.status, 200);
            assert.deepEqual(res.body.map((p) => p.name), ['bulbasaur', 'charmander']);
        });
    });

    describe('GET /pokemon?name=', () => {
        it('finds a pokemon by name', async () => {
            const res = await call(server.baseUrl, 'GET', '/pokemon?name=bulbasaur');
            assert.equal(res.status, 200);
            assert.equal(res.body.id, 1);
        });

        it('matches names case-insensitively', async () => {
            const res = await call(server.baseUrl, 'GET', '/pokemon?name=CharMander');
            assert.equal(res.status, 200);
            assert.equal(res.body.id, 4);
        });

        it('returns 404 for a pokemon not in the pokedex', async () => {
            const res = await call(server.baseUrl, 'GET', '/pokemon?name=pikachu');
            assert.equal(res.status, 404);
        });

        it('returns 404 for a name with invalid characters', async () => {
            const res = await call(server.baseUrl, 'GET', '/pokemon?name=bulba5aur');
            assert.equal(res.status, 404);
        });
    });

    describe('GET /pokemon/:id', () => {
        it('returns the pokemon with that id', async () => {
            const res = await call(server.baseUrl, 'GET', '/pokemon/1');
            assert.equal(res.status, 200);
            assert.equal(res.body.name, 'bulbasaur');
        });

        it('rejects a non-numeric id with 400', async () => {
            const res = await call(server.baseUrl, 'GET', '/pokemon/abc');
            assert.equal(res.status, 400);
        });

        it('rejects an out-of-range id with 400', async () => {
            const res = await call(server.baseUrl, 'GET', '/pokemon/151');
            assert.equal(res.status, 400);
        });

        it('returns 404 for a valid id that is not in the pokedex', async () => {
            const res = await call(server.baseUrl, 'GET', '/pokemon/2');
            assert.equal(res.status, 404);
        });
    });

    describe('DELETE /pokemon/:id', () => {
        it('removes a pokemon from the pokedex', async () => {
            const res = await call(server.baseUrl, 'DELETE', '/pokemon/1');
            assert.equal(res.status, 200);
            assert.match(res.body.message, /deleted/);

            const list = await call(server.baseUrl, 'GET', '/pokemon');
            assert.deepEqual(list.body.map((p) => p.id), [4]);
        });

        it('returns 404 when the pokemon is not in the pokedex', async () => {
            const res = await call(server.baseUrl, 'DELETE', '/pokemon/1');
            assert.equal(res.status, 404);
        });

        it('rejects an invalid id with 400', async () => {
            const res = await call(server.baseUrl, 'DELETE', '/pokemon/abc');
            assert.equal(res.status, 400);
        });
    });
});
