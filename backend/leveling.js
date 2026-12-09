// Levels, experience and level-up moves. Pure functions, so they can be tested on their own.

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 100;
export const MAX_MOVES = 4;

// A catch with no level given. Every pokemon fought at level 50 before levels existed,
// so this keeps older clients and saved pokedexes as strong as they were.
export const DEFAULT_LEVEL = 50;
export const STARTER_LEVEL = 5;

// When PokeAPI doesn't say, e.g. in tests or if the species lookup fails.
export const DEFAULT_GROWTH_RATE = 'medium';
export const DEFAULT_BASE_EXPERIENCE = 64;

export const isValidLevel = (level) => Number.isInteger(level) && level >= MIN_LEVEL && level <= MAX_LEVEL;

export const clampLevel = (level) => Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.round(level)));

// Total experience needed to reach `level`, by PokeAPI growth rate name.
// The formulas are the main series ones; every curve starts at 0 at level 1.
const erratic = (n) => {
    if (n <= 50) return (n ** 3 * (100 - n)) / 50;
    if (n <= 68) return (n ** 3 * (150 - n)) / 100;
    if (n <= 98) return (n ** 3 * Math.floor((1911 - 10 * n) / 3)) / 500;
    return (n ** 3 * (160 - n)) / 100;
};
const fluctuating = (n) => {
    if (n <= 15) return (n ** 3 * (Math.floor((n + 1) / 3) + 24)) / 50;
    if (n <= 36) return (n ** 3 * (n + 14)) / 50;
    return (n ** 3 * (Math.floor(n / 2) + 32)) / 50;
};
const GROWTH_RATES = {
    fast: (n) => (4 * n ** 3) / 5,
    medium: (n) => n ** 3,
    'medium-slow': (n) => (6 / 5) * n ** 3 - 15 * n ** 2 + 100 * n - 140,
    slow: (n) => (5 * n ** 3) / 4,
    'slow-then-very-fast': erratic,
    'fast-then-very-slow': fluctuating,
};

export const xpForLevel = (level, growthRate = DEFAULT_GROWTH_RATE) => {
    if (level <= MIN_LEVEL) return 0;
    const curve = GROWTH_RATES[growthRate] ?? GROWTH_RATES[DEFAULT_GROWTH_RATE];
    return Math.max(0, Math.floor(curve(Math.min(level, MAX_LEVEL))));
};

// The highest level `xp` reaches.
export const levelForXp = (xp, growthRate = DEFAULT_GROWTH_RATE) => {
    let level = MIN_LEVEL;
    while (level < MAX_LEVEL && xp >= xpForLevel(level + 1, growthRate)) level += 1;
    return level;
};

// Saved pokemon from before levels existed have 0 xp at level 50, so xp never counts below its level.
export const effectiveXp = (pokemon) => Math.max(pokemon.xp ?? 0, xpForLevel(pokemon.level ?? STARTER_LEVEL, pokemon.growthRate));

// Experience for knocking out `foe` in a trainer battle (1.5x), before it's shared:
// base experience * level / 7, as in the games.
export const xpYield = (foe) =>
    Math.max(1, Math.floor((1.5 * (foe.baseExperience ?? DEFAULT_BASE_EXPERIENCE) * (foe.level ?? STARTER_LEVEL)) / 7));

// PokeAPI lists level-up moves per game version. A move counts from the lowest level any
// version teaches it, and level 0 (learned on evolving) counts as level 1.
// Returns [{ name, level }] sorted by level, then name.
export const levelUpMovesFromApi = (apiMoves = []) =>
    apiMoves
        .map((m) => {
            const levels = (m.version_group_details ?? [])
                .filter((d) => d.move_learn_method?.name === 'level-up')
                .map((d) => Math.max(MIN_LEVEL, d.level_learned_at ?? MIN_LEVEL));
            return levels.length ? { name: m.move.name, level: Math.min(...levels) } : null;
        })
        .filter(Boolean)
        .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

// Level-up moves reached by `level`.
export const movesReached = (levelUpMoves = [], level) => levelUpMoves.filter((m) => m.level <= level);

// What a new catch knows: its 4 most recent level-up moves, as in the games. A species with
// no level-up data (old cache rows, tests) falls back to the first 4 moves it can learn.
export const startingMoves = (species, level) => {
    const reached = movesReached(species.levelUpMoves ?? [], level);
    if (reached.length === 0) return species.moves.slice(0, MAX_MOVES).map((m) => m.name);
    return reached.slice(-MAX_MOVES).map((m) => m.name);
};

// Level-up moves the pokemon has reached but doesn't know.
export const learnableMoves = (pokemon) => {
    const known = new Set(pokemon.learnedMoves.map((m) => m.name));
    return movesReached(pokemon.levelUpMoves ?? [], pokemon.level).filter((m) => !known.has(m.name));
};

// Adds `gained` xp to a pokemon. Moves reached on the way fill empty move slots on their own;
// the rest are offered as newMoves to learn later. Doesn't change `pokemon`.
export const gainXp = (pokemon, gained) => {
    const growthRate = pokemon.growthRate ?? DEFAULT_GROWTH_RATE;
    const previousLevel = pokemon.level ?? STARTER_LEVEL;
    const xp = Math.min(effectiveXp(pokemon) + gained, xpForLevel(MAX_LEVEL, growthRate));
    const level = Math.max(previousLevel, levelForXp(xp, growthRate));

    const known = pokemon.learnedMoves.map((m) => m.name);
    const reachedNow = (pokemon.levelUpMoves ?? [])
        .filter((m) => m.level > previousLevel && m.level <= level && !known.includes(m.name))
        .map((m) => m.name);
    const learned = reachedNow.slice(0, Math.max(0, MAX_MOVES - known.length));
    return {
        pokemonId: pokemon.id,
        name: pokemon.name,
        gained,
        previousLevel,
        level,
        xp,
        learnedMoves: [...known, ...learned],
        learned,
        newMoves: reachedNow.filter((name) => !learned.includes(name)),
    };
};
