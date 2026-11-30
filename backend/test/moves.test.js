import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, call, mockPokeApi } from './helpers.js';
import {
    tackleApi,
    pokemonApi,
    emberApi,
    fireBlastApi,
    swiftApi,
    fireTypeApi,
    normalTypeApi,
} from './fixtures.js';

// Pokedex used by the attack tests. Every defender has 40 defense except
// the tank, and the attacker has 120 attack, so the damage math is easy to read.
const ATTACKER = 4;
const GRASS = 1;
const WATER = 7;
const NORMAL = 19;
const GHOST = 92;
const WATER_TANK = 9;
const NOT_IN_POKEDEX = 25;

describe('/moves routes', () => {
    let server;
    let api;

    before(async () => {
        api = mockPokeApi({
            '/api/v2/move/tackle': tackleApi,
            '/api/v2/move/33': tackleApi,
            '/api/v2/move/not-a-move': null, // simulate PokeAPI 404
            '/api/v2/move/9999': null,
            '/api/v2/move/ember': emberApi,
            '/api/v2/move/fire-blast': fireBlastApi,
            '/api/v2/move/swift': swiftApi,
            '/api/v2/type/10': fireTypeApi,
            '/api/v2/type/1': normalTypeApi,
            [`/api/v2/pokemon/${ATTACKER}`]: pokemonApi(ATTACKER, 'charmander', 'fire', {
                attack: 120,
                moves: ['ember', 'fire-blast', 'swift'],
            }),
            [`/api/v2/pokemon/${GRASS}`]: pokemonApi(GRASS, 'bulbasaur', 'grass'),
            [`/api/v2/pokemon/${WATER}`]: pokemonApi(WATER, 'squirtle', 'water'),
            [`/api/v2/pokemon/${NORMAL}`]: pokemonApi(NORMAL, 'rattata', 'normal'),
            [`/api/v2/pokemon/${GHOST}`]: pokemonApi(GHOST, 'gastly', 'ghost'),
            [`/api/v2/pokemon/${WATER_TANK}`]: pokemonApi(WATER_TANK, 'blastoise', 'water', { defense: 100 }),
        });
        server = await startServer();

        // Battles only work with pokemon in the pokedex, so catch them first.
        for (const id of [ATTACKER, GRASS, WATER, NORMAL, GHOST, WATER_TANK]) {
            const res = await call(server.baseUrl, 'POST', '/pokemon', { id });
            assert.equal(res.status, 201, `setup: could not add pokemon ${id}`);
        }
    });

    after(async () => {
        await server.close();
        api.restore();
    });

    const tackleResponse = {
        id: 33,
        name: 'tackle',
        accuracy: 100,
        power: 40,
        pp: 35,
        target: 'selected-pokemon',
        type: { name: 'normal', url: 'https://pokeapi.co/api/v2/type/1/' },
    };

    describe('GET /moves?name=', () => {
        it('returns move data fetched from PokeAPI', async () => {
            const res = await call(server.baseUrl, 'GET', '/moves?name=tackle');
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, tackleResponse);
        });

        it('matches names case-insensitively', async () => {
            const res = await call(server.baseUrl, 'GET', '/moves?name=Tackle');
            assert.equal(res.status, 200);
            assert.equal(res.body.id, 33);
        });

        it('returns 404 for an unknown move', async () => {
            const res = await call(server.baseUrl, 'GET', '/moves?name=not-a-move');
            assert.equal(res.status, 404);
        });

        for (const query of ['', '?name=', '?name=a&name=b']) {
            it(`rejects ${JSON.stringify(query || 'no query')} with 400`, async () => {
                const res = await call(server.baseUrl, 'GET', `/moves${query}`);
                assert.equal(res.status, 400);
            });
        }
    });

    describe('GET /moves/:id', () => {
        it('returns move data fetched from PokeAPI', async () => {
            const res = await call(server.baseUrl, 'GET', '/moves/33');
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, tackleResponse);
        });

        it('returns 404 for an unknown move id', async () => {
            const res = await call(server.baseUrl, 'GET', '/moves/9999');
            assert.equal(res.status, 404);
        });

        for (const id of ['tackle', '0', '-1', '1.5']) {
            it(`rejects id ${JSON.stringify(id)} with 400`, async () => {
                const res = await call(server.baseUrl, 'GET', `/moves/${id}`);
                assert.equal(res.status, 400);
            });
        }
    });

    describe('POST /moves/attack', () => {
        // A move hits when Math.random() * 100 <= move.accuracy.
        // Pin Math.random so results are deterministic.
        const hit = (t) => t.mock.method(Math, 'random', () => 0);
        const miss = (t) => t.mock.method(Math, 'random', () => 0.99);

        const attack = (defendingPokemonId, move, attackingPokemonId = ATTACKER) =>
            call(server.baseUrl, 'POST', '/moves/attack', { attackingPokemonId, defendingPokemonId, move });

        it('deals normal damage when the type has no modifier', async (t) => {
            hit(t);
            const res = await attack(NORMAL, 'ember');
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, { damageDealt: 80, damageType: 'normal' });
        });

        it('deals double damage against a weak type', async (t) => {
            hit(t);
            const res = await attack(GRASS, 'ember');
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, { damageDealt: 200, damageType: 'double' });
        });

        it('deals half damage against a resistant type', async (t) => {
            hit(t);
            const res = await attack(WATER, 'ember');
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, { damageDealt: 20, damageType: 'half' });
        });

        it('never returns negative damage', async (t) => {
            hit(t);
            const res = await attack(WATER_TANK, 'ember');
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, { damageDealt: 0, damageType: 'half' });
        });

        it('deals no damage against an immune type', async (t) => {
            hit(t);
            const res = await attack(GHOST, 'swift');
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, { damageDealt: 0, damageType: 'none' });
        });

        it('uses the move accuracy to decide a miss', async (t) => {
            miss(t);
            const res = await attack(GRASS, 'fire-blast');
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, { damageDealt: 0, damageType: 'miss' });
        });

        it('never misses with a move that has no accuracy', async (t) => {
            miss(t);
            const res = await attack(NORMAL, 'swift');
            assert.equal(res.status, 200);
            assert.equal(res.body.damageType, 'normal');
        });

        it('accepts ids sent as numeric strings and move names in any case', async (t) => {
            hit(t);
            const res = await attack(String(GRASS), 'Ember', String(ATTACKER));
            assert.equal(res.status, 200);
            assert.equal(res.body.damageType, 'double');
        });

        it('rejects a move the attacker does not know with 400', async () => {
            const res = await attack(GRASS, 'surf');
            assert.equal(res.status, 400);
            assert.match(res.body.error, /does not know surf/);
        });

        it('returns 404 when a pokemon is not in the pokedex', async () => {
            const res = await attack(NOT_IN_POKEDEX, 'ember');
            assert.equal(res.status, 404);
        });

        it('rejects a pokemon attacking itself with 400', async () => {
            const res = await attack(ATTACKER, 'ember');
            assert.equal(res.status, 400);
        });

        for (const [label, body] of [
            ['an empty body', {}],
            ['an invalid attacker id', { attackingPokemonId: 'abc', defendingPokemonId: GRASS, move: 'ember' }],
            ['an out-of-range defender id', { attackingPokemonId: ATTACKER, defendingPokemonId: 151, move: 'ember' }],
            ['a missing move', { attackingPokemonId: ATTACKER, defendingPokemonId: GRASS }],
            ['a non-string move', { attackingPokemonId: ATTACKER, defendingPokemonId: GRASS, move: 52 }],
        ]) {
            it(`rejects ${label} with 400`, async () => {
                const res = await call(server.baseUrl, 'POST', '/moves/attack', body);
                assert.equal(res.status, 400);
            });
        }

        it('rejects a request with no body with 400', async () => {
            const res = await call(server.baseUrl, 'POST', '/moves/attack');
            assert.equal(res.status, 400);
        });
    });
});
