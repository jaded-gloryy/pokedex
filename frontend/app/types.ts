export type move = {
    name: string;
    url: string;
    accuracy?: number;
    effectChance?: number;
    power?: number;
    pp?: number;
    type?: string;
}


export type pokemon = {
    name: string;
    imageUrl: string;
    stats: {
        hp: number;
        attack: number;
        defense: number;
        specialAttack: number;
        specialDefense: number;
        speed: number;
    }
    type: [{ name: string, url: string }];
    abilities: string[];
    moves: move[],
    learnedMoves: move[],
    height: number;
    weight: number;
    baseExperience: number;
}


export type battle = {
    id: string;
    status: 'waiting' | 'active' | 'finished',  // 'waiting' while teams are picked
    turn: Number;
    players: { [playerId : string]: { hand: pokemon[] } };
    pendingActions: { [playerId: string]: {action: string} }, 
    winnerId: string | null,
    endReason: 'fainted' | 'forfeit' | 'cancelled' | null,   //winnerId is null if both sides faint at once
    log: [{ turn: Number, playerId: string, action: string, details: string }],  //  action is also 'residual' for end of turn status damage
    createdAt: string,
    updatedAt: string
}