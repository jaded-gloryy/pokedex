import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, call, mockPokeApi } from './helpers.js';
import { tackleApi, fireMove, normalMove, battler } from './fixtures.js';

describe('/moves routes', () => {
    let server;
    let api;

    before(async () => {
        api = mockPokeApi({
            '/api/v2/move/tackle': tackleApi,
            '/api/v2/move/not-a-move': null, // simulate PokeAPI 404
        });
        server = await startServer();
    });

    after(async () => {
        await server.close();
        api.restore();
    });

    describe('GET /moves/:name', () => {
        it('returns move data fetched from PokeAPI', {
            todo: 'fetchMoveFromPokeAPI assigns to undeclared `data` and never awaits response.json(), so no response is sent',
        }, async () => {
            const res = await call(server.baseUrl, 'GET', '/moves/tackle');
            assert.equal(res.status, 200);
            assert.equal(res.body.id, 33);
            assert.equal(res.body.name, 'tackle');
            assert.equal(res.body.accuracy, 100);
            assert.equal(res.body.power, 40);
            assert.equal(res.body.pp, 35);
            assert.ok(res.body.type, 'response should include the move type');
            assert.ok(res.body.target, 'response should include the move target');
        });

        it('returns 404 for an unknown move', {
            todo: 'fetchMoveFromPokeAPI sends nothing when PokeAPI responds with an error',
        }, async () => {
            const res = await call(server.baseUrl, 'GET', '/moves/not-a-move');
            assert.equal(res.status, 404);
        });
    });

    describe('POST /moves/attack', () => {
        // Attack hits when Math.random() * 100 <= attackingPokemon.accuracy.
        // Pin Math.random so results are deterministic.
        const hit = (t) => t.mock.method(Math, 'random', () => 0);
        const miss = (t) => t.mock.method(Math, 'random', () => 0.99);

        const bugNote = 'damageDealt assigns to undeclared `updatedDamageSummary`, which throws and returns 500';

        it('deals normal damage when the type has no modifier', { todo: bugNote }, async (t) => {
            hit(t);
            const res = await call(server.baseUrl, 'POST', '/moves/attack', {
                attackingPokemon: battler('fire', { attack: 120 }),
                defendingPokemon: battler('normal', { defense: 40 }),
                move: fireMove,
            });
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, { damageDealt: 80, damageType: 'normal' });
        });

        it('deals double damage against a weak type', { todo: bugNote }, async (t) => {
            hit(t);
            const res = await call(server.baseUrl, 'POST', '/moves/attack', {
                attackingPokemon: battler('fire', { attack: 120 }),
                defendingPokemon: battler('grass', { defense: 40 }),
                move: fireMove,
            });
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, { damageDealt: 200, damageType: 'double' });
        });

        it('deals half damage against a resistant type', { todo: bugNote }, async (t) => {
            hit(t);
            const res = await call(server.baseUrl, 'POST', '/moves/attack', {
                attackingPokemon: battler('fire', { attack: 120 }),
                defendingPokemon: battler('water', { defense: 40 }),
                move: fireMove,
            });
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, { damageDealt: 20, damageType: 'half' });
        });

        it('deals no damage against an immune type', { todo: bugNote }, async (t) => {
            hit(t);
            const res = await call(server.baseUrl, 'POST', '/moves/attack', {
                attackingPokemon: battler('normal', { attack: 120 }),
                defendingPokemon: battler('ghost', { defense: 40 }),
                move: normalMove,
            });
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, { damageDealt: 0, damageType: 'none' });
        });

        it('deals no damage when the attack misses', {
            todo: 'damageDealt returns a bare 0 on a miss instead of a damage summary object',
        }, async (t) => {
            miss(t);
            const res = await call(server.baseUrl, 'POST', '/moves/attack', {
                attackingPokemon: battler('fire', { accuracy: 50 }),
                defendingPokemon: battler('grass'),
                move: fireMove,
            });
            assert.equal(res.status, 200);
            assert.equal(res.body.damageDealt, 0);
        });

        it('rejects a request missing pokemon or move with 400', {
            todo: 'attackPokemon has no input validation, so bad input becomes a 500',
        }, async () => {
            const res = await call(server.baseUrl, 'POST', '/moves/attack', {});
            assert.equal(res.status, 400);
        });
    });
});
