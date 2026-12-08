import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, call, mockPokeApi, addPlayer } from './helpers.js';
import { bulbasaurApi, charmanderApi, pokemonApi } from './fixtures.js';
import { query } from '../db.js';

const MISSING = '11111111-1111-4111-8111-111111111111';
const IDS = [1, 4, 7, 10, 13, 16, 19];

// Every player has their own pokedex under /players/:playerId/pokemon and a saved
// team of up to 6 of those pokemon under /players/:playerId/team.
describe('a player\'s pokedex and team', () => {
    let server;
    let api;
    let ash;
    let gary;

    before(async () => {
        api = mockPokeApi({
            '/api/v2/pokemon/1': bulbasaurApi,
            '/api/v2/pokemon/4': charmanderApi,
            '/api/v2/pokemon/7': pokemonApi(7, 'squirtle', 'water'),
            '/api/v2/pokemon/10': pokemonApi(10, 'caterpie', 'bug'),
            '/api/v2/pokemon/13': pokemonApi(13, 'weedle', 'bug'),
            '/api/v2/pokemon/16': pokemonApi(16, 'pidgey', 'normal'),
            '/api/v2/pokemon/19': pokemonApi(19, 'rattata', 'normal'),
        });
        server = await startServer();
        ash = await addPlayer('team-ash');
        gary = await addPlayer('team-gary');
    });

    after(async () => {
        await server.close();
        api.restore();
    });

    const catchFor = (playerId, id) => call(server.baseUrl, 'POST', `/players/${playerId}/pokemon`, { id });

    beforeEach(async () => {
        await query('TRUNCATE owned_pokemon');
        await query("UPDATE players SET team = '{}' WHERE id = ANY($1::uuid[])", [[ash, gary]]);
    });

    describe('/players/:playerId/pokemon', () => {
        it('keeps each player\'s pokedex apart', async () => {
            assert.equal((await catchFor(ash, 1)).status, 201);
            assert.equal((await catchFor(gary, 4)).status, 201);

            const ashDex = await call(server.baseUrl, 'GET', `/players/${ash}/pokemon`);
            assert.deepEqual(ashDex.body.map((p) => p.name), ['bulbasaur']);
            const garyDex = await call(server.baseUrl, 'GET', `/players/${gary}/pokemon`);
            assert.deepEqual(garyDex.body.map((p) => p.name), ['charmander']);
            // The older /pokemon routes are the default player's, so neither shows up there
            assert.deepEqual((await call(server.baseUrl, 'GET', '/pokemon')).body, []);
        });

        it('lets two players own the same species', async () => {
            assert.equal((await catchFor(ash, 1)).status, 201);
            assert.equal((await catchFor(gary, 1)).status, 201);
        });

        it('searches by part of a name, ignoring case', async () => {
            for (const id of [1, 4, 7]) await catchFor(ash, id);
            const res = await call(server.baseUrl, 'GET', `/players/${ash}/pokemon?search=AR`);
            assert.equal(res.status, 200);
            assert.deepEqual(res.body.map((p) => p.name), ['charmander']);
        });

        it('returns every pokemon for an empty search and none for no match', async () => {
            for (const id of [1, 4]) await catchFor(ash, id);
            assert.equal((await call(server.baseUrl, 'GET', `/players/${ash}/pokemon?search=`)).body.length, 2);
            assert.deepEqual((await call(server.baseUrl, 'GET', `/players/${ash}/pokemon?search=zzz`)).body, []);
        });

        it('treats % and _ in a search as plain text', async () => {
            await catchFor(ash, 1);
            assert.deepEqual((await call(server.baseUrl, 'GET', `/players/${ash}/pokemon?search=%25`)).body, []);
            assert.deepEqual((await call(server.baseUrl, 'GET', `/players/${ash}/pokemon?search=_`)).body, []);
        });

        it('finds wild pokemon the player has not caught, even if others have', async (t) => {
            await catchFor(gary, 1);
            t.mock.method(Math, 'random', () => 0); // first uncaught id
            const res = await call(server.baseUrl, 'GET', `/players/${ash}/pokemon/wild`);
            assert.equal(res.status, 200);
            assert.equal(res.body.id, 1);
        });

        it('returns 404 for an unknown player and 400 for a bad id', async () => {
            assert.equal((await call(server.baseUrl, 'GET', `/players/${MISSING}/pokemon`)).status, 404);
            assert.equal((await call(server.baseUrl, 'GET', '/players/nope/pokemon')).status, 400);
        });
    });

    describe('/players/:playerId/team', () => {
        it('starts empty and shows up on the player', async () => {
            assert.deepEqual((await call(server.baseUrl, 'GET', `/players/${ash}/team`)).body, []);
            assert.deepEqual((await call(server.baseUrl, 'GET', `/players/${ash}`)).body.team, []);
        });

        it('adds pokemon in order and returns the team', async () => {
            for (const id of [1, 4]) await catchFor(ash, id);
            await call(server.baseUrl, 'POST', `/players/${ash}/team`, { pokemonId: 4 });
            const res = await call(server.baseUrl, 'POST', `/players/${ash}/team`, { pokemonId: 1 });
            assert.equal(res.status, 201);
            assert.deepEqual(res.body.map((p) => p.name), ['charmander', 'bulbasaur']);
            assert.deepEqual((await call(server.baseUrl, 'GET', `/players/${ash}`)).body.team, [4, 1]);
        });

        it('only takes pokemon from the player\'s own pokedex', async () => {
            await catchFor(gary, 1);
            const res = await call(server.baseUrl, 'POST', `/players/${ash}/team`, { pokemonId: 1 });
            assert.equal(res.status, 404);
        });

        it('returns 409 for a pokemon already on the team', async () => {
            await catchFor(ash, 1);
            await call(server.baseUrl, 'POST', `/players/${ash}/team`, { pokemonId: 1 });
            const res = await call(server.baseUrl, 'POST', `/players/${ash}/team`, { pokemonId: 1 });
            assert.equal(res.status, 409);
        });

        it('holds at most 6 pokemon', async () => {
            for (const id of IDS) await catchFor(ash, id);
            for (const id of IDS.slice(0, 6)) {
                assert.equal((await call(server.baseUrl, 'POST', `/players/${ash}/team`, { pokemonId: id })).status, 201);
            }
            const res = await call(server.baseUrl, 'POST', `/players/${ash}/team`, { pokemonId: IDS[6] });
            assert.equal(res.status, 409);
            assert.match(res.body.error, /6/);
        });

        it('never goes over 6 when adds race', async () => {
            for (const id of IDS) await catchFor(ash, id);
            for (const id of IDS.slice(0, 5)) await call(server.baseUrl, 'POST', `/players/${ash}/team`, { pokemonId: id });
            const results = await Promise.all(
                IDS.slice(5).map((id) => call(server.baseUrl, 'POST', `/players/${ash}/team`, { pokemonId: id }))
            );
            assert.equal(results.filter((r) => r.status === 201).length, 1);
            assert.equal((await call(server.baseUrl, 'GET', `/players/${ash}`)).body.team.length, 6);
        });

        it('removes a pokemon and returns the team', async () => {
            for (const id of [1, 4]) {
                await catchFor(ash, id);
                await call(server.baseUrl, 'POST', `/players/${ash}/team`, { pokemonId: id });
            }
            const res = await call(server.baseUrl, 'DELETE', `/players/${ash}/team/1`);
            assert.equal(res.status, 200);
            assert.deepEqual(res.body.map((p) => p.id), [4]);
        });

        it('returns 404 when removing a pokemon that is not on the team', async () => {
            const res = await call(server.baseUrl, 'DELETE', `/players/${ash}/team/1`);
            assert.equal(res.status, 404);
        });

        it('drops a pokemon from the team when it leaves the pokedex', async () => {
            await catchFor(ash, 1);
            await call(server.baseUrl, 'POST', `/players/${ash}/team`, { pokemonId: 1 });
            const res = await call(server.baseUrl, 'DELETE', `/players/${ash}/pokemon/1`);
            assert.equal(res.status, 200);
            assert.deepEqual((await call(server.baseUrl, 'GET', `/players/${ash}/team`)).body, []);
        });

        for (const [label, body] of [['no body', undefined], ['a bad id', { pokemonId: 'pikachu' }], ['an id out of range', { pokemonId: 151 }]]) {
            it(`returns 400 for ${label}`, async () => {
                const res = await call(server.baseUrl, 'POST', `/players/${ash}/team`, body);
                assert.equal(res.status, 400);
            });
        }

        it('returns 404 for an unknown player', async () => {
            assert.equal((await call(server.baseUrl, 'GET', `/players/${MISSING}/team`)).status, 404);
            assert.equal((await call(server.baseUrl, 'POST', `/players/${MISSING}/team`, { pokemonId: 1 })).status, 404);
        });
    });
});
