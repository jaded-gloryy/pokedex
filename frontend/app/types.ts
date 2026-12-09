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

// A pokemon in the pokedex, as GET /pokemon returns it.
export type pokemon = {
    id: number;
    name: string;
    imageUrl: string | null;
    stats: stats;
    types: namedResource[];
    moves: namedResource[];
    learnedMoves: move[];
}

export type player = {
    id: string;
    name: string;
    team: number[];   // saved team, pokemon ids from their pokedex, leader first
    createdAt: string;
}

export type pokemonStatus = 'burn' | 'poison' | 'toxic' | null;

// A pokemon on a battle team. Every battler is level 50.
export type battlePokemon = pokemon & {
    battleStats: stats;
    maxHp: number;
    currentHp: number;
    fainted: boolean;
    status: pokemonStatus;
    pp?: { [moveName: string]: number };   // PP left for moves used so far; others have full PP
    level?: number;   // online battles can have other levels; computer battles are at 50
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
    createdAt: string;
    updatedAt: string;
}

// What attacking or switching returns once the turn resolves.
export type turnResult = { events: battleEvent[]; battle: battle };
