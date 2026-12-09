import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, call, mockPokeApi, addPlayer } from './helpers.js';
import { clearBattles, getBattle as getStoredBattle } from '../battleStore.js';
import { COMPUTER_PLAYER_ID as COMPUTER } from '../store.js';
import {
    pokemonApi,
    emberApi,
    fireBlastApi,
    swiftApi,
    flamethrowerApi,
    quickAttackApi,
    doubleEdgeApi,
    gigaDrainApi,
    highJumpKickApi,
    protectApi,
    endureApi,
    willOWispApi,
    toxicApi,
    surfApi,
    struggleApi,
    fireTypeApi,
    normalTypeApi,
    grassTypeApi,
    fightingTypeApi,
    poisonTypeApi,
} from './fixtures.js';

// Every pokemon has 125 hp, 60 defense and 70 speed at level 50 unless noted.
// The attacker has 140 attack. See pokemonApi in fixtures.js for the base stats.
// A pokemon only learns the first 4 moves PokeAPI lists, so the attacker comes in three
// movesets with the same stats and type.
const ATTACKER = 4; // ember, fire-blast, swift, flamethrower
const STATUS_ATTACKER = 5; // ember, protect, will-o-wisp, toxic
const PHYSICAL_ATTACKER = 6; // quick-attack, double-edge, giga-drain, high-jump-kick
const GRASS = 1;
const WATER = 7;
const NORMAL = 19;
const GHOST = 92;
const WATER_TANK = 9; // 120 defense
const WALL = 95; // 180 defense, far above the attacker's attack
const FAST = 20; // 110 speed, its swift does 80 damage to the attacker
const BUG_GRASS = 46; // takes 4x from fire
const ROCK_WATER = 138; // takes 0.25x from fire
const IVYSAUR = 2; // only used by the computer, so never in the pokedex
const NOT_IN_POKEDEX = 25;

// PokeAPI move ids
const EMBER = 52;
const FIRE_BLAST = 126;
const SWIFT = 129;
const FLAMETHROWER = 53;
const QUICK_ATTACK = 98;
const DOUBLE_EDGE = 38;
const GIGA_DRAIN = 202;
const HIGH_JUMP_KICK = 136;
const PROTECT = 182;
const ENDURE = 203;
const WILL_O_WISP = 261;
const TOXIC = 92;
const SURF = 57; // the attacker does not know this one

const move = (api) => ({ id: api.id, name: api.name });
// PokeAPI serves the same move by id or by name
const moveRoutes = Object.fromEntries(
    [emberApi, fireBlastApi, swiftApi, flamethrowerApi, quickAttackApi, doubleEdgeApi, gigaDrainApi,
        highJumpKickApi, protectApi, endureApi, willOWispApi, toxicApi, surfApi, struggleApi]
        .flatMap((api) => [[`/api/v2/move/${api.id}`, api], [`/api/v2/move/${api.name}`, api]]),
);

// Battle players are rows in the players table, added in before()
const ASH = '00000000-0000-0000-0000-00000000a5a5';
const GARY = '00000000-0000-0000-0000-00000000ca7e';
// A valid player id that is never in the battle
const BROCK = '00000000-0000-0000-0000-00000000b0c4';

describe('/battle routes', () => {
    let server;
    let api;

    before(async () => {
        api = mockPokeApi({
            ...moveRoutes,
            '/api/v2/type/10': fireTypeApi,
            '/api/v2/type/1': normalTypeApi,
            '/api/v2/type/12': grassTypeApi,
            '/api/v2/type/2': fightingTypeApi,
            '/api/v2/type/4': poisonTypeApi,
            [`/api/v2/pokemon/${ATTACKER}`]: pokemonApi(ATTACKER, 'charmander', 'fire', {
                moves: [emberApi, fireBlastApi, swiftApi, flamethrowerApi].map(move),
            }),
            [`/api/v2/pokemon/${STATUS_ATTACKER}`]: pokemonApi(STATUS_ATTACKER, 'charmeleon', 'fire', {
                moves: [emberApi, protectApi, willOWispApi, toxicApi].map(move),
            }),
            [`/api/v2/pokemon/${PHYSICAL_ATTACKER}`]: pokemonApi(PHYSICAL_ATTACKER, 'charizard', 'fire', {
                moves: [quickAttackApi, doubleEdgeApi, gigaDrainApi, highJumpKickApi].map(move),
            }),
            [`/api/v2/pokemon/${GRASS}`]: pokemonApi(GRASS, 'bulbasaur', 'grass', {
                moves: [{ id: SWIFT, name: 'swift' }],
            }),
            [`/api/v2/pokemon/${IVYSAUR}`]: pokemonApi(IVYSAUR, 'ivysaur', 'grass', {
                moves: [{ id: SWIFT, name: 'swift' }],
            }),
            [`/api/v2/pokemon/${WATER}`]: pokemonApi(WATER, 'squirtle', 'water'),
            [`/api/v2/pokemon/${NORMAL}`]: pokemonApi(NORMAL, 'rattata', 'normal'),
            [`/api/v2/pokemon/${GHOST}`]: pokemonApi(GHOST, 'gastly', 'ghost'),
            [`/api/v2/pokemon/${WATER_TANK}`]: pokemonApi(WATER_TANK, 'blastoise', 'water', { defense: 100 }),
            [`/api/v2/pokemon/${WALL}`]: pokemonApi(WALL, 'onix', 'rock', { defense: 160 }),
            [`/api/v2/pokemon/${FAST}`]: pokemonApi(FAST, 'raticate', 'normal', {
                speed: 90,
                moves: [swiftApi, protectApi, endureApi].map(move),
            }),
            [`/api/v2/pokemon/${BUG_GRASS}`]: pokemonApi(BUG_GRASS, 'paras', ['bug', 'grass']),
            [`/api/v2/pokemon/${ROCK_WATER}`]: pokemonApi(ROCK_WATER, 'omanyte', ['rock', 'water']),
        });
        server = await startServer();
        await addPlayer('ash', ASH);
        await addPlayer('gary', GARY);

        // Battles only use pokemon from each player's own pokedex, so both catch them first.
        for (const playerId of [ASH, GARY]) {
            for (const id of [ATTACKER, STATUS_ATTACKER, PHYSICAL_ATTACKER, GRASS, WATER, NORMAL, GHOST, WATER_TANK, WALL, FAST, BUG_GRASS, ROCK_WATER]) {
                const res = await call(server.baseUrl, 'POST', `/players/${playerId}/pokemon`, { id, level: 50 });
                assert.equal(res.status, 201, `setup: could not add pokemon ${id} for ${playerId}`);
            }
        }
    });

    after(async () => {
        await server.close();
        api.restore();
    });

    beforeEach(() => clearBattles());

    // Pin Math.random so results are deterministic.
    // hit: every move hits, nothing crits, the damage roll is its lowest (0.85),
    // added effects like burns always happen and protect never fails.
    // miss: moves with an accuracy miss, everything else crits with the highest roll (1.00),
    // added effects never happen and protect fails when used twice in a row.
    const hit = (t) => t.mock.method(Math, 'random', () => 0);
    const miss = (t) => t.mock.method(Math, 'random', () => 0.99);

    const create = async (body) => {
        const res = await call(server.baseUrl, 'POST', '/battle', body);
        assert.equal(res.status, 201, `setup: could not create battle: ${JSON.stringify(res.body)}`);
        return res.body.id;
    };

    const addToTeam = (battleId, playerId, pokemonId) => act(battleId, 'team', { playerId, pokemonId });

    const fillTeam = async (battleId, playerId, team) => {
        for (const pokemonId of team) {
            const res = await addToTeam(battleId, playerId, pokemonId);
            assert.equal(res.status, 201, `setup: could not add ${pokemonId}: ${JSON.stringify(res.body)}`);
        }
    };

    // Creates, fills and starts a battle between ash and gary.
    const start = async (ashTeam, garyTeam, items = {}) => {
        const battleId = await create({ playerIds: [ASH, GARY], items });
        await fillTeam(battleId, ASH, ashTeam);
        await fillTeam(battleId, GARY, garyTeam);
        const res = await act(battleId, 'start', { playerId: ASH });
        assert.equal(res.status, 200, `setup: could not start battle: ${JSON.stringify(res.body)}`);
        return battleId;
    };

    const act = (battleId, route, body) => call(server.baseUrl, 'POST', `/battle/${battleId}/${route}`, body);
    const attack = (battleId, playerId, moveId) => act(battleId, 'attack', { playerId, moveId });
    const replace = (battleId, playerId, pokemonId) => act(battleId, 'replace-active', { playerId, pokemonId });
    const potion = (battleId, playerId) => act(battleId, 'use-item', { playerId, itemName: 'potion' });
    const getBattle = async (battleId, viewerId) => {
        const query = viewerId ? `?playerId=${viewerId}` : '';
        return (await call(server.baseUrl, 'GET', `/battle/${battleId}${query}`)).body;
    };
    const teamIds = (battle, playerId) => battle.players[playerId].team.map((p) => p.id);
    const pokemonIn = (battle, playerId, id) => battle.players[playerId].team.find((p) => p.id === id);
    // Skips the turns it would take to wear a pokemon down
    const setHp = async (battleId, playerId, id, hp) => {
        pokemonIn(await getStoredBattle(battleId), playerId, id).currentHp = hp;
    };

    describe('POST /battle', () => {
        it('creates a waiting battle with empty teams', async () => {
            const res = await call(server.baseUrl, 'POST', '/battle', {
                playerIds: [ASH, GARY],
                items: { [GARY]: [{ name: 'potion', quantity: 2 }] },
            });
            assert.equal(res.status, 201);
            assert.equal(typeof res.body.id, 'string');
            assert.equal(res.body.status, 'waiting');
            assert.equal(res.body.turn, 1);
            assert.equal(res.body.winnerId, null);
            assert.deepEqual(res.body.submitted, []);
            assert.deepEqual(res.body.log, []);
            // The response has no viewer, so items are hidden until a player looks
            assert.deepEqual(res.body.players[ASH], {
                playerId: ASH,
                isComputer: false,
                team: [],
                activePokemonId: null,
                mustSwitch: false,
                teamSize: 0,
                remaining: 0,
            });
            assert.deepEqual((await getBattle(res.body.id, ASH)).players[ASH].items, []);
            assert.deepEqual((await getBattle(res.body.id, GARY)).players[GARY].items, [{ name: 'potion', quantity: 2 }]);
        });

        for (const [label, body] of [
            ['an empty body', {}],
            ['one player without the computer', { playerIds: [ASH] }],
            ['the same player twice', { playerIds: [ASH, ASH] }],
            ['an unknown opponent', { playerIds: [ASH], opponent: 'robot' }],
            ['two players against the computer', { playerIds: [ASH, GARY], opponent: 'computer' }],
            ['the computer as the player', { playerIds: [COMPUTER], opponent: 'computer' }],
            ['the computer as one of two players', { playerIds: [ASH, COMPUTER] }],
            ['a player id that is not a UUID', { playerIds: ['ash', GARY] }],
            ['an uppercase UUID', { playerIds: [ASH, GARY.toUpperCase()] }],
            ['an unknown item', { playerIds: [ASH, GARY], items: { [ASH]: [{ name: 'master-ball', quantity: 1 }] } }],
        ]) {
            it(`rejects ${label} with 400`, async () => {
                const res = await call(server.baseUrl, 'POST', '/battle', body);
                assert.equal(res.status, 400);
            });
        }

        it('returns 404 for a player that does not exist', async () => {
            const stranger = '00000000-0000-0000-0000-0000000000ff';
            const res = await call(server.baseUrl, 'POST', '/battle', { playerIds: [ASH, stranger] });
            assert.equal(res.status, 404);
            assert.match(res.body.error, new RegExp(stranger));
        });
    });

    describe('POST /battle/:id/team', () => {
        it('adds a pokemon from the pokedex at full hp', async () => {
            const battleId = await create({ playerIds: [ASH, GARY] });
            const res = await addToTeam(battleId, ASH, String(ATTACKER));
            assert.equal(res.status, 201);
            const [pokemon] = res.body.players[ASH].team;
            assert.equal(pokemon.id, ATTACKER);
            assert.equal(pokemon.currentHp, 125);
            assert.equal(pokemon.maxHp, 125);
            assert.deepEqual(pokemon.battleStats, {
                hp: 125, attack: 140, defense: 60, specialAttack: 70, specialDefense: 70, speed: 70,
            });
            assert.equal(pokemon.fainted, false);
            assert.equal(pokemon.status, null);
            assert.deepEqual(res.body.players[GARY].team, []);
        });

        it('lets both players bring the same species', async () => {
            const battleId = await start([ATTACKER], [ATTACKER]);
            const battle = await getBattle(battleId);
            assert.equal(battle.players[ASH].activePokemonId, ATTACKER);
            assert.equal(battle.players[GARY].activePokemonId, ATTACKER);
        });

        it('returns 404 when the pokemon is not in the pokedex', async () => {
            const battleId = await create({ playerIds: [ASH, GARY] });
            assert.equal((await addToTeam(battleId, ASH, NOT_IN_POKEDEX)).status, 404);
        });

        it('rejects an invalid id or a pokemon already on the team with 400', async () => {
            const battleId = await create({ playerIds: [ASH, GARY] });
            await fillTeam(battleId, ASH, [ATTACKER]);
            assert.equal((await addToTeam(battleId, ASH, 151)).status, 400);
            assert.equal((await addToTeam(battleId, ASH, 'abc')).status, 400);
            assert.equal((await addToTeam(battleId, ASH, ATTACKER)).status, 400);
        });

        it('allows at most 6 pokemon', async () => {
            const battleId = await create({ playerIds: [ASH, GARY] });
            await fillTeam(battleId, ASH, [ATTACKER, GRASS, WATER, NORMAL, GHOST, WALL]);
            const res = await addToTeam(battleId, ASH, FAST);
            assert.equal(res.status, 400);
            assert.match(res.body.error, /at most 6/);
        });

        it('rejects changes once the battle has started with 409', async () => {
            const battleId = await start([ATTACKER], [GRASS]);
            assert.equal((await addToTeam(battleId, ASH, WATER)).status, 409);
        });

        it('rejects a player who is not in the battle with 403', async () => {
            const battleId = await create({ playerIds: [ASH, GARY] });
            assert.equal((await addToTeam(battleId, BROCK, ATTACKER)).status, 403);
        });
    });

    describe('DELETE /battle/:id/team/:pokemonId', () => {
        it('takes a pokemon off the team', async () => {
            const battleId = await create({ playerIds: [ASH, GARY] });
            await fillTeam(battleId, ASH, [ATTACKER, GRASS]);
            const res = await call(server.baseUrl, 'DELETE', `/battle/${battleId}/team/${ATTACKER}`, { playerId: ASH });
            assert.equal(res.status, 200);
            assert.deepEqual(res.body.players[ASH].team.map((p) => p.id), [GRASS]);
        });

        it('returns 404 when the pokemon is not on the team', async () => {
            const battleId = await create({ playerIds: [ASH, GARY] });
            const res = await call(server.baseUrl, 'DELETE', `/battle/${battleId}/team/${ATTACKER}`, { playerId: ASH });
            assert.equal(res.status, 404);
        });
    });

    describe('POST /battle/:id/start', () => {
        it('makes the first pokemon on each team active', async () => {
            const battleId = await create({ playerIds: [ASH, GARY] });
            await fillTeam(battleId, ASH, [ATTACKER, GRASS]);
            await fillTeam(battleId, GARY, [WATER]);
            const res = await act(battleId, 'start', { playerId: GARY });
            assert.equal(res.status, 200);
            assert.equal(res.body.status, 'active');
            assert.equal(res.body.players[ASH].activePokemonId, ATTACKER);
            assert.equal(res.body.players[GARY].activePokemonId, WATER);

            assert.equal((await act(battleId, 'start', { playerId: ASH })).status, 409);
        });

        it('rejects starting while a team is empty with 400', async () => {
            const battleId = await create({ playerIds: [ASH, GARY] });
            await fillTeam(battleId, ASH, [ATTACKER]);
            const res = await act(battleId, 'start', { playerId: ASH });
            assert.equal(res.status, 400);
            assert.equal(res.body.error, `${GARY} has no pokemon on their team.`);
        });

        it('rejects battle actions before the battle starts with 409', async () => {
            const battleId = await create({ playerIds: [ASH, GARY] });
            await fillTeam(battleId, ASH, [ATTACKER]);
            assert.equal((await attack(battleId, ASH, EMBER)).status, 409);
        });
    });

    describe('GET /battle/:id', () => {
        it('returns 404 for an unknown battle', async () => {
            const res = await call(server.baseUrl, 'GET', '/battle/not-a-battle');
            assert.equal(res.status, 404);
        });

        it("shows the viewer's whole team but only the opponent's active pokemon", async (t) => {
            hit(t);
            const battleId = await start([ATTACKER, GRASS], [FAST, WATER]);
            await attack(battleId, ASH, SWIFT);
            await attack(battleId, GARY, SWIFT);

            const ashView = await getBattle(battleId, ASH);
            assert.deepEqual(teamIds(ashView, ASH), [ATTACKER, GRASS]);
            assert.deepEqual(teamIds(ashView, GARY), [FAST]);
            assert.equal(ashView.players[GARY].teamSize, 2);
            assert.equal(ashView.players[GARY].remaining, 2);
            // the opponent's active pokemon still shows its hp
            assert.equal(ashView.players[GARY].team[0].currentHp, 72);

            const garyView = await getBattle(battleId, GARY);
            assert.deepEqual(teamIds(garyView, GARY), [FAST, WATER]);
            assert.deepEqual(teamIds(garyView, ASH), [ATTACKER]);
        });

        it("hides the opponent's items until the battle is over", async () => {
            const battleId = await start([ATTACKER], [FAST], { [GARY]: [{ name: 'potion', quantity: 2 }] });

            const ashView = await getBattle(battleId, ASH);
            assert.equal('items' in ashView.players[GARY], false);
            assert.deepEqual(ashView.players[ASH].items, []);
            assert.deepEqual((await getBattle(battleId, GARY)).players[GARY].items, [{ name: 'potion', quantity: 2 }]);
            assert.equal('items' in (await getBattle(battleId)).players[GARY], false);

            await act(battleId, 'leave', { playerId: ASH });
            assert.deepEqual((await getBattle(battleId, ASH)).players[GARY].items, [{ name: 'potion', quantity: 2 }]);
        });

        it('hides every bench from a spectator', async () => {
            const battleId = await start([ATTACKER, GRASS], [FAST, WATER]);
            for (const viewer of [undefined, BROCK]) {
                const view = await getBattle(battleId, viewer);
                assert.deepEqual(teamIds(view, ASH), [ATTACKER]);
                assert.deepEqual(teamIds(view, GARY), [FAST]);
            }
        });

        it("hides the opponent's whole team while teams are being picked", async () => {
            const battleId = await create({ playerIds: [ASH, GARY] });
            await fillTeam(battleId, ASH, [ATTACKER]);
            await fillTeam(battleId, GARY, [FAST, WATER]);

            const ashView = await getBattle(battleId, ASH);
            assert.deepEqual(teamIds(ashView, ASH), [ATTACKER]);
            assert.deepEqual(teamIds(ashView, GARY), []);
            assert.equal(ashView.players[GARY].teamSize, 2);
        });

        it('shows every team once the battle is over', async () => {
            const battleId = await start([ATTACKER, GRASS], [FAST, WATER]);
            await act(battleId, 'leave', { playerId: GARY });
            const view = await getBattle(battleId);
            assert.deepEqual(teamIds(view, ASH), [ATTACKER, GRASS]);
            assert.deepEqual(teamIds(view, GARY), [FAST, WATER]);
        });

        it('counts fainted pokemon out of remaining', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER, GRASS], [FAST]);
            for (let turn = 0; turn < 2; turn++) {
                await attack(battleId, ASH, SWIFT);
                await attack(battleId, GARY, SWIFT);
            }
            const garyView = await getBattle(battleId, GARY);
            assert.equal(garyView.players[ASH].teamSize, 2);
            assert.equal(garyView.players[ASH].remaining, 1);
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
            assert.equal(res.body.events[0].details.defender.currentHp, 45);
            assert.equal(pokemonIn(res.body.battle, ASH, ATTACKER).currentHp, 45);
            assert.equal(pokemonIn(res.body.battle, GARY, FAST).currentHp, 72);
        });

        it('lets a higher priority move go first even when slower', async (t) => {
            hit(t);
            const battleId = await start([PHYSICAL_ATTACKER], [FAST]);
            await attack(battleId, ASH, QUICK_ATTACK);
            const res = await attack(battleId, GARY, SWIFT);
            assert.deepEqual(res.body.events.map((e) => e.playerId), [ASH, GARY]);
            assert.equal(res.body.events[0].details.move.priority, 1);
        });

        it('skips the attack of a pokemon that fainted earlier in the turn', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER, GRASS], [FAST]);
            await attack(battleId, ASH, SWIFT);
            await attack(battleId, GARY, SWIFT); // charmander down to 45

            await attack(battleId, ASH, SWIFT);
            const res = await attack(battleId, GARY, SWIFT);

            const [garyHit, ashTurn] = res.body.events;
            assert.equal(garyHit.details.defenderFainted, true);
            assert.match(garyHit.details.message, /charmander fainted!/);
            assert.equal(ashTurn.details.skipped, true);
            // raticate only took the first turn's hit
            assert.equal(pokemonIn(res.body.battle, GARY, FAST).currentHp, 72);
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
            await attack(battleId, GARY, SWIFT); // charmander 45, raticate 72

            await replace(battleId, ASH, GRASS);
            const swapOut = await attack(battleId, GARY, SWIFT);
            // The switch happens before the attack, so bulbasaur takes the hit
            assert.deepEqual(swapOut.body.events.map((e) => e.action), ['switch', 'attack']);
            assert.equal(swapOut.body.events[1].details.defender.name, 'bulbasaur');

            await replace(battleId, ASH, ATTACKER);
            const swapBack = await potion(battleId, GARY);
            assert.equal(swapBack.status, 200);

            // Gary can't see ash's bench, so look from ash's side
            const battle = await getBattle(battleId, ASH);
            assert.equal(battle.players[ASH].activePokemonId, ATTACKER);
            assert.equal(pokemonIn(battle, ASH, ATTACKER).currentHp, 45);
            assert.equal(pokemonIn(battle, ASH, GRASS).currentHp, 45);
        });

        it('ends the battle when a player\'s last pokemon faints', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER], [GRASS], { [GARY]: [{ name: 'potion', quantity: 2 }] });
            await potion(battleId, GARY);
            await attack(battleId, ASH, EMBER); // 109 damage, bulbasaur at 16
            await potion(battleId, GARY);
            const res = await attack(battleId, ASH, EMBER); // healed to 36, then 109 damage

            assert.equal(res.body.battle.status, 'finished');
            assert.equal(res.body.battle.winnerId, ASH);
            assert.equal(res.body.battle.endReason, 'fainted');
            assert.equal(res.body.battle.turn, 2);

            assert.equal((await attack(battleId, ASH, EMBER)).status, 409);
        });

        it('rejects a move the active pokemon does not know with 400', async () => {
            const battleId = await start([ATTACKER], [GRASS]);
            const res = await attack(battleId, ASH, SURF);
            assert.equal(res.status, 400);
            assert.match(res.body.error, /does not know surf/);
        });

        it('accepts a move name as moveId', async () => {
            const battleId = await start([ATTACKER], [GRASS]);
            const res = await attack(battleId, ASH, 'ember');
            assert.equal(res.status, 202); // waiting on the other player
        });

        for (const [label, moveId] of [['a missing', undefined], ['a decimal', 52.5]]) {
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
            assert.equal((await attack(battleId, BROCK, EMBER)).status, 403);
        });
    });

    describe('PP', () => {
        // Skips the turns it would take to use a move up
        const setPp = async (battleId, playerId, id, pp) => {
            pokemonIn(await getStoredBattle(battleId), playerId, id).pp = pp;
        };

        it('uses one PP each time a move is tried, hit or miss', async (t) => {
            miss(t);
            const battleId = await start([ATTACKER], [FAST]);
            await attack(battleId, ASH, FIRE_BLAST); // misses
            const res = await attack(battleId, GARY, SWIFT);
            assert.deepEqual(pokemonIn(res.body.battle, ASH, ATTACKER).pp, { 'fire-blast': 24 });
            assert.deepEqual(pokemonIn(res.body.battle, GARY, FAST).pp, { swift: 24 });
        });

        it('refuses a move with no PP left', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER], [FAST]);
            await setPp(battleId, ASH, ATTACKER, { ember: 0 });
            const res = await attack(battleId, ASH, EMBER);
            assert.equal(res.status, 400);
            assert.match(res.body.error, /no PP left/);
        });

        it('only allows struggle once every move is out of PP', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER], [FAST]);
            assert.equal((await attack(battleId, ASH, 'struggle')).status, 400);

            await setPp(battleId, ASH, ATTACKER, { ember: 0, 'fire-blast': 0, swift: 0, flamethrower: 0 });
            assert.equal((await attack(battleId, ASH, 'struggle')).status, 202);
            const res = await attack(battleId, GARY, SWIFT);
            const struggle = res.body.events.find((e) => e.playerId === ASH);
            assert.equal(struggle.details.move.name, 'struggle');
            assert.ok(struggle.details.recoil > 0);
        });

        it('makes the computer pick moves with PP left, then struggle', async (t) => {
            hit(t);
            const battleId = await create({ playerIds: [ASH], opponent: 'computer' });
            await fillTeam(battleId, ASH, [ATTACKER]);
            await act(battleId, 'start', { playerId: ASH });
            // The computer's bulbasaur only knows swift
            await setPp(battleId, COMPUTER, GRASS, { swift: 0 });
            const res = await attack(battleId, ASH, EMBER);
            assert.equal(res.status, 200);
            assert.equal(res.body.events.find((e) => e.playerId === COMPUTER).details.move.name, 'struggle');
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
            await attack(battleId, GARY, SWIFT); // raticate 72

            await attack(battleId, ASH, EMBER);
            const res = await potion(battleId, GARY);
            const [heal, ashHit] = res.body.events;
            assert.equal(heal.action, 'item');
            assert.equal(heal.details.healed, 20);
            // healed to 92 before ember hit it for 54
            assert.equal(ashHit.details.defender.currentHp, 38);
            assert.deepEqual(res.body.battle.players[GARY].items, [{ name: 'potion', quantity: 1 }]);
        });

        it('heals nothing at full hp', async () => {
            const battleId = await start([STATUS_ATTACKER], [FAST], { [GARY]: [{ name: 'super-potion', quantity: 1 }] });
            await attack(battleId, ASH, PROTECT);
            const res = await act(battleId, 'use-item', { playerId: GARY, itemName: 'super-potion' });
            assert.equal(res.body.events[0].details.healed, 0);
            assert.equal(res.body.events[0].details.currentHp, 125);
        });

        it('rejects an item the player has run out of with 400', async () => {
            const battleId = await start([ATTACKER], [GRASS], { [GARY]: [{ name: 'potion', quantity: 0 }] });
            assert.equal((await potion(battleId, GARY)).status, 400);
            assert.equal((await potion(battleId, ASH)).status, 400);
        });
    });

    describe('POST /battle/:id/leave', () => {
        it('cancels a battle that has not started, with no winner', async () => {
            const battleId = await create({ playerIds: [ASH, GARY] });
            const res = await act(battleId, 'leave', { playerId: ASH });
            assert.equal(res.status, 200);
            assert.equal(res.body.status, 'finished');
            assert.equal(res.body.winnerId, null);
            assert.equal(res.body.endReason, 'cancelled');
        });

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

    // With Math.random pinned to 0 the computer picks the lowest free ids
    // (bulbasaur, then ivysaur) and always uses swift.
    describe('against the computer', () => {
        const startVsComputer = async (team) => {
            const battleId = await create({ playerIds: [ASH], opponent: 'computer' });
            await fillTeam(battleId, ASH, team);
            return { battleId, res: await act(battleId, 'start', { playerId: ASH }) };
        };

        it('picks a same-size team without the player\'s species', async (t) => {
            hit(t);
            const { battleId, res } = await startVsComputer([ATTACKER, WATER]);
            assert.equal(res.status, 200);
            assert.equal(res.body.players[COMPUTER].isComputer, true);
            assert.equal(res.body.players[COMPUTER].activePokemonId, GRASS);
            // Its bench is hidden from the player, so check the stored battle
            const computer = (await getStoredBattle(battleId)).players[COMPUTER];
            assert.deepEqual(computer.team.map((p) => [p.id, p.currentHp]), [[GRASS, 125], [IVYSAUR, 125]]);
        });

        it('acts as soon as the player does', async (t) => {
            hit(t);
            const { battleId } = await startVsComputer([ATTACKER]);
            const res = await attack(battleId, ASH, SWIFT);
            assert.equal(res.status, 200);
            assert.deepEqual(res.body.events.map((e) => e.playerId).sort(), [ASH, COMPUTER].sort());
            assert.equal(res.body.events.find((e) => e.playerId === COMPUTER).details.move.name, 'swift');
            assert.equal(res.body.battle.turn, 2);
        });

        it('replaces its own fainted pokemon', async (t) => {
            hit(t);
            const { battleId } = await startVsComputer([ATTACKER, WATER]);
            await attack(battleId, ASH, EMBER); // 109 damage to bulbasaur
            const res = await attack(battleId, ASH, EMBER);

            const last = res.body.events.at(-1);
            assert.equal(last.playerId, COMPUTER);
            assert.equal(last.action, 'switch');
            assert.equal(res.body.battle.players[COMPUTER].activePokemonId, IVYSAUR);
            assert.equal(res.body.battle.players[COMPUTER].mustSwitch, false);
            assert.equal(res.body.battle.status, 'active');
        });

        it('does not let anyone act as the computer', async (t) => {
            hit(t);
            const { battleId } = await startVsComputer([ATTACKER]);
            assert.equal((await attack(battleId, COMPUTER, SWIFT)).status, 403);
        });

        it('returns 502 and stays waiting when its team cannot be fetched', async (t) => {
            miss(t); // picks an id that PokeAPI isn't mocked for
            const { battleId, res } = await startVsComputer([ATTACKER]);
            assert.equal(res.status, 502);
            assert.equal((await getBattle(battleId)).status, 'waiting');
        });
    });

    // Ash attacks while Gary drinks a potion at full hp, so only one attack happens.
    describe('attack reports', () => {
        const attackReport = async (defenderId, moveId, attackerId = ATTACKER) => {
            const battleId = await start([attackerId], [defenderId], { [GARY]: [{ name: 'potion', quantity: 1 }] });
            await potion(battleId, GARY);
            const res = await attack(battleId, ASH, moveId);
            assert.equal(res.status, 200);
            return res.body.events.find((e) => e.action === 'attack').details;
        };

        const assertResult = (report, { damageDealt, effectiveness, outcome }) => {
            assert.equal(report.damageDealt, damageDealt);
            assert.equal(report.effectiveness, effectiveness);
            assert.equal(report.outcome, outcome);
            assert.equal(report.doesDamage, damageDealt > 0);
        };

        it('returns a full report of the attack', async (t) => {
            hit(t);
            const report = await attackReport(GRASS, EMBER);
            assert.deepEqual(report, {
                damageDealt: 109,
                outcome: 'hit',
                doesDamage: true,
                message: "charmander used ember. It's super effective! bulbasaur took 109 damage.",
                attacker: { id: ATTACKER, name: 'charmander', types: ['fire'], currentHp: 125, maxHp: 125, status: null },
                defender: { id: GRASS, name: 'bulbasaur', types: ['grass'], currentHp: 16, maxHp: 125, status: null },
                defenderFainted: false,
                move: {
                    id: EMBER, name: 'ember', type: 'fire', power: 40, accuracy: 100, damageClass: 'physical', priority: 0,
                },
                accuracyCheck: { hitChance: 100, roll: 0, hit: true },
                effectiveness: 'double',
                typeMultiplier: 2,
                stab: true,
                critical: false,
                damageRoll: 0.85,
                endured: false,
                statusApplied: null,
                recoil: 0,
                drained: 0,
                crashDamage: 0,
            });
        });

        it('deals normal damage when the type has no modifier', async (t) => {
            hit(t);
            const report = await attackReport(NORMAL, EMBER);
            assertResult(report, { damageDealt: 54, effectiveness: 'normal', outcome: 'hit' });
            assert.equal(report.message, 'charmander used ember. rattata took 54 damage.');
            assert.equal(report.defender.currentHp, 71);
        });

        it('deals half damage against a resistant type', async (t) => {
            hit(t);
            const report = await attackReport(WATER, EMBER);
            assertResult(report, { damageDealt: 27, effectiveness: 'half', outcome: 'hit' });
            assert.match(report.message, /not very effective/);
        });

        it('counts every type of a dual-type defender', async (t) => {
            hit(t);
            const weak = await attackReport(ROCK_WATER, EMBER);
            assertResult(weak, { damageDealt: 13, effectiveness: 'quarter', outcome: 'hit' });
            assert.equal(weak.typeMultiplier, 0.25);
        });

        it('leaves a pokemon at 1 HP the first time a hit would knock it out from full hp', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER], [BUG_GRASS], { [GARY]: [{ name: 'potion', quantity: 2 }] });
            await potion(battleId, GARY);
            const first = (await attack(battleId, ASH, EMBER)).body.events[1].details;
            assertResult(first, { damageDealt: 124, effectiveness: 'quadruple', outcome: 'hit' });
            assert.equal(first.typeMultiplier, 4);
            assert.equal(first.endured, true);
            assert.equal(first.defender.currentHp, 1);
            assert.equal(first.message, "charmander used ember. It's super effective! paras took 124 damage. paras endured the hit!");

            // Only once per battle, even after healing back up
            await potion(battleId, GARY);
            const second = (await attack(battleId, ASH, EMBER)).body.events[1].details;
            assert.equal(second.endured, false);
            assert.equal(second.defenderFainted, true);
        });

        it('always gets some damage through a high defense', async (t) => {
            hit(t);
            const report = await attackReport(WALL, EMBER);
            assertResult(report, { damageDealt: 9, effectiveness: 'half', outcome: 'hit' });
            const tank = await attackReport(WATER_TANK, EMBER);
            assertResult(tank, { damageDealt: 14, effectiveness: 'half', outcome: 'hit' });
        });

        it('deals no damage against an immune type', async (t) => {
            hit(t);
            const report = await attackReport(GHOST, SWIFT);
            assertResult(report, { damageDealt: 0, effectiveness: 'none', outcome: 'no-effect' });
            assert.equal(report.message, 'charmander used swift. It has no effect on gastly.');
            assert.equal(report.damageRoll, null);
        });

        it('uses the move accuracy to decide a miss', async (t) => {
            miss(t);
            const report = await attackReport(GRASS, FIRE_BLAST);
            assertResult(report, { damageDealt: 0, effectiveness: 'double', outcome: 'miss' });
            assert.deepEqual(report.accuracyCheck, { hitChance: 85, roll: 99, hit: false });
            assert.equal(report.damageRoll, null);
            assert.equal(report.message, 'charmander used fire-blast, but it missed.');
        });

        it('never misses with a move that has no accuracy, and can land a critical hit', async (t) => {
            miss(t);
            const report = await attackReport(NORMAL, SWIFT);
            assertResult(report, { damageDealt: 94, effectiveness: 'normal', outcome: 'hit' });
            assert.deepEqual(report.accuracyCheck, { hitChance: null, roll: null, hit: true });
            assert.equal(report.critical, true);
            assert.equal(report.damageRoll, 1);
            // charmander isn't normal type, so no STAB
            assert.equal(report.stab, false);
            assert.equal(report.message, 'charmander used swift. A critical hit! rattata took 94 damage.');
        });

        it('uses special attack and special defense for special moves, and can burn', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER], [NORMAL], { [GARY]: [{ name: 'potion', quantity: 1 }] });
            await potion(battleId, GARY);
            const res = await attack(battleId, ASH, FLAMETHROWER);
            const report = res.body.events[1].details;
            assertResult(report, { damageDealt: 52, effectiveness: 'normal', outcome: 'hit' });
            assert.equal(report.move.damageClass, 'special');
            assert.equal(report.statusApplied, 'burn');
            assert.match(report.message, /rattata was burned!$/);

            // The burn hurts at the end of the turn: 1/16 of 125
            const residual = res.body.events[2];
            assert.equal(residual.action, 'residual');
            assert.equal(residual.playerId, GARY);
            assert.deepEqual(
                { status: residual.details.status, damage: residual.details.damage, currentHp: residual.details.currentHp },
                { status: 'burn', damage: 7, currentHp: 66 },
            );
        });

        it('hurts the attacker with recoil', async (t) => {
            hit(t);
            const report = await attackReport(NORMAL, DOUBLE_EDGE, PHYSICAL_ATTACKER);
            assertResult(report, { damageDealt: 106, effectiveness: 'normal', outcome: 'hit' });
            assert.equal(report.recoil, 34); // 33% of 106
            assert.equal(report.attacker.currentHp, 91);
            assert.match(report.message, /charizard is hit with recoil!$/);
        });

        it('heals the attacker with a draining move', async (t) => {
            hit(t);
            const battleId = await start([PHYSICAL_ATTACKER], [NORMAL], { [GARY]: [{ name: 'potion', quantity: 1 }] });
            await setHp(battleId, ASH, PHYSICAL_ATTACKER, 25);
            await potion(battleId, GARY);
            const report = (await attack(battleId, ASH, GIGA_DRAIN)).body.events[1].details;
            assertResult(report, { damageDealt: 29, effectiveness: 'normal', outcome: 'hit' });
            assert.equal(report.drained, 14); // half of 29
            assert.equal(report.attacker.currentHp, 39);
            assert.match(report.message, /rattata had its energy drained!$/);
        });

        it('hurts the attacker when a crash move misses', async (t) => {
            miss(t);
            const report = await attackReport(NORMAL, HIGH_JUMP_KICK, PHYSICAL_ATTACKER);
            assertResult(report, { damageDealt: 0, effectiveness: 'double', outcome: 'miss' });
            assert.equal(report.crashDamage, 62);
            assert.equal(report.attacker.currentHp, 63);
            assert.equal(report.message, 'charizard used high-jump-kick, but it missed. charizard kept going and crashed!');
        });

        it('fails a status move on a pokemon that is immune or already has a status', async (t) => {
            hit(t);
            const fire = await attackReport(ATTACKER, WILL_O_WISP, STATUS_ATTACKER);
            assert.equal(fire.outcome, 'failed');
            assert.equal(fire.message, 'charmeleon used will-o-wisp. But nothing happened.');

            const battleId = await start([STATUS_ATTACKER], [NORMAL], { [GARY]: [{ name: 'potion', quantity: 2 }] });
            await potion(battleId, GARY);
            const burned = (await attack(battleId, ASH, WILL_O_WISP)).body.events[1].details;
            assert.equal(burned.outcome, 'status');
            assert.equal(burned.statusApplied, 'burn');
            assert.equal(burned.doesDamage, false);
            await potion(battleId, GARY);
            const again = (await attack(battleId, ASH, TOXIC)).body.events[1].details;
            assert.equal(again.outcome, 'failed');
        });
    });

    describe('protect, endure and status over several turns', () => {
        it('blocks an attack with protect, but a second protect in a row can fail', async (t) => {
            const random = hit(t);
            const battleId = await start([ATTACKER], [FAST]);
            await attack(battleId, ASH, EMBER);
            const first = await attack(battleId, GARY, PROTECT);
            const [guard, blocked] = first.body.events.map((e) => e.details);
            assert.equal(guard.outcome, 'protect');
            assert.equal(blocked.outcome, 'protected');
            assert.equal(blocked.damageDealt, 0);
            assert.equal(blocked.message, 'charmander used ember, but raticate protected itself.');

            random.mock.mockImplementation(() => 0.99); // the 1/3 chance to protect again fails
            await attack(battleId, ASH, SWIFT);
            const second = await attack(battleId, GARY, PROTECT);
            const [failed, landed] = second.body.events.map((e) => e.details);
            assert.equal(failed.outcome, 'failed');
            assert.equal(landed.outcome, 'hit');
        });

        it('lets protect go first even when slower', async (t) => {
            hit(t);
            const battleId = await start([STATUS_ATTACKER], [FAST]);
            await attack(battleId, ASH, PROTECT);
            const res = await attack(battleId, GARY, SWIFT);
            assert.deepEqual(res.body.events.map((e) => e.details.outcome), ['protect', 'protected']);
        });

        it('survives a knockout hit at 1 HP with endure', async (t) => {
            hit(t);
            const battleId = await start([ATTACKER], [FAST]);
            await setHp(battleId, GARY, FAST, 72); // below full, so only endure can save it
            await attack(battleId, ASH, FIRE_BLAST);
            const res = await attack(battleId, GARY, ENDURE);
            const [braced, hit145] = res.body.events.map((e) => e.details);
            assert.equal(braced.outcome, 'endure');
            assert.equal(hit145.endured, true);
            assert.equal(hit145.damageDealt, 71);
            assert.equal(hit145.defender.currentHp, 1);
            assert.match(hit145.message, /raticate endured the hit!$/);
        });

        it('halves the physical damage of a burned pokemon and burns it every turn', async (t) => {
            hit(t);
            const battleId = await start([STATUS_ATTACKER], [FAST]);
            await attack(battleId, ASH, WILL_O_WISP);
            await attack(battleId, GARY, SWIFT); // raticate is faster, so its swift lands before the burn

            await attack(battleId, ASH, PROTECT);
            await attack(battleId, GARY, PROTECT);
            await setHp(battleId, ASH, STATUS_ATTACKER, 125);
            await attack(battleId, ASH, EMBER);
            const res = await attack(battleId, GARY, SWIFT);
            const swift = res.body.events.find((e) => e.playerId === GARY).details;
            assert.equal(swift.damageDealt, 40); // 80 without the burn
            assert.equal(swift.attacker.status, 'burn');
            const residual = res.body.events.at(-1);
            assert.equal(residual.action, 'residual');
            assert.equal(residual.details.damage, 7);
        });

        it('makes toxic hurt more every turn', async (t) => {
            hit(t);
            const battleId = await start([STATUS_ATTACKER], [FAST]);
            await attack(battleId, ASH, TOXIC);
            const first = await attack(battleId, GARY, SWIFT);
            await attack(battleId, ASH, PROTECT);
            const second = await attack(battleId, GARY, SWIFT);

            const residuals = [first, second].map((res) => res.body.events.at(-1).details);
            assert.deepEqual(residuals.map((r) => [r.status, r.damage]), [['toxic', 7], ['toxic', 15]]);
            assert.equal(residuals[1].currentHp, 125 - 7 - 15);
        });

        it('makes a player replace a pokemon that fainted from its status', async (t) => {
            hit(t);
            const battleId = await start([STATUS_ATTACKER], [FAST, WATER]);
            await setHp(battleId, GARY, FAST, 5);
            await attack(battleId, ASH, WILL_O_WISP);
            const res = await attack(battleId, GARY, SWIFT);

            const residual = res.body.events.at(-1).details;
            assert.equal(residual.fainted, true);
            assert.match(residual.message, /raticate is hurt by its burn and took 5 damage. raticate fainted!/);
            assert.equal(res.body.battle.players[GARY].mustSwitch, true);
            assert.equal(res.body.battle.status, 'active');
        });

        it('makes a player replace a pokemon that fainted from its own recoil', async (t) => {
            hit(t);
            const battleId = await start([PHYSICAL_ATTACKER, GRASS], [NORMAL], { [GARY]: [{ name: 'potion', quantity: 1 }] });
            await setHp(battleId, ASH, PHYSICAL_ATTACKER, 10);
            await potion(battleId, GARY);
            const res = await attack(battleId, ASH, DOUBLE_EDGE);
            assert.match(res.body.events[1].details.message, /charizard fainted!$/);
            assert.equal(res.body.battle.players[ASH].mustSwitch, true);
        });

        it('lets the attacker win when recoil knocks it out on the winning hit', async (t) => {
            hit(t);
            const battleId = await start([PHYSICAL_ATTACKER], [NORMAL], { [GARY]: [{ name: 'potion', quantity: 1 }] });
            await setHp(battleId, ASH, PHYSICAL_ATTACKER, 10);
            await setHp(battleId, GARY, NORMAL, 30);
            await potion(battleId, GARY); // rattata back to 50
            const res = await attack(battleId, ASH, DOUBLE_EDGE);
            const report = res.body.events[1].details;
            assert.equal(report.defenderFainted, true);
            assert.equal(report.attacker.currentHp, 0);
            assert.equal(res.body.battle.status, 'finished');
            assert.equal(res.body.battle.winnerId, ASH);
        });

        it('has no winner when both last pokemon faint to status at once', async (t) => {
            hit(t);
            const battleId = await start([STATUS_ATTACKER], [FAST]);
            const stored = await getStoredBattle(battleId);
            for (const playerId of [ASH, GARY]) {
                Object.assign(stored.players[playerId].team[0], { status: 'poison', currentHp: 3 });
            }
            await attack(battleId, ASH, PROTECT);
            const res = await attack(battleId, GARY, PROTECT);
            assert.deepEqual(res.body.events.filter((e) => e.action === 'residual').map((e) => e.details.fainted), [true, true]);
            assert.equal(res.body.battle.status, 'finished');
            assert.equal(res.body.battle.winnerId, null);
            assert.equal(res.body.battle.endReason, 'fainted');
        });
    });
});
