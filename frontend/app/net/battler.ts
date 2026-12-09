import type { publicFighter } from "~/net/protocol";
import type { battlePokemon } from "~/types";

const noStats = { hp: 0, attack: 0, defense: 0, specialAttack: 0, specialDefense: 0, speed: 0 };

// A battle server fighter in the shape the battle components draw. Its id is its slot,
// since a team can bring the same species twice.
export const toBattler = (fighter: publicFighter, slot: number): battlePokemon => ({
    id: slot,
    name: fighter.label,
    imageUrl: fighter.sprites.front,
    backImageUrl: fighter.sprites.back,
    stats: noStats,
    battleStats: noStats,
    types: fighter.types.map((name) => ({ name, url: "" })),
    moves: [],
    learnedMoves: (fighter.moves ?? []).map((m) => ({ name: m.name, url: "", type: m.type, power: m.power, accuracy: m.accuracy })),
    maxHp: fighter.maxHp,
    currentHp: fighter.hp,
    fainted: fighter.hp <= 0,
    status: null,
    level: fighter.level,
});
