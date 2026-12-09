import HpBar from "~/components/hpBar";
import PokemonSprite from "~/components/pokemonSprite";
import type { battlePokemon } from "~/types";

// Where every pokemon starts, matching the server.
const DEFAULT_LEVEL = 5;

type battlerSlotProps = {
    pokemon: battlePokemon;
    side: "player" | "opponent";
}

// One row of the battlefield: the HP card and the sprite on its platform.
// The opponent's card sits left of their sprite, the player's sits right of theirs.
const BattlerSlot = ({ pokemon, side }: battlerSlotProps) => {
    const isPlayer = side === "player";
    const card = (
        <div className="flex flex-[0_1_340px] justify-center">
            <HpBar
                name={pokemon.name}
                currentHp={pokemon.currentHp}
                maxHp={pokemon.maxHp}
                level={pokemon.level ?? DEFAULT_LEVEL}
                showNumbers={isPlayer}
                status={pokemon.status}
                types={pokemon.types}
            />
        </div>
    );
    const sprite = (
        <PokemonSprite name={pokemon.name} imageUrl={pokemon.imageUrl} platform fainted={pokemon.fainted} />
    );

    return (
        <div
            aria-label={isPlayer ? "Your Pokémon" : "Opponent's Pokémon"}
            className="flex flex-wrap items-center justify-between gap-6"
        >
            {isPlayer ? <>{sprite}{card}</> : <>{card}{sprite}</>}
        </div>
    );
};

export default BattlerSlot;
