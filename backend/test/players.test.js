import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, call, addPlayer } from './helpers.js';
import { getBattle as getStoredBattle } from '../battleStore.js';
import { COMPUTER_PLAYER_ID, DEFAULT_PLAYER_ID } from '../store.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MISSING = '11111111-1111-4111-8111-111111111111';

describe('/players routes', () => {
    let server;

    before(async () => {
        server = await startServer();
    });

    after(async () => {
        await server.close();
    });

    describe('POST /players', () => {
        it('creates a player with a generated id and returns 201', async () => {
            const res = await call(server.baseUrl, 'POST', '/players', { name: 'Ash' });
            assert.equal(res.status, 201);
            assert.match(res.body.id, UUID);
            assert.equal(res.body.name, 'Ash');
            assert.ok(res.body.createdAt);
        });

        it('trims the name', async () => {
            const res = await call(server.baseUrl, 'POST', '/players', { name: '  Misty  ' });
            assert.equal(res.status, 201);
            assert.equal(res.body.name, 'Misty');
        });

        it('gives each player a different id', async () => {
            const a = await call(server.baseUrl, 'POST', '/players', { name: 'Red' });
            const b = await call(server.baseUrl, 'POST', '/players', { name: 'Red' });
            assert.notEqual(a.body.id, b.body.id);
        });

        for (const [label, body] of [
            ['no body', undefined],
            ['no name', {}],
            ['a blank name', { name: '   ' }],
            ['a name that is not a string', { name: 42 }],
            ['a name over 24 characters', { name: 'a'.repeat(25) }],
        ]) {
            it(`returns 400 for ${label}`, async () => {
                const res = await call(server.baseUrl, 'POST', '/players', body);
                assert.equal(res.status, 400);
                assert.match(res.body.error, /name/);
            });
        }
    });

    describe('GET /players/:id', () => {
        it('returns the player', async () => {
            const id = await addPlayer('Brock');
            const res = await call(server.baseUrl, 'GET', `/players/${id}`);
            assert.equal(res.status, 200);
            assert.equal(res.body.id, id);
            assert.equal(res.body.name, 'Brock');
        });

        it('returns 404 for an unknown player', async () => {
            const res = await call(server.baseUrl, 'GET', `/players/${MISSING}`);
            assert.equal(res.status, 404);
        });

        it('returns 400 for an id that is not a UUID', async () => {
            const res = await call(server.baseUrl, 'GET', '/players/not-a-uuid');
            assert.equal(res.status, 400);
        });
    });

    describe('PATCH /players/:id', () => {
        it('renames the player', async () => {
            const id = await addPlayer('Gary');
            const res = await call(server.baseUrl, 'PATCH', `/players/${id}`, { name: 'Blue' });
            assert.equal(res.status, 200);
            assert.equal(res.body.name, 'Blue');

            const fetched = await call(server.baseUrl, 'GET', `/players/${id}`);
            assert.equal(fetched.body.name, 'Blue');
        });

        it('returns 400 for a bad name and keeps the old one', async () => {
            const id = await addPlayer('Erika');
            const res = await call(server.baseUrl, 'PATCH', `/players/${id}`, { name: '' });
            assert.equal(res.status, 400);
            const fetched = await call(server.baseUrl, 'GET', `/players/${id}`);
            assert.equal(fetched.body.name, 'Erika');
        });

        it('returns 404 for an unknown player', async () => {
            const res = await call(server.baseUrl, 'PATCH', `/players/${MISSING}`, { name: 'Nobody' });
            assert.equal(res.status, 404);
        });

        it('returns 400 for an id that is not a UUID', async () => {
            const res = await call(server.baseUrl, 'PATCH', '/players/123', { name: 'Nobody' });
            assert.equal(res.status, 400);
        });

        it('refuses to rename the computer', async () => {
            const res = await call(server.baseUrl, 'PATCH', `/players/${COMPUTER_PLAYER_ID}`, { name: 'Hal' });
            assert.equal(res.status, 403);
        });
    });

    describe('DELETE /players/:id', () => {
        it('deletes the player and returns 204', async () => {
            const id = await addPlayer('Lt. Surge');
            const res = await call(server.baseUrl, 'DELETE', `/players/${id}`);
            assert.equal(res.status, 204);

            const fetched = await call(server.baseUrl, 'GET', `/players/${id}`);
            assert.equal(fetched.status, 404);
        });

        it('deletes the battles the player was in', async () => {
            const id = await addPlayer('Sabrina');
            const created = await call(server.baseUrl, 'POST', '/battle', { playerIds: [id], opponent: 'computer' });
            assert.equal(created.status, 201);
            const battleId = created.body.id;

            const res = await call(server.baseUrl, 'DELETE', `/players/${id}`);
            assert.equal(res.status, 204);

            assert.equal(await getStoredBattle(battleId), undefined);
            const fetched = await call(server.baseUrl, 'GET', `/battle/${battleId}`);
            assert.equal(fetched.status, 404);
        });

        it('returns 404 for an unknown player', async () => {
            const res = await call(server.baseUrl, 'DELETE', `/players/${MISSING}`);
            assert.equal(res.status, 404);
        });

        it('returns 400 for an id that is not a UUID', async () => {
            const res = await call(server.baseUrl, 'DELETE', '/players/abc');
            assert.equal(res.status, 400);
        });

        for (const [label, id] of [['the default player', DEFAULT_PLAYER_ID], ['the computer', COMPUTER_PLAYER_ID]]) {
            it(`refuses to delete ${label}`, async () => {
                const res = await call(server.baseUrl, 'DELETE', `/players/${id}`);
                assert.equal(res.status, 403);
                const fetched = await call(server.baseUrl, 'GET', `/players/${id}`);
                assert.equal(fetched.status, 200);
            });
        }
    });
});
