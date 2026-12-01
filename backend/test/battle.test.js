import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, call, mockPokeApi } from './helpers.js';
import { clearBattles } from '../battleStore.js';
import {
    pokemonApi,
    emberApi,
    fireBlastApi,
    swiftApi,
    fireTypeApi,
    normalTypeApi,
} from './fixtures.js';

// Every pokemon has 100 hp and 50 speed unless noted. Every defender has 40 defense
// except the tank, and the attacker has 120 attack, so the damage math is easy to read.
const ATTACKER = 4;
const GRASS = 1;
const WATER = 7;
const NORMAL = 19;
const GHOST = 92;
const WATER_TANK = 9;
const WALL = 95; // defense higher than the attacker's attack
const FAST = 20; // speed 90, knows swift: 80 damage to the attacker each hit
const NOT_IN_POKEDEX = 25;

// PokeAPI move ids
const EMBER = 52;
const FIRE_BLAST = 126;
const SWIFT = 129;
const SURF = 57; // the attacker does not know this one

const ASH = 'ash';
const GARY = 'gary';

describe('/battle routes', () => {
    let server;
    let api;

    before(async () => {
        api = mockPokeApi({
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
            [`/api/v2/pokemon/${FAST}`]: pokemonApi(FAST, 'raticate', 'normal', {
                speed: 90,
                moves: [{ id: SWIFT, name: 'swift' }],
            }),
        });
        server = await startServer();

        // Battles only work with pokemon in the pokedex, so catch them first.
        for (const id of [ATTACKER, GRASS, WATER, NORMAL, GHOST, WATER_TANK, WALL, FAST]) {
            const res = await call(server.baseUrl, 'POST', '/pokemon', { id });
            assert.equal(res.status, 201, `setup: could not add pokemon ${id}`);
        }
    });

    after(async () => {
        await server.close();
        api.restore();
    });

    beforeEach(() => clearBattles());

    // A move hits when Math.random() * 100 <= move.accuracy.
    // Pin Math.random so results are deterministic.
    const hit = (t) => t.mock.method(Math, 'random', () => 0);
    const miss = (t) => t.mock.method(Math, 'random', () => 0.99);

    const start = async (ashTeam, garyTeam, items = {}) => {
        const res = await call(server.baseUrl, 'POST', '/battle', {
            playerIds: [ASH, GARY],
            teams: { [ASH]: ashTeam, [GARY]: garyTeam },
            items,
        });
        assert.equal(res.status, 201, `setup: could not start battle: ${JSON.stringify(res.body)}`);
        return res.body.id;
    };

    const act = (battleId, route, body) => call(server.baseUrl, 'POST', `/battle/${battleId}/${route}`, body);
    const attack = (battleId, playerId, moveId) => act(battleId, 'attack', { playerId, moveId });
    const replace = (battleId, playerId, pokemonId) => act(battleId, 'replace-active', { playerId, pokemonId });
    const potion = (battleId, playerId) => act(battleId, 'use-item', { playerId, itemName: 'potion' });
    const getBattle = async (battleId) => (await call(server.baseUrl, 'GET', `/battle/${battleId}`)).body;
    const pokemonIn = (battle, playerId, id) => battle.players[playerId].team.find((p) => p.id === id);

    describe('POST /battle', () => {
        it('starts a battle with every pokemon at full hp', async () => {
            const res = await call(server.baseUrl, 'POST', '/battle', {
                playerIds: [ASH, GARY],
                teams: { [ASH]: [ATTACKER, GRASS], [GARY]: [String(FAST)] },
                items: { [GARY]: [{ name: 'potion', quantity: 2 }] },
            });
            assert.equal(res.status, 201);
            assert.equal(typeof res.body.id, 'string');
            assert.equal(res.body.status, 'active');
            assert.equal(res.body.turn, 1);
            assert.equal(res.body.winnerId, null);
            assert.deepEqual(res.body.submitted, []);
            assert.deepEqual(res.body.log, []);

            const ash = res.body.players[ASH];
            assert.equal(ash.activePokemonId, ATTACKER);
            assert.deepEqual(ash.team.map((p) => [p.id, p.currentHp, p.fainted]), [
                [ATTACKER, 100, false],
                [GRASS, 100, false],
            ]);
            assert.deepEqual(ash.items, []);
            assert.deepEqual(res.body.players[GARY].items, [{ name: 'potion', quantity: 2 }]);
        });

        it('returns 404 when a pokemon is not in the pokedex', async () => {
            const res = await call(server.baseUrl, 'POST', '/battle', {
                playerIds: [ASH, GARY],
                teams: { [ASH]: [ATTACKER], [GARY]: [NOT_IN_POKEDEX] },
            });
            assert.equal(res.status, 404);
        });

        for (const [label, body] of [
            ['an empty body', {}],
            ['one player', { playerIds: [ASH], teams: { [ASH]: [ATTACKER] } }],
            ['the same player twice', { playerIds: [ASH, ASH], teams: { [ASH]: [ATTACKER] } }],
            ['a missing team', { playerIds: [ASH, GARY], teams: { [ASH]: [ATTACKER] } }],
            ['an empty team', { playerIds: [ASH, GARY], teams: { [ASH]: [ATTACKER], [GARY]: [] } }],
            ['an invalid pokemon id', { playerIds: [ASH, GARY], teams: { [ASH]: [ATTACKER], [GARY]: [151] } }],
            ['a duplicate pokemon', { playerIds: [ASH, GARY], teams: { [ASH]: [ATTACKER], [GARY]: [GRASS, GRASS] } }],
            ['an unknown item', {
                playerIds: [ASH, GARY],
                teams: { [ASH]: [ATTACKER], [GARY]: [GRASS] },
                items: { [ASH]: [{ name: 'master-ball', quantity: 1 }] },
            }],
        ]) {
            it(`rejects ${label} with 400`, async () => {
                const res = await call(server.baseUrl, 'POST', '/battle', body);
                assert.equal(res.status, 400);
            });
        }

        it('lets both players bring the same species', async () => {
            const battleId = await start([ATTACKER], [ATTACKER]);
            const battle = await getBattle(battleId);
            assert.equal(battle.players[ASH].activePokemonId, ATTACKER);
            assert.equal(battle.players[GARY].activePokemonId, ATTACKER);
        });
    });

    describe('GET /battle/:id', () => {
        it('returns 404 for an unknown battle', async () => {
            const res = await call(server.baseUrl, 'GET', '/battle/not-a-battle');
            assert.equal(res.status, 404);
        });

        it('shows who has acted but not what they picked', async () => {
            const battleId = await start([ATTACKER], [FAST]);
            await attack(battleId, ASH, EMBER);
            const battle = await getBattle(battleId);
            assert.deepEqual(battle.submitted, [ASH]);
            assert.equal('pendingActions' in battle, false);
        });
    });

    describe('turns', () => {
        it('waits for both players before resolving', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER], [FAST]);

            const first = await attack(battleId, ASH, SWIFT);
            assert.equal(first.status, 202);
            assert.equal(first.body.status, 'waiting-for-opponent');

            const again = await attack(battleId, ASH, SWIFT);
            assert.equal(again.status, 409);

            const second = await attack(battleId, GARY, SWIFT);
            assert.equal(second.status, 200);
            assert.equal(second.body.events.length, 2);
            assert.equal(second.body.battle.turn, 2);
            assert.deepEqual(second.body.battle.submitted, []);
        });

        it('lets the faster pokemon attack first', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER], [FAST]);
            await attack(battleId, ASH, SWIFT); // ash acts first but is slower
            const res = await attack(battleId, GARY, SWIFT);

            assert.deepEqual(res.body.events.map((e) => e.playerId), [GARY, ASH]);
            assert.equal(res.body.events[0].details.defender.currentHp, 20);
            assert.equal(pokemonIn(res.body.battle, ASH, ATTACKER).currentHp, 20);
            assert.equal(pokemonIn(res.body.battle, GARY, FAST).currentHp, 20);
        });

        it('skips the attack of a pokemon that fainted earlier in the turn', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER, GRASS], [FAST]);
            await attack(battleId, ASH, SWIFT);
            await attack(battleId, GARY, SWIFT); // charmander down to 20

            await attack(battleId, ASH, SWIFT);
            const res = await attack(battleId, GARY, SWIFT);

            const [garyHit, ashTurn] = res.body.events;
            assert.equal(garyHit.details.defenderFainted, true);
            assert.match(garyHit.details.message, /charmander fainted!/);
            assert.equal(ashTurn.details.skipped, true);
            // raticate only took the first turn's hit
            assert.equal(pokemonIn(res.body.battle, GARY, FAST).currentHp, 20);
            assert.equal(res.body.battle.players[ASH].mustSwitch, true);
            assert.equal(res.body.battle.status, 'active');
        });

        it('makes a player replace a fainted pokemon before anyone acts again', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER, GRASS], [FAST]);
            for (let turn = 0; turn < 2; turn++) {
                await attack(battleId, ASH, SWIFT);
                await attack(battleId, GARY, SWIFT);
            }

            assert.equal((await attack(battleId, ASH, SWIFT)).status, 409);
            assert.equal((await attack(battleId, GARY, SWIFT)).status, 409);
            assert.equal((await replace(battleId, ASH, ATTACKER)).status, 400); // fainted

            const res = await replace(battleId, ASH, GRASS);
            assert.equal(res.status, 200); // no waiting for gary
            assert.equal(res.body.events[0].action, 'switch');
            assert.equal(res.body.battle.players[ASH].activePokemonId, GRASS);
            assert.equal(res.body.battle.players[ASH].mustSwitch, false);

            assert.equal((await attack(battleId, GARY, SWIFT)).status, 202);
        });

        it('keeps a pokemon\'s hp when it switches out and back in', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER, GRASS], [FAST], { [GARY]: [{ name: 'potion', quantity: 2 }] });

            await attack(battleId, ASH, SWIFT);
            await attack(battleId, GARY, SWIFT); // charmander 20, raticate 20

            await replace(battleId, ASH, GRASS);
            const swapOut = await attack(battleId, GARY, SWIFT);
            // The switch happens before the attack, so bulbasaur takes the hit
            assert.deepEqual(swapOut.body.events.map((e) => e.action), ['switch', 'attack']);
            assert.equal(swapOut.body.events[1].details.defender.name, 'bulbasaur');

            await replace(battleId, ASH, ATTACKER);
            const swapBack = await potion(battleId, GARY);
            assert.equal(swapBack.status, 200);

            const battle = swapBack.body.battle;
            assert.equal(battle.players[ASH].activePokemonId, ATTACKER);
            assert.equal(pokemonIn(battle, ASH, ATTACKER).currentHp, 20);
            assert.equal(pokemonIn(battle, ASH, GRASS).currentHp, 20);
        });

        it('ends the battle when a player\'s last pokemon faints', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER], [GRASS], { [GARY]: [{ name: 'potion', quantity: 1 }] });
            await potion(battleId, GARY);
            const res = await attack(battleId, ASH, EMBER); // 200 damage

            assert.equal(res.body.battle.status, 'finished');
            assert.equal(res.body.battle.winnerId, ASH);
            assert.equal(res.body.battle.endReason, 'fainted');
            assert.equal(res.body.battle.turn, 1);

            assert.equal((await attack(battleId, ASH, EMBER)).status, 409);
        });

        it('rejects a move the active pokemon does not know with 400', async () => {
            const battleId = await start([ATTACKER], [GRASS]);
            const res = await attack(battleId, ASH, SURF);
            assert.equal(res.status, 400);
            assert.match(res.body.error, /does not know move 57/);
        });

        for (const [label, moveId] of [['a missing', undefined], ['a name as', 'ember'], ['a decimal', 52.5]]) {
            it(`rejects ${label} moveId with 400`, async () => {
                const battleId = await start([ATTACKER], [GRASS]);
                assert.equal((await attack(battleId, ASH, moveId)).status, 400);
            });
        }

        it('returns 404 for an unknown battle', async () => {
            assert.equal((await attack('not-a-battle', ASH, EMBER)).status, 404);
        });

        it('rejects a missing playerId with 400', async () => {
            const battleId = await start([ATTACKER], [GRASS]);
            assert.equal((await act(battleId, 'attack', { moveId: EMBER })).status, 400);
            assert.equal((await act(battleId, 'attack')).status, 400);
        });

        it('rejects a player who is not in the battle with 403', async () => {
            const battleId = await start([ATTACKER], [GRASS]);
            assert.equal((await attack(battleId, 'brock', EMBER)).status, 403);
        });
    });

    describe('POST /battle/:id/replace-active', () => {
        it('rejects pokemon that are not on the team or already active', async () => {
            const battleId = await start([ATTACKER, GRASS], [WATER]);
            assert.equal((await replace(battleId, ASH, WATER)).status, 400);
            assert.equal((await replace(battleId, ASH, ATTACKER)).status, 400);
        });
    });

    describe('POST /battle/:id/use-item', () => {
        it('heals up to max hp and uses up the item', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER], [FAST], { [GARY]: [{ name: 'potion', quantity: 2 }] });
            await attack(battleId, ASH, SWIFT);
            await attack(battleId, GARY, SWIFT); // raticate 20

            await attack(battleId, ASH, EMBER);
            const res = await potion(battleId, GARY);
            const [heal, ashHit] = res.body.events;
            assert.equal(heal.action, 'item');
            assert.equal(heal.details.healed, 20);
            // healed to 40 before ember hit it for 80
            assert.equal(ashHit.details.defender.currentHp, 0);
            assert.deepEqual(res.body.battle.players[GARY].items, [{ name: 'potion', quantity: 1 }]);
        });

        it('rejects an item the player has run out of with 400', async () => {
            const battleId = await start([ATTACKER], [GRASS], { [GARY]: [{ name: 'potion', quantity: 0 }] });
            assert.equal((await potion(battleId, GARY)).status, 400);
            assert.equal((await potion(battleId, ASH)).status, 400);
        });
    });

    describe('POST /battle/:id/leave', () => {
        it('ends the battle with the other player as the winner', async () => {
            const battleId = await start([ATTACKER], [GRASS]);
            const res = await act(battleId, 'leave', { playerId: ASH });
            assert.equal(res.status, 200);
            assert.equal(res.body.status, 'finished');
            assert.equal(res.body.winnerId, GARY);
            assert.equal(res.body.endReason, 'forfeit');

            assert.equal((await getBattle(battleId)).status, 'finished');
            assert.equal((await act(battleId, 'leave', { playerId: GARY })).status, 409);
        });
    });

    // Ash attacks while Gary drinks a potion at full hp, so only one attack happens.
    describe('attack reports', () => {
        const attackReport = async (defenderId, moveId) => {
            const battleId = await start([ATTACKER], [defenderId], { [GARY]: [{ name: 'potion', quantity: 1 }] });
            await potion(battleId, GARY);
            const res = await attack(battleId, ASH, moveId);
            assert.equal(res.status, 200);
            return res.body.events.find((e) => e.action === 'attack').details;
        };

        const assertResult = (report, { damageDealt, damageType, outcome }) => {
            assert.equal(report.damageDealt, damageDealt);
            assert.equal(report.damageType, damageType);
            assert.equal(report.outcome, outcome);
            assert.equal(report.doesDamage, damageDealt > 0);
        };

        it('returns a full report of the attack', async (t) => {
            hit(t);
            const report = await attackReport(GRASS, EMBER);
            assert.deepEqual(report, {
                damageDealt: 200,
                damageType: 'double',
                outcome: 'hit',
                doesDamage: true,
                message: "charmander used ember. It's super effective! bulbasaur took 200 damage. bulbasaur fainted!",
                attacker: { id: ATTACKER, name: 'charmander', types: ['fire'], attack: 120 },
                defender: { id: GRASS, name: 'bulbasaur', types: ['grass'], defense: 40, currentHp: 0 },
                defenderFainted: true,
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
            const report = await attackReport(NORMAL, EMBER);
            assertResult(report, { damageDealt: 80, damageType: 'normal', outcome: 'hit' });
            assert.equal(report.message, 'charmander used ember. rattata took 80 damage.');
            assert.equal(report.defender.currentHp, 20);
        });

        it('deals half damage against a resistant type', async (t) => {
            hit(t);
            const report = await attackReport(WATER, EMBER);
            assertResult(report, { damageDealt: 20, damageType: 'half', outcome: 'hit' });
            assert.match(report.message, /not very effective/);
        });

        it('never returns negative damage but reports the raw result', async (t) => {
            hit(t);
            const report = await attackReport(WATER_TANK, EMBER);
            assertResult(report, { damageDealt: 0, damageType: 'half', outcome: 'hit' });
            assert.equal(report.rawDamage, 60 - 100);
            assert.equal(report.defender.currentHp, 100);
        });

        it('deals no damage against an immune type', async (t) => {
            hit(t);
            const report = await attackReport(GHOST, SWIFT);
            assertResult(report, { damageDealt: 0, damageType: 'none', outcome: 'no-effect' });
            assert.equal(report.message, 'charmander used swift. It has no effect on gastly.');
        });

        it('reports a block when defense beats attack', async (t) => {
            hit(t);
            const report = await attackReport(WALL, EMBER);
            assertResult(report, { damageDealt: 0, damageType: 'miss', outcome: 'blocked' });
            assert.equal(report.accuracyCheck.hit, true);
            assert.equal(report.attackBeatsDefense, false);
            assert.equal(report.rawDamage, null);
            assert.equal(report.message, "charmander used ember, but onix's defense was too high.");
        });

        it('uses the move accuracy to decide a miss', async (t) => {
            miss(t);
            const report = await attackReport(GRASS, FIRE_BLAST);
            assertResult(report, { damageDealt: 0, damageType: 'miss', outcome: 'miss' });
            assert.deepEqual(report.accuracyCheck, { needed: 85, roll: 99, hit: false });
            assert.equal(report.rawDamage, null);
            // Effectiveness is still reported so you can see what would have happened
            assert.equal(report.effectiveness, 'double');
            assert.equal(report.message, 'charmander used fire-blast, but it missed.');
        });

        it('never misses with a move that has no accuracy', async (t) => {
            miss(t);
            const report = await attackReport(NORMAL, SWIFT);
            assertResult(report, { damageDealt: 80, damageType: 'normal', outcome: 'hit' });
            assert.deepEqual(report.accuracyCheck, { needed: null, roll: null, hit: true });
        });
    });
});
