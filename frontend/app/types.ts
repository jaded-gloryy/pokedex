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
    hp: number;
    type: string;
    abilities: string[];
    moves: move[],
    learnedMoves: move[],
    height: number;
    weight: number;
    baseExperience: number;
}