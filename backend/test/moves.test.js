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
const WALL = 95; // defense higher than the attacker's attack
const NOT_IN_POKEDEX = 25;

// PokeAPI move ids
const EMBER = 52;
const FIRE_BLAST = 126;
const SWIFT = 129;
const SURF = 57; // the attacker does not know this one

describe('/moves routes', () => {
    let server;
    let api;

    before(async () => {
        api = mockPokeApi({
            '/api/v2/move/tackle': tackleApi,
            '/api/v2/move/33': tackleApi,
            '/api/v2/move/not-a-move': null, // simulate PokeAPI 404
            '/api/v2/move/9999': null,
            [`/api/v2/move/${EMBER}`]: emberApi,
            [`/api/v2/move/${FIRE_BLAST}`]: fireBlastApi,
            [`/api/v2/move/${SWIFT}`]: swiftApi,
            '/api/v2/type/10': fireTypeApi,
            '/api/v2/type/1': normalTypeApi,
            [`/api/v2/pokemon/${ATTACKER}`]: pokemonApi(ATTACKER, 'charmander', 'fire', {
                attack: 120,
                moves: [
                    { id: EMBER, name: 'ember' },
                    { id: FIRE_BLAST, name: 'fire-blast' },
                    { id: SWIFT, name: 'swift' },
                ],
            }),
            [`/api/v2/pokemon/${GRASS}`]: pokemonApi(GRASS, 'bulbasaur', 'grass'),
            [`/api/v2/pokemon/${WATER}`]: pokemonApi(WATER, 'squirtle', 'water'),
            [`/api/v2/pokemon/${NORMAL}`]: pokemonApi(NORMAL, 'rattata', 'normal'),
            [`/api/v2/pokemon/${GHOST}`]: pokemonApi(GHOST, 'gastly', 'ghost'),
            [`/api/v2/pokemon/${WATER_TANK}`]: pokemonApi(WATER_TANK, 'blastoise', 'water', { defense: 100 }),
            [`/api/v2/pokemon/${WALL}`]: pokemonApi(WALL, 'onix', 'rock', { defense: 160 }),
        });
        server = await startServer();

        // Battles only work with pokemon in the pokedex, so catch them first.
        for (const id of [ATTACKER, GRASS, WATER, NORMAL, GHOST, WATER_TANK, WALL]) {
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

        const attack = (defendingPokemonId, moveId, attackingPokemonId = ATTACKER) =>
            call(server.baseUrl, 'POST', '/moves/attack', { attackingPokemonId, defendingPokemonId, moveId });

        const assertResult = (res, { damageDealt, damageType, outcome }) => {
            assert.equal(res.status, 200);
            assert.equal(res.body.damageDealt, damageDealt);
            assert.equal(res.body.damageType, damageType);
            assert.equal(res.body.outcome, outcome);
            assert.equal(res.body.doesDamage, damageDealt > 0);
        };

        it('returns a full report of the attack', async (t) => {
            hit(t);
            const res = await attack(GRASS, EMBER);
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, {
                damageDealt: 200,
                damageType: 'double',
                outcome: 'hit',
                doesDamage: true,
                message: "charmander used ember. It's super effective! bulbasaur took 200 damage.",
                attacker: { id: ATTACKER, name: 'charmander', types: ['fire'], attack: 120 },
                defender: { id: GRASS, name: 'bulbasaur', types: ['grass'], defense: 40 },
                move: { id: EMBER, name: 'ember', type: 'fire', power: 40, accuracy: 100 },
                accuracyCheck: { needed: 100, roll: 0, hit: true },
                attackBeatsDefense: true,
                effectiveness: 'double',
                effectivenessAgainst: 'grass',
                rawDamage: 240 - 40,
            });
        });

        it('deals normal damage when the type has no modifier', async (t) => {
            hit(t);
            const res = await attack(NORMAL, EMBER);
            assertResult(res, { damageDealt: 80, damageType: 'normal', outcome: 'hit' });
            assert.equal(res.body.message, 'charmander used ember. rattata took 80 damage.');
        });

        it('deals double damage against a weak type', async (t) => {
            hit(t);
            const res = await attack(GRASS, EMBER);
            assertResult(res, { damageDealt: 200, damageType: 'double', outcome: 'hit' });
        });

        it('deals half damage against a resistant type', async (t) => {
            hit(t);
            const res = await attack(WATER, EMBER);
            assertResult(res, { damageDealt: 20, damageType: 'half', outcome: 'hit' });
            assert.match(res.body.message, /not very effective/);
        });

        it('never returns negative damage but reports the raw result', async (t) => {
            hit(t);
            const res = await attack(WATER_TANK, EMBER);
            assertResult(res, { damageDealt: 0, damageType: 'half', outcome: 'hit' });
            assert.equal(res.body.rawDamage, 60 - 100);
        });

        it('deals no damage against an immune type', async (t) => {
            hit(t);
            const res = await attack(GHOST, SWIFT);
            assertResult(res, { damageDealt: 0, damageType: 'none', outcome: 'no-effect' });
            assert.equal(res.body.message, 'charmander used swift. It has no effect on gastly.');
        });

        it('reports a block when defense beats attack', async (t) => {
            hit(t);
            const res = await attack(WALL, EMBER);
            assertResult(res, { damageDealt: 0, damageType: 'miss', outcome: 'blocked' });
            assert.equal(res.body.accuracyCheck.hit, true);
            assert.equal(res.body.attackBeatsDefense, false);
            assert.equal(res.body.rawDamage, null);
            assert.equal(res.body.message, "charmander used ember, but onix's defense was too high.");
        });

        it('uses the move accuracy to decide a miss', async (t) => {
            miss(t);
            const res = await attack(GRASS, FIRE_BLAST);
            assertResult(res, { damageDealt: 0, damageType: 'miss', outcome: 'miss' });
            assert.deepEqual(res.body.accuracyCheck, { needed: 85, roll: 99, hit: false });
            assert.equal(res.body.rawDamage, null);
            // Effectiveness is still reported so you can see what would have happened
            assert.equal(res.body.effectiveness, 'double');
            assert.equal(res.body.message, 'charmander used fire-blast, but it missed.');
        });

        it('never misses with a move that has no accuracy', async (t) => {
            miss(t);
            const res = await attack(NORMAL, SWIFT);
            assertResult(res, { damageDealt: 80, damageType: 'normal', outcome: 'hit' });
            assert.deepEqual(res.body.accuracyCheck, { needed: null, roll: null, hit: true });
        });

        it('accepts ids sent as numeric strings', async (t) => {
            hit(t);
            const res = await attack(String(GRASS), String(EMBER), String(ATTACKER));
            assert.equal(res.status, 200);
            assert.equal(res.body.damageType, 'double');
        });

        it('rejects a move the attacker does not know with 400', async () => {
            const res = await attack(GRASS, SURF);
            assert.equal(res.status, 400);
            assert.match(res.body.error, /does not know move 57/);
        });

        it('returns 404 when a pokemon is not in the pokedex', async () => {
            const res = await attack(NOT_IN_POKEDEX, EMBER);
            assert.equal(res.status, 404);
        });

        it('rejects a pokemon attacking itself with 400', async () => {
            const res = await attack(ATTACKER, EMBER);
            assert.equal(res.status, 400);
        });

        for (const [label, body] of [
            ['an empty body', {}],
            ['an invalid attacker id', { attackingPokemonId: 'abc', defendingPokemonId: GRASS, moveId: EMBER }],
            ['an out-of-range defender id', { attackingPokemonId: ATTACKER, defendingPokemonId: 151, moveId: EMBER }],
            ['a missing moveId', { attackingPokemonId: ATTACKER, defendingPokemonId: GRASS }],
            ['a move name instead of an id', { attackingPokemonId: ATTACKER, defendingPokemonId: GRASS, moveId: 'ember' }],
            ['a decimal moveId', { attackingPokemonId: ATTACKER, defendingPokemonId: GRASS, moveId: 52.5 }],
            ['a zero moveId', { attackingPokemonId: ATTACKER, defendingPokemonId: GRASS, moveId: 0 }],
            ['a boolean moveId', { attackingPokemonId: ATTACKER, defendingPokemonId: GRASS, moveId: true }],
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
