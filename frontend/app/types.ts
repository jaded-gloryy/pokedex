export type namedResource = { name: string; url: string };

export type move = namedResource & {
    accuracy?: number;
    effectChance?: number;
    power?: number;
    pp?: number;
    type?: string;
    damageClass?: string | null;   // physical, special or status
}

export type stats = {
    hp: number;
    attack: number;
    defense: number;
    specialAttack: number;
    specialDefense: number;
    speed: number;
}

// A move the species learns by leveling up, at the level it's reached.
export type levelUpMove = { name: string; level: number };

// A pokemon in the pokedex, as GET /pokemon returns it. A wild pokemon from
// GET /pokemon/wild has the species fields and the level it was met at.
export type pokemon = {
    id: number;
    name: string;
    imageUrl: string | null;
    stats: stats;
    types: namedResource[];
    moves: namedResource[];
    learnedMoves: move[];
    level: number;
    levelUpMoves?: levelUpMove[] | null;   // null for species cached before levels existed
    xp?: number;            // total experience
    levelXp?: number;       // total experience at the start of this level
    nextLevelXp?: number | null;   // total experience for the next level; null at 100
    learnableMoves?: levelUpMove[];   // level-up moves reached but not known
}

export type player = {
    id: string;
    name: string;
    team: number[];   // saved team, pokemon ids from their pokedex, leader first
    createdAt: string;
}

export type pokemonStatus = 'burn' | 'poison' | 'toxic' | null;

// A pokemon on a battle team, at its pokedex level.
export type battlePokemon = pokemon & {
    battleStats: stats;
    maxHp: number;
    currentHp: number;
    fainted: boolean;
    status: pokemonStatus;
    pp?: { [moveName: string]: number };   // PP left for moves used so far; others have full PP
    backImageUrl?: string | null;   // seen from behind, for the player's side; derived from imageUrl if missing
}

// One side of a battle as the server shows it to the viewer. The opponent's team
// only holds their active pokemon until the battle ends.
export type hand = {
    playerId: string;
    isComputer: boolean;
    team: battlePokemon[];
    activePokemonId: number | null;
    mustSwitch: boolean;
    items?: { name: string; quantity: number }[];
    teamSize: number;
    remaining: number;
}

export type battleEvent = {
    turn: number;
    playerId: string;
    action: 'attack' | 'switch' | 'item' | 'pass' | 'residual' | 'forfeit';
    details: { message?: string; [key: string]: unknown };
}

// What one pokemon earned in a battle. `learned` moves filled empty slots on their own;
// `newMoves` were reached but didn't fit, and can be learned from its page.
export type xpGain = {
    pokemonId: number;
    name: string;
    gained: number;
    previousLevel: number;
    level: number;
    xp: number;
    learned: string[];
    newMoves: string[];
}

// A battle as GET /battle/:id?playerId= returns it.
export type battle = {
    id: string;
    status: 'waiting' | 'active' | 'finished';   // 'waiting' while teams are picked
    turn: number;
    players: { [playerId: string]: hand };
    submitted: string[];   // players who have chosen this turn's action
    winnerId: string | null;   // null if both sides faint at once or the battle was cancelled
    endReason: 'fainted' | 'forfeit' | 'cancelled' | null;
    log: battleEvent[];
    xpGains?: { [playerId: string]: xpGain[] };   // once the battle is over
    createdAt: string;
    updatedAt: string;
}

// What attacking or switching returns once the turn resolves.
export type turnResult = { events: battleEvent[]; battle: battle };
