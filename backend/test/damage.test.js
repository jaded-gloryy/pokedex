import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    RESIDUAL,
    calculateDamage,
    canBeStatused,
    moveStatus,
    rollCritical,
    rollDamage,
    toBattleStats,
} from '../controllers/damage.js';
import { getEffectiveness } from '../controllers/moveController.js';
import { fireTypeApi, normalTypeApi } from './fixtures.js';

const baseStats = { hp: 50, attack: 120, defense: 40, specialAttack: 50, specialDefense: 50, speed: 50 };
const battler = (types, overrides = {}) => ({
    types: types.map((name) => ({ name })),
    battleStats: toBattleStats(baseStats),
    status: null,
    ...overrides,
});
const move = (type, power, damageClass = 'physical') => ({ name: 'test-move', type: { name: type }, power, damageClass });

describe('damage', () => {
    describe('toBattleStats', () => {
        it('turns base stats into level 50 stats', () => {
            assert.deepEqual(toBattleStats(baseStats), {
                hp: 125, attack: 140, defense: 60, specialAttack: 70, specialDefense: 70, speed: 70,
            });
        });

        it('matches a real pokemon: bulbasaur', () => {
            const stats = toBattleStats({ hp: 45, attack: 49, defense: 49, specialAttack: 65, specialDefense: 65, speed: 45 });
            assert.deepEqual(stats, { hp: 120, attack: 69, defense: 69, specialAttack: 85, specialDefense: 85, speed: 65 });
        });
    });

    describe('calculateDamage', () => {
        const fire = battler(['fire']);
        const normal = battler(['normal']);
        const damage = (overrides) => calculateDamage({ attacker: fire, defender: normal, move: move('fire', 40), multiplier: 1, roll: 1, ...overrides });

        it('uses move power and attack against defense', () => {
            // floor(floor(22 * 40 * 140 / 60) / 50) + 2 = 43, x1.5 STAB
            assert.equal(damage(), 64);
            assert.equal(damage({ move: move('fire', 80) }), 126);
        });

        it('only gives STAB when the move shares a type with the attacker', () => {
            assert.equal(damage({ move: move('normal', 40) }), 43);
        });

        it('applies type effectiveness, crits and the damage roll', () => {
            assert.equal(damage({ multiplier: 2 }), 129);
            assert.equal(damage({ multiplier: 0.5 }), 32);
            assert.equal(damage({ critical: true }), 96);
            assert.equal(damage({ roll: 0.85 }), 54);
        });

        it('uses the special stats for special moves', () => {
            const specialist = battler(['fire'], { battleStats: { ...fire.battleStats, specialAttack: 140 } });
            assert.equal(damage({ attacker: specialist, move: move('fire', 40, 'special') }), 55);
            assert.equal(damage({ move: move('fire', 40, 'special') }), 28);
        });

        it('halves physical damage from a burned attacker, but not special', () => {
            const burned = { ...fire, status: 'burn' };
            assert.equal(damage({ attacker: burned }), 32);
            assert.equal(damage({ attacker: burned, move: move('fire', 40, 'special') }), 28);
        });

        it('deals at least 1 damage unless the defender is immune', () => {
            const wall = battler(['rock'], { battleStats: { ...normal.battleStats, defense: 999 } });
            assert.equal(damage({ defender: wall, multiplier: 0.25, roll: 0.85 }), 1);
            assert.equal(damage({ multiplier: 0 }), 0);
        });
    });

    describe('getEffectiveness', () => {
        const effectiveness = (relations, ...types) => getEffectiveness(battler(types), relations.damage_relations);

        it('multiplies across both of the defender types', () => {
            assert.deepEqual(effectiveness(fireTypeApi, 'bug', 'grass'), { multiplier: 4, effectiveness: 'quadruple' });
            assert.deepEqual(effectiveness(fireTypeApi, 'rock', 'water'), { multiplier: 0.25, effectiveness: 'quarter' });
            assert.deepEqual(effectiveness(fireTypeApi, 'grass', 'water'), { multiplier: 1, effectiveness: 'normal' });
        });

        it('lets one immune type cancel everything', () => {
            assert.deepEqual(effectiveness(normalTypeApi, 'ghost', 'rock'), { multiplier: 0, effectiveness: 'none' });
            assert.deepEqual(effectiveness(normalTypeApi, 'rock', 'ghost'), { multiplier: 0, effectiveness: 'none' });
        });
    });

    describe('rolls', () => {
        it('crits more often at higher crit stages', (t) => {
            const random = t.mock.method(Math, 'random', () => 0.9);
            assert.equal(rollCritical(0), false); // needs 23/24
            assert.equal(rollCritical(1), true); // needs 7/8
            random.mock.mockImplementation(() => 0);
            assert.equal(rollCritical(2), false);
            assert.equal(rollCritical(3), true); // always
        });

        it('rolls damage between 0.85 and 1.00', (t) => {
            const random = t.mock.method(Math, 'random', () => 0);
            assert.equal(rollDamage(), 0.85);
            random.mock.mockImplementation(() => 0.9999);
            assert.equal(rollDamage(), 1);
        });
    });

    describe('status', () => {
        it('reads the status a move gives', () => {
            assert.equal(moveStatus({ name: 'will-o-wisp', meta: { ailment: 'burn' } }), 'burn');
            assert.equal(moveStatus({ name: 'toxic', meta: { ailment: 'poison' } }), 'toxic');
            assert.equal(moveStatus({ name: 'thunder-wave', meta: { ailment: 'paralysis' } }), null);
            assert.equal(moveStatus({ name: 'tackle', meta: { ailment: null } }), null);
        });

        it('protects types that are immune and pokemon that already have a status', () => {
            assert.equal(canBeStatused(battler(['fire']), 'burn'), false);
            assert.equal(canBeStatused(battler(['electric', 'steel']), 'toxic'), false);
            assert.equal(canBeStatused(battler(['normal'], { status: 'poison' }), 'burn'), false);
            assert.equal(canBeStatused(battler(['normal']), 'burn'), true);
        });

        it('deals residual damage as a share of max hp', () => {
            assert.equal(RESIDUAL.burn(125), 7);
            assert.equal(RESIDUAL.poison(125), 15);
            assert.deepEqual([1, 2, 3].map((n) => RESIDUAL.toxic(125, n)), [7, 15, 23]);
            assert.equal(RESIDUAL.burn(10), 1);
        });
    });
});
