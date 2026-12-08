import PokemonCard from "~/components/pokemonCard";
import type { battlePokemon } from "~/types";

type switchPromptProps = {
    team: battlePokemon[];
    onSelect: (pokemon: battlePokemon) => void;
    disabled?: boolean;
}

// Shown in place of the moves when the player's active pokemon has fainted.
const SwitchPrompt = ({ team, onSelect, disabled }: switchPromptProps) => (
    <div className="flex flex-[1_1_420px] flex-col gap-3">
        <h2 className="m-0 font-pixel text-lg text-cream">Choose your next Pokémon</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {team.map((pokemon) => (
                <PokemonCard
                    key={pokemon.id}
                    pokemon={pokemon}
                    onClick={() => onSelect(pokemon)}
                    disabled={disabled || pokemon.fainted}
                    detail={pokemon.fainted ? "Fainted" : `HP ${pokemon.currentHp} / ${pokemon.maxHp}`}
                />
            ))}
        </div>
    </div>
);

export default SwitchPrompt;
