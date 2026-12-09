import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, call, mockPokeApi, addPlayer } from './helpers.js';
import { pokemonApi, tackleApi, normalTypeApi } from './fixtures.js';
import {
    gainXp,
    learnableMoves,
    levelForXp,
    levelUpMovesFromApi,
    startingMoves,
    xpForLevel,
    xpYield,
} from '../leveling.js';
import { toBattleStats } from '../controllers/damage.js';
import { wildLevel } from '../controllers/pokemonController.js';

// A PokeAPI move entry learned by leveling up, at `levels` in different game versions.
const levelUp = (name, ...levels) => ({
    move: { name, url: `https://pokeapi.co/api/v2/move/${name}/` },
    version_group_details: levels.map((level) => ({
        level_learned_at: level,
        move_learn_method: { name: 'level-up' },
    })),
});
const machine = (name) => ({
    move: { name, url: `https://pokeapi.co/api/v2/move/${name}/` },
    version_group_details: [{ level_learned_at: 0, move_learn_method: { name: 'machine' } }],
});

// Learns tackle at 1, growl at 3, ember at 7, scratch at 10, smokescreen at 13 and
// flamethrower at 30. Mega-punch is TM only.
const learnset = [
    levelUp('ember', 7, 9),
    levelUp('tackle', 1),
    levelUp('growl', 3, 1),
    levelUp('scratch', 10),
    levelUp('smokescreen', 13),
    levelUp('flamethrower', 30),
    machine('mega-punch'),
];

const withLearnset = (api, moves, extra = {}) => ({
    ...api,
    moves,
    base_experience: 62,
    species: { url: `https://pokeapi.co/api/v2/pokemon-species/${api.id}/` },
    ...extra,
});

describe('leveling', () => {
    describe('experience curves', () => {
        it('starts every curve at 0 xp for level 1', () => {
            for (const rate of ['fast', 'medium', 'medium-slow', 'slow', 'slow-then-very-fast', 'fast-then-very-slow']) {
                assert.equal(xpForLevel(1, rate), 0, rate);
            }
        });

        it('matches the games at level 100', () => {
            assert.equal(xpForLevel(100, 'fast'), 800000);
            assert.equal(xpForLevel(100, 'medium'), 1000000);
            assert.equal(xpForLevel(100, 'medium-slow'), 1059860);
            assert.equal(xpForLevel(100, 'slow'), 1250000);
            assert.equal(xpForLevel(100, 'slow-then-very-fast'), 600000);
            assert.equal(xpForLevel(100, 'fast-then-very-slow'), 1640000);
        });

        it('turns xp back into a level', () => {
            assert.equal(levelForXp(0), 1);
            assert.equal(levelForXp(124), 4);
            assert.equal(levelForXp(125), 5);
            assert.equal(levelForXp(5_000_000), 100);
            assert.equal(levelForXp(xpForLevel(37, 'slow'), 'slow'), 37);
        });

        it('uses the medium curve for an unknown growth rate', () => {
            assert.equal(xpForLevel(10, 'made-up'), 1000);
        });
    });

    it('scales battle stats with level', () => {
        const base = { hp: 50, attack: 50, defense: 50, specialAttack: 50, specialDefense: 50, speed: 50 };
        assert.equal(toBattleStats(base).hp, 125);
        assert.equal(toBattleStats(base, 100).hp, 241);
        assert.equal(toBattleStats(base, 5).attack, 11);
    });

    it('gives trainer battle xp for a fainted foe', () => {
        assert.equal(xpYield({ baseExperience: 64, level: 10 }), 137);
        assert.equal(xpYield({ level: 50 }), 685); // base experience defaults to 64
    });

    describe('level-up moves', () => {
        const levelUpMoves = levelUpMovesFromApi(learnset);

        it('reads the lowest level each move is taught at, leaving out other methods', () => {
            assert.deepEqual(levelUpMoves, [
                { name: 'growl', level: 1 },
                { name: 'tackle', level: 1 },
                { name: 'ember', level: 7 },
                { name: 'scratch', level: 10 },
                { name: 'smokescreen', level: 13 },
                { name: 'flamethrower', level: 30 },
            ]);
        });

        it('counts moves learned on evolving (level 0) as level 1', () => {
            assert.deepEqual(levelUpMovesFromApi([levelUp('ember', 0)]), [{ name: 'ember', level: 1 }]);
        });

        it('starts a catch with its 4 most recent moves', () => {
            const species = { moves: [], levelUpMoves };
            assert.deepEqual(startingMoves(species, 5), ['growl', 'tackle']);
            assert.deepEqual(startingMoves(species, 20), ['tackle', 'ember', 'scratch', 'smokescreen']);
        });

        it('falls back to the first 4 moves without level-up data', () => {
            const species = { moves: ['a', 'b', 'c', 'd', 'e'].map((name) => ({ name })), levelUpMoves: [] };
            assert.deepEqual(startingMoves(species, 5), ['a', 'b', 'c', 'd']);
        });

        it('lists reached moves the pokemon does not know', () => {
            const pokemon = { level: 12, levelUpMoves, learnedMoves: [{ name: 'tackle' }, { name: 'ember' }] };
            assert.deepEqual(learnableMoves(pokemon).map((m) => m.name), ['growl', 'scratch']);
        });
    });

    describe('gaining xp', () => {
        const levelUpMoves = levelUpMovesFromApi(learnset);

        it('levels up and learns new moves into free slots', () => {
            const pokemon = { id: 4, name: 'charmander', level: 6, xp: 216, levelUpMoves, learnedMoves: [{ name: 'tackle' }, { name: 'growl' }] };
            const gain = gainXp(pokemon, 1000 - 216);
            assert.equal(gain.level, 10);
            assert.equal(gain.xp, 1000);
            assert.deepEqual(gain.learned, ['ember', 'scratch']);
            assert.deepEqual(gain.learnedMoves, ['tackle', 'growl', 'ember', 'scratch']);
            assert.deepEqual(gain.newMoves, []);
        });

        it('offers moves that do not fit instead of learning them', () => {
            const known = ['tackle', 'growl', 'ember', 'mega-punch'].map((name) => ({ name }));
            const gain = gainXp({ id: 4, name: 'charmander', level: 9, xp: 729, levelUpMoves, learnedMoves: known }, 1000);
            assert.deepEqual(gain.learned, []);
            assert.deepEqual(gain.newMoves, ['scratch']);
        });

        it('stops at level 100', () => {
            const gain = gainXp({ id: 4, name: 'x', level: 99, xp: xpForLevel(99), learnedMoves: [] }, 10_000_000);
            assert.equal(gain.level, 100);
            assert.equal(gain.xp, 1_000_000);
        });

        it('counts xp from the level for pokemon saved before levels existed', () => {
            const gain = gainXp({ id: 4, name: 'x', level: 50, xp: 0, learnedMoves: [] }, 10);
            assert.equal(gain.xp, 125010);
            assert.equal(gain.level, 50);
        });
    });
});

const ASH = '00000000-0000-0000-0000-00000000a501';
const GARY = '00000000-0000-0000-0000-00000000ca01';
const CHARMANDER = 4;
const RATTATA = 19;

describe('levels in the pokedex and battles', () => {
    let server;
    let api;

    before(async () => {
        api = mockPokeApi({
            [`/api/v2/pokemon/${CHARMANDER}`]: withLearnset(
                pokemonApi(CHARMANDER, 'charmander', 'fire', { attack: 200, speed: 200 }),
                learnset,
            ),
            [`/api/v2/pokemon-species/${CHARMANDER}`]: { growth_rate: { name: 'medium' } },
            // A weak foe, slower and with little attack
            [`/api/v2/pokemon/${RATTATA}`]: withLearnset(
                pokemonApi(RATTATA, 'rattata', 'normal', { hp: 1, attack: 5, defense: 5, speed: 5 }),
                [levelUp('tackle', 1)],
                { base_experience: 64 },
            ),
            [`/api/v2/pokemon-species/${RATTATA}`]: null,
            '/api/v2/move/tackle': tackleApi,
            '/api/v2/type/1': normalTypeApi,
        });
        server = await startServer();
        await addPlayer('ash-leveling', ASH);
        await addPlayer('gary-leveling', GARY);
    });

    after(async () => {
        await server.close();
        api.restore();
    });

    const catchAt = (playerId, id, level) =>
        call(server.baseUrl, 'POST', `/players/${playerId}/pokemon`, level === undefined ? { id } : { id, level });

    it('catches at the level given, with xp and moves to match', async () => {
        const res = await catchAt(ASH, CHARMANDER, 5);
        assert.equal(res.status, 201);
        assert.equal(res.body.level, 5);
        assert.equal(res.body.xp, 125);
        assert.equal(res.body.levelXp, 125);
        assert.equal(res.body.nextLevelXp, 216);
        assert.equal(res.body.growthRate, 'medium');
        assert.equal(res.body.baseExperience, 62);
        assert.deepEqual(res.body.learnedMoves.map((m) => m.name), ['growl', 'tackle']);
        assert.deepEqual(res.body.learnableMoves, []);
    });

    it('rejects a level outside 1 to 100', async () => {
        for (const level of [0, 101, 2.5, '7']) {
            const res = await catchAt(GARY, CHARMANDER, level);
            assert.equal(res.status, 400, `level ${JSON.stringify(level)}`);
        }
    });

    it('meets wild pokemon near the level of the team', async () => {
        // Gary has no pokemon yet, so they're at the starter level
        assert.equal(await wildLevel(GARY), 5);
        // Ash's only pokemon is level 5: 3 below to 1 above, but never under 2
        const random = Math.random;
        try {
            Math.random = () => 0;
            assert.equal(await wildLevel(ASH), 2);
            Math.random = () => 0.99;
            assert.equal(await wildLevel(ASH), 6);
        } finally {
            Math.random = random;
        }
    });

    describe('learning and forgetting moves', () => {
        const movesPath = `/players/${ASH}/pokemon/${CHARMANDER}/moves`;

        it('forgets a move', async () => {
            const res = await call(server.baseUrl, 'DELETE', `${movesPath}/growl`);
            assert.equal(res.status, 200);
            assert.deepEqual(res.body.learnedMoves.map((m) => m.name), ['tackle']);
            assert.deepEqual(res.body.learnableMoves, [{ name: 'growl', level: 1 }]);
        });

        it('keeps the last move', async () => {
            const res = await call(server.baseUrl, 'DELETE', `${movesPath}/tackle`);
            assert.equal(res.status, 409);
        });

        it('refuses to forget a move it does not know', async () => {
            const res = await call(server.baseUrl, 'DELETE', `${movesPath}/ember`);
            assert.equal(res.status, 404);
        });

        it('learns a reached level-up move', async () => {
            const res = await call(server.baseUrl, 'POST', movesPath, { learn: 'growl' });
            assert.equal(res.status, 200);
            assert.deepEqual(res.body.learnedMoves.map((m) => m.name), ['tackle', 'growl']);
        });

        it('refuses moves it has not reached, cannot learn by level, or already knows', async () => {
            assert.match((await call(server.baseUrl, 'POST', movesPath, { learn: 'ember' })).body.error, /at level 7/);
            assert.match((await call(server.baseUrl, 'POST', movesPath, { learn: 'mega-punch' })).body.error, /leveling up/);
            assert.equal((await call(server.baseUrl, 'POST', movesPath, { learn: 'tackle' })).status, 409);
            assert.equal((await call(server.baseUrl, 'POST', movesPath, { learn: 'Not A Move' })).status, 400);
        });

        it('swaps a move out with forget', async () => {
            const res = await call(server.baseUrl, 'POST', movesPath, { learn: 'growl', forget: 'tackle' });
            assert.equal(res.status, 409); // already knows growl
            const swap = await call(server.baseUrl, 'POST', movesPath, { learn: 'tackle', forget: 'nope' });
            assert.equal(swap.status, 409); // already knows tackle too
        });

        it('404s for a pokemon not in the pokedex', async () => {
            const res = await call(server.baseUrl, 'POST', `/players/${ASH}/pokemon/${RATTATA}/moves`, { learn: 'tackle' });
            assert.equal(res.status, 404);
        });
    });

    describe('xp from battles', () => {
        let random;
        before(() => {
            random = Math.random;
            // Every move hits, nothing crits
            Math.random = () => 0.5;
        });
        after(() => {
            Math.random = random;
        });

        // Both tackle until the battle ends. It takes a few hits, and the first knockout hit at full HP leaves 1 HP (sturdy).
        const fightToFinish = async (id) => {
            for (let i = 0; i < 5; i++) {
                await call(server.baseUrl, 'POST', `/battle/${id}/attack`, { playerId: GARY, moveId: 'tackle' });
                const turn = await call(server.baseUrl, 'POST', `/battle/${id}/attack`, { playerId: ASH, moveId: 'tackle' });
                if (turn.body.battle?.status !== 'active') return turn;
            }
            throw new Error('The battle did not end');
        };

        it('levels up the winner and learns the move it reached', async () => {
            // Ash's charmander is level 5 and knows tackle and growl. Gary's rattata is level 10.
            assert.equal((await catchAt(GARY, RATTATA, 10)).status, 201);

            const created = await call(server.baseUrl, 'POST', '/battle', { playerIds: [ASH, GARY] });
            const id = created.body.id;
            await call(server.baseUrl, 'POST', `/battle/${id}/team`, { playerId: ASH, pokemonId: CHARMANDER });
            await call(server.baseUrl, 'POST', `/battle/${id}/team`, { playerId: GARY, pokemonId: RATTATA });
            const started = await call(server.baseUrl, 'POST', `/battle/${id}/start`, { playerId: ASH });
            assert.equal(started.body.players[ASH].team[0].level, 5);
            assert.equal(started.body.players[ASH].team[0].maxHp, 21);

            const turn = await fightToFinish(id);
            assert.equal(turn.status, 200);
            assert.equal(turn.body.battle.status, 'finished');
            assert.equal(turn.body.battle.winnerId, ASH);

            // 1.5 * 64 * 10 / 7 = 137 xp: 125 + 137 = 262, which is level 6 (216)
            assert.deepEqual(turn.body.battle.xpGains[ASH], [{
                pokemonId: CHARMANDER,
                name: 'charmander',
                gained: 137,
                previousLevel: 5,
                level: 6,
                xp: 262,
                learnedMoves: ['tackle', 'growl'],
                learned: [],
                newMoves: [],
            }]);
            assert.deepEqual(turn.body.battle.xpGains[GARY], []);

            const saved = await call(server.baseUrl, 'GET', `/players/${ASH}/pokemon/${CHARMANDER}`);
            assert.equal(saved.body.level, 6);
            assert.equal(saved.body.xp, 262);
            assert.equal(turn.body.battle.xpSaved, undefined);
        });

        it('learns a move reached on level up when there is room', async () => {
            // Level 6 to 7 (343 xp) needs 81 more: one more win
            const created = await call(server.baseUrl, 'POST', '/battle', { playerIds: [ASH, GARY] });
            const id = created.body.id;
            await call(server.baseUrl, 'POST', `/battle/${id}/team`, { playerId: ASH, pokemonId: CHARMANDER });
            await call(server.baseUrl, 'POST', `/battle/${id}/team`, { playerId: GARY, pokemonId: RATTATA });
            await call(server.baseUrl, 'POST', `/battle/${id}/start`, { playerId: ASH });
            const turn = await fightToFinish(id);

            const [gain] = turn.body.battle.xpGains[ASH];
            assert.equal(gain.level, 7);
            assert.deepEqual(gain.learned, ['ember']);

            const saved = await call(server.baseUrl, 'GET', `/players/${ASH}/pokemon/${CHARMANDER}`);
            assert.deepEqual(saved.body.learnedMoves.map((m) => m.name), ['tackle', 'growl', 'ember']);
        });
    });
});
