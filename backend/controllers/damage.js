// Pure battle math. Nothing here reads or changes a battle, so it can be tested on its own.

// The level a battler fights at when it doesn't have one.
export const LEVEL = 50;

export const PROTECT_MOVES = new Set(['protect', 'detect', 'spiky-shield', 'kings-shield', 'baneful-bunker']);
export const ENDURE_MOVES = new Set(['endure']);
// The attacker hurts itself for half its max hp when one of these fails to land
export const CRASH_MOVES = new Set(['jump-kick', 'high-jump-kick', 'axe-kick', 'supercell-slam']);

// Types that can't get a status
export const STATUS_IMMUNITIES = {
    burn: ['fire'],
    poison: ['poison', 'steel'],
    toxic: ['poison', 'steel'],
};

// End of turn damage. toxicCounter starts at 1 and goes up every turn.
export const RESIDUAL = {
    burn: (maxHp) => Math.max(1, Math.floor(maxHp / 16)),
    poison: (maxHp) => Math.max(1, Math.floor(maxHp / 8)),
    toxic: (maxHp, toxicCounter) => Math.max(1, Math.floor((maxHp * toxicCounter) / 16)),
};

export const statusMessages = {
    burn: { applied: 'was burned', residual: 'is hurt by its burn' },
    poison: { applied: 'was poisoned', residual: 'is hurt by poison' },
    toxic: { applied: 'was badly poisoned', residual: 'is hurt by poison' },
};

// Base stats to battle stats at `level`, with perfect IVs and no EVs, like the games:
// hp = (2 * base + 31) * level / 100 + level + 10, others = (2 * base + 31) * level / 100 + 5
export const toBattleStats = (stats, level = LEVEL) => {
    const scale = (base) => Math.floor(((2 * base + 31) * level) / 100);
    return {
        hp: scale(stats.hp) + level + 10,
        attack: scale(stats.attack) + 5,
        defense: scale(stats.defense) + 5,
        specialAttack: scale(stats.specialAttack) + 5,
        specialDefense: scale(stats.specialDefense) + 5,
        speed: scale(stats.speed) + 5,
    };
};

// The status a move gives, or null if it's one battles don't support yet.
// PokeAPI calls toxic's ailment plain 'poison'.
export const moveStatus = (move) => {
    if (move.name === 'toxic') return 'toxic';
    return ['burn', 'poison'].includes(move.meta?.ailment) ? move.meta.ailment : null;
};

export const canBeStatused = (pokemon, status) =>
    !pokemon.status && !pokemon.types.some((t) => STATUS_IMMUNITIES[status].includes(t.name));

// Moves without a damage class but with power are treated as physical
export const isSpecial = (move) => move.damageClass === 'special';
export const isStatusMove = (move) => move.damageClass === 'status' || move.power == null;

export const hasStab = (attacker, move) => attacker.types.some((t) => t.name === move.type.name);

// Crit chance by stage: 1/24, 1/8, 1/2, then always. A high roll crits, so a low
// roll means a hit with no crit, the same as for accuracy.
const critChances = [1 / 24, 1 / 8, 1 / 2, 1];
export const rollCritical = (critRate = 0) =>
    Math.random() >= 1 - critChances[Math.min(Math.max(critRate, 0), critChances.length - 1)];

// 0.85 to 1.00 in steps of 0.01
export const rollDamage = () => (85 + Math.floor(Math.random() * 16)) / 100;

// Rolls percent chances like 30 for a 30% chance. 0 means the move always does it.
export const rollChance = (percent) => percent === 0 || Math.random() * 100 < percent;

// The main series damage formula. Stats are battle stats.
export const calculateDamage = ({ attacker, defender, move, multiplier, critical = false, roll = 1 }) => {
    if (multiplier === 0) return 0;
    const special = isSpecial(move);
    const attack = special ? attacker.battleStats.specialAttack : attacker.battleStats.attack;
    const defense = special ? defender.battleStats.specialDefense : defender.battleStats.defense;

    const level = attacker.level ?? LEVEL;
    const base = Math.floor(Math.floor((Math.floor((2 * level) / 5 + 2) * move.power * attack) / defense) / 50) + 2;
    const modifier =
        (hasStab(attacker, move) ? 1.5 : 1) *
        multiplier *
        (critical ? 1.5 : 1) *
        roll *
        // A burn halves physical damage
        (attacker.status === 'burn' && !special ? 0.5 : 1);
    return Math.max(1, Math.floor(base * modifier));
};
