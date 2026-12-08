import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, call, mockPokeApi } from './helpers.js';
import { bulbasaurApi, charmanderApi } from './fixtures.js';

// A pokedex holding every encounterable id (1-150) except the ones listed.
const pokedexWithout = (...missing) => ({
    pokemon: Array.from({ length: 150 }, (_, i) => i + 1)
        .filter((id) => !missing.includes(id))
        .map((id) => ({ id, name: `pokemon-${id}` })),
});

describe('POST /pokemon/encounter', () => {
    let api;
    let server;

    before(() => {
        api = mockPokeApi({
            '/api/v2/pokemon/1': bulbasaurApi,
            '/api/v2/pokemon/4': charmanderApi,
            '/api/v2/pokemon/150': null, // simulate PokeAPI 404
        });
    });

    after(async () => {
        await server?.close();
        api.restore();
    });

    // Each test gets its own pokedex
    const encounter = async (seed) => {
        await server?.close();
        server = await startServer({ seed });
        return call(server.baseUrl, 'POST', '/pokemon/encounter');
    };

    it('adds a random pokemon to the pokedex', async (t) => {
        t.mock.method(Math, 'random', () => 0); // first id
        const res = await encounter({ pokemon: [] });
        assert.equal(res.status, 201);
        assert.equal(res.body.id, 1);
        assert.equal(res.body.name, 'bulbasaur');
        assert.deepEqual((await server.readData()).pokemon.map((p) => p.id), [1]);
    });

    it('only picks pokemon that are not in the pokedex yet', async () => {
        const res = await encounter(pokedexWithout(4));
        assert.equal(res.status, 201);
        assert.equal(res.body.name, 'charmander');
        assert.equal((await server.readData()).pokemon.length, 150);
    });

    it('returns 409 when every pokemon has been caught', async () => {
        const res = await encounter(pokedexWithout());
        assert.equal(res.status, 409);
    });

    it('returns 502 and adds nothing when PokeAPI fails', async (t) => {
        t.mock.method(Math, 'random', () => 0.999); // last id, 150
        const res = await encounter({ pokemon: [] });
        assert.equal(res.status, 502);
        assert.deepEqual((await call(server.baseUrl, 'GET', '/pokemon')).body, []);
    });
});

describe('GET /pokemon/wild', () => {
    let api;
    let server;

    before(() => {
        api = mockPokeApi({
            '/api/v2/pokemon/1': bulbasaurApi,
            '/api/v2/pokemon/4': charmanderApi,
            '/api/v2/pokemon/150': null, // simulate PokeAPI 404
        });
    });

    after(async () => {
        await server?.close();
        api.restore();
    });

    const findWild = async (seed) => {
        await server?.close();
        server = await startServer({ seed });
        return call(server.baseUrl, 'GET', '/pokemon/wild');
    };

    it('returns a random pokemon without adding it to the pokedex', async (t) => {
        t.mock.method(Math, 'random', () => 0); // first id
        const res = await findWild({ pokemon: [] });
        assert.equal(res.status, 200);
        assert.equal(res.body.id, 1);
        assert.equal(res.body.name, 'bulbasaur');
        assert.ok(res.body.imageUrl);
        assert.equal(res.body.learnedMoves, undefined);
        assert.deepEqual((await server.readData()).pokemon, []);
    });

    it('only picks pokemon that are not in the pokedex yet', async () => {
        const res = await findWild(pokedexWithout(4));
        assert.equal(res.status, 200);
        assert.equal(res.body.name, 'charmander');
    });

    it('can then be caught with POST /pokemon without fetching it again', async (t) => {
        t.mock.method(Math, 'random', () => 0);
        const wild = await findWild({ pokemon: [] });
        const before = api.requested.length;
        const res = await call(server.baseUrl, 'POST', '/pokemon', { id: wild.body.id });
        assert.equal(res.status, 201);
        assert.equal(api.requested.length, before);
        assert.deepEqual((await server.readData()).pokemon.map((p) => p.id), [1]);
    });

    it('returns 409 when every pokemon has been caught', async () => {
        const res = await findWild(pokedexWithout());
        assert.equal(res.status, 409);
    });

    it('returns 502 when PokeAPI fails', async (t) => {
        t.mock.method(Math, 'random', () => 0.999); // last id, 150
        const res = await findWild({ pokemon: [] });
        assert.equal(res.status, 502);
    });
});
