import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, call, mockPokeApi } from './helpers.js';
import { tackleApi } from './fixtures.js';

// Attack damage math is tested through the battle routes in battle.test.js.
describe('/moves routes', () => {
    let server;
    let api;

    before(async () => {
        api = mockPokeApi({
            '/api/v2/move/tackle': tackleApi,
            '/api/v2/move/33': tackleApi,
            '/api/v2/move/not-a-move': null, // simulate PokeAPI 404
            '/api/v2/move/9999': null,
        });
        server = await startServer();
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
        damageClass: 'physical',
        priority: 0,
        meta: { ailment: null, ailmentChance: 0, critRate: 0, drain: 0, healing: 0 },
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
});
