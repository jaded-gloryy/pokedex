import type { battlePokemon } from "~/types";

const POKEAPI_SPRITES = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";

// The sprite seen from behind, for the player's own pokemon. Pokedex sprites are PokeAPI's
// front_default (…/sprites/pokemon/25.png), whose back sprite is …/sprites/pokemon/back/25.png.
// Falls back to the front sprite when there's no telling.
export const backSpriteUrl = (pokemon: Pick<battlePokemon, "imageUrl" | "backImageUrl">): string | null => {
    if (pokemon.backImageUrl) return pokemon.backImageUrl;
    const match = pokemon.imageUrl?.match(/\/sprites\/pokemon\/(\d+)\.png$/);
    return match ? `${POKEAPI_SPRITES}/back/${match[1]}.png` : pokemon.imageUrl;
};
