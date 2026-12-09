import { describe, it, afterEach, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, call, mockPokeApi, addPlayer } from './helpers.js';
import { bulbasaurApi, charmanderApi, pokemonApi } from './fixtures.js';
import { query } from '../db.js';
import { addPokemon, getAllPokemon } from '../store.js';
import { getBattle, clearBattles } from '../battleStore.js';

// Checks that the pokedex and battles are read from and written to Postgres.

const savedBulbasaur = {
    id: 1,
    name: 'bulbasaur',
    imageUrl: 'https://img.example/1.png',
    stats: { hp: 45, attack: 49, defense: 49, specialAttack: 65, specialDefense: 65, speed: 45 },
    types: [{ name: 'grass', url: 'https://pokeapi.co/api/v2/type/grass/' }],
    moves: [],
    learnedMoves: [],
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
        // Battles reference their winner, so they go first
        await query('TRUNCATE battles');
        await query("DELETE FROM players WHERE name LIKE 'test-%'");
    });

    it('serves pokemon already saved in the database', async () => {
        server = await startServer({ seed: { pokemon: [savedBulbasaur] } });

        const list = await call(server.baseUrl, 'GET', '/pokemon');
        // A seed with no level gets the default level 50, and xp to match
        assert.deepEqual(list.body, [{
            ...savedBulbasaur,
            levelUpMoves: null,
            baseExperience: null,
            growthRate: null,
            level: 50,
            xp: 125000,
            levelXp: 125000,
            nextLevelXp: 132651,
            learnableMoves: [],
        }]);

        const byId = await call(server.baseUrl, 'GET', '/pokemon/1');
        assert.equal(byId.status, 200);

        const byName = await call(server.baseUrl, 'GET', '/pokemon?name=bulbasaur');
        assert.equal(byName.status, 200);
    });

    it('rejects adding a pokemon that is already saved', async () => {
        server = await startServer({ seed: { pokemon: [savedBulbasaur] } });
        const res = await call(server.baseUrl, 'POST', '/pokemon', { id: 1 });
        assert.equal(res.status, 400);
    });

    it('starts with an empty pokedex', async () => {
        server = await startServer();
        const res = await call(server.baseUrl, 'GET', '/pokemon');
        assert.equal(res.status, 200);
        assert.deepEqual(res.body, []);
    });

    it('saves added pokemon', async () => {
        server = await startServer();
        await call(server.baseUrl, 'POST', '/pokemon', { id: 4 });

        const data = await server.readData();
        assert.deepEqual(data.pokemon.map((p) => p.name), ['charmander']);
    });

    it('removes deleted pokemon from the pokedex but keeps the cached species', async () => {
        server = await startServer({ seed: { pokemon: [savedBulbasaur] } });
        await call(server.baseUrl, 'DELETE', '/pokemon/1');

        assert.deepEqual((await server.readData()).pokemon, []);
        const { rows } = await query('SELECT id FROM pokemon');
        assert.deepEqual(rows, [{ id: 1 }]);
    });

    it('uses the cached species instead of PokeAPI when catching it again', async () => {
        server = await startServer();
        await call(server.baseUrl, 'POST', '/pokemon', { id: 4 });
        await call(server.baseUrl, 'DELETE', '/pokemon/4');
        const before = api.requested.length;

        const res = await call(server.baseUrl, 'POST', '/pokemon', { id: 4 });
        assert.equal(res.status, 201);
        assert.equal(res.body.name, 'charmander');
        assert.equal(api.requested.length, before);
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

    it('lets two players own the same species with different moves', async () => {
        server = await startServer({ seed: { pokemon: [savedBulbasaur] } });
        const misty = await addPlayer('test-misty');
        const tackle = { name: 'tackle', url: 'https://pokeapi.co/api/v2/move/tackle/' };

        assert.equal(await addPokemon({ ...savedBulbasaur, learnedMoves: [tackle] }, misty), true);
        assert.equal(await addPokemon(savedBulbasaur, misty), false);

        assert.deepEqual((await getAllPokemon(misty))[0].learnedMoves, [tackle]);
        assert.deepEqual((await server.readData()).pokemon[0].learnedMoves, []);
        const { rows } = await query('SELECT count(*)::int AS count FROM pokemon');
        assert.equal(rows[0].count, 1);
    });

    it('rejects more than 4 learned moves', async () => {
        server = await startServer();
        const moves = ['a', 'b', 'c', 'd', 'e'].map((name) => ({ name }));
        await assert.rejects(
            addPokemon({ ...savedBulbasaur, moves, learnedMoves: moves }),
            /owned_pokemon_learned_moves_check/
        );
    });

    it('reloads a battle from the database after a restart', async () => {
        server = await startServer({ seed: { pokemon: [savedBulbasaur] } });
        const ash = await addPlayer('test-ash');
        const gary = await addPlayer('test-gary');
        // Battle teams come from each player's own pokedex
        await addPokemon(savedBulbasaur, ash);
        await addPokemon(savedBulbasaur, gary);
        const created = await call(server.baseUrl, 'POST', '/battle', { playerIds: [ash, gary] });
        assert.equal(created.status, 201);

        clearBattles(); // what a restart does to the in-memory copy
        const res = await call(server.baseUrl, 'GET', `/battle/${created.body.id}`);
        assert.equal(res.status, 200);
        assert.deepEqual(res.body, created.body);

        // Starting needs teams, so check winner_id with a forfeit after filling them
        for (const playerId of [ash, gary]) {
            await call(server.baseUrl, 'POST', `/battle/${created.body.id}/team`, { playerId, pokemonId: 1 });
        }
        await call(server.baseUrl, 'POST', `/battle/${created.body.id}/start`, { playerId: ash });
        await call(server.baseUrl, 'POST', `/battle/${created.body.id}/leave`, { playerId: ash });
        clearBattles();
        const stored = await getBattle(created.body.id);
        assert.equal(stored.status, 'finished');
        assert.equal(stored.endReason, 'forfeit');
        assert.equal(stored.winnerId, gary);
        const { rows } = await query('SELECT winner_id FROM battles WHERE id = $1', [created.body.id]);
        assert.equal(rows[0].winner_id, gary);
    });
});
