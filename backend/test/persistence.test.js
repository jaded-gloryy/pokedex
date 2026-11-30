import { describe, it, afterEach, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, call, mockPokeApi } from './helpers.js';
import { bulbasaurApi, charmanderApi, pokemonApi } from './fixtures.js';

// Checks that the pokedex is read from and written to the data file.

const savedBulbasaur = {
    id: 1,
    name: 'bulbasaur',
    imageUrl: 'https://img.example/1.png',
    stats: { hp: 45, attack: 49, defense: 49, specialAttack: 65, specialDefense: 65, speed: 45 },
    types: [{ name: 'grass', url: 'https://pokeapi.co/api/v2/type/12/' }],
    moves: [],
};

describe('pokedex persistence', () => {
    let server;
    let api;

    before(() => {
        api = mockPokeApi({
            '/api/v2/pokemon/1': bulbasaurApi,
            '/api/v2/pokemon/4': charmanderApi,
            '/api/v2/pokemon/7': pokemonApi(7, 'squirtle', 'water'),
        });
    });

    after(() => api.restore());

    afterEach(async () => {
        await server?.close();
        server = undefined;
    });

    it('serves pokemon already saved in the file', async () => {
        server = await startServer({ seed: { pokemon: [savedBulbasaur] } });

        const list = await call(server.baseUrl, 'GET', '/pokemon');
        assert.deepEqual(list.body, [savedBulbasaur]);

        const byId = await call(server.baseUrl, 'GET', '/pokemon/1');
        assert.equal(byId.status, 200);

        const byName = await call(server.baseUrl, 'GET', '/pokemon?name=bulbasaur');
        assert.equal(byName.status, 200);
    });

    it('rejects adding a pokemon that is already in the file', async () => {
        server = await startServer({ seed: { pokemon: [savedBulbasaur] } });
        const res = await call(server.baseUrl, 'POST', '/pokemon', { id: 1 });
        assert.equal(res.status, 400);
    });

    for (const [label, seed] of [
        ['an empty file', ''],
        ['a missing file', undefined],
    ]) {
        it(`treats ${label} as an empty pokedex`, async () => {
            server = await startServer({ seed });
            const res = await call(server.baseUrl, 'GET', '/pokemon');
            assert.equal(res.status, 200);
            assert.deepEqual(res.body, []);
        });
    }

    it('writes added pokemon to the file', async () => {
        server = await startServer({ seed: '' });
        await call(server.baseUrl, 'POST', '/pokemon', { id: 4 });

        const data = await server.readData();
        assert.deepEqual(data.pokemon.map((p) => p.name), ['charmander']);
    });

    it('removes deleted pokemon from the file', async () => {
        server = await startServer({ seed: { pokemon: [savedBulbasaur] } });
        await call(server.baseUrl, 'DELETE', '/pokemon/1');

        const data = await server.readData();
        assert.deepEqual(data.pokemon, []);
    });

    it('keeps other top-level keys in the file', async () => {
        server = await startServer({ seed: { pokemon: [], battles: [{ id: 'b1' }] } });
        await call(server.baseUrl, 'POST', '/pokemon', { id: 4 });

        const data = await server.readData();
        assert.deepEqual(data.battles, [{ id: 'b1' }]);
    });

    it('saves every pokemon when several are added at once', async () => {
        server = await startServer();
        const results = await Promise.all(
            [1, 4, 7].map((id) => call(server.baseUrl, 'POST', '/pokemon', { id }))
        );
        assert.deepEqual(results.map((r) => r.status), [201, 201, 201]);

        const data = await server.readData();
        assert.deepEqual(data.pokemon.map((p) => p.id).sort(), [1, 4, 7]);
    });

    it('saves a pokemon only once when the same id is added twice at once', async () => {
        server = await startServer();
        const results = await Promise.all(
            [1, 1].map((id) => call(server.baseUrl, 'POST', '/pokemon', { id }))
        );
        assert.deepEqual(results.map((r) => r.status).sort(), [201, 400]);

        const data = await server.readData();
        assert.equal(data.pokemon.length, 1);
    });

    it('returns 500 when the file is not valid JSON', async () => {
        server = await startServer({ seed: '{ not json' });
        const res = await call(server.baseUrl, 'GET', '/pokemon');
        assert.equal(res.status, 500);
    });
});
