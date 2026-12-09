import PokemonCard from "~/components/pokemonCard";
import type { battlePokemon } from "~/types";

type switchPromptProps = {
    team: battlePokemon[];
    onSelect: (pokemon: battlePokemon) => void;
    disabled?: boolean;
    // The pokemon already out, which can't be picked
    activeId?: number | null;
    title?: string;
}

// Picks the pokemon to send out: after a faint, or as this turn's action.
const SwitchPrompt = ({ team, onSelect, disabled, activeId, title = "Choose your next Pokémon" }: switchPromptProps) => (
    <div className="flex flex-col gap-3">
        <h2 className="m-0 font-pixel text-lg text-cream">{title}</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {team.map((pokemon) => (
                <PokemonCard
                    key={pokemon.id}
                    pokemon={pokemon}
                    onClick={() => onSelect(pokemon)}
                    disabled={disabled || pokemon.fainted || pokemon.id === activeId}
                    detail={
                        pokemon.fainted ? "Fainted"
                        : pokemon.id === activeId ? "In battle"
                        : `HP ${pokemon.currentHp} / ${pokemon.maxHp}`
                    }
                />
            ))}
        </div>
    </div>
);

export default SwitchPrompt;
