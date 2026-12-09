import { Link } from "react-router";
import PokemonCard from "~/components/pokemonCard";
import type { pokemon } from "~/types";

export const MAX_TEAM_SIZE = 6;

type teamPickerProps = {
    pokedex: pokemon[];
    teamIds: number[];
    onToggle: (pokemon: pokemon) => void;
    onStart: () => void;
    busy?: boolean;
    encounterHref: string;
}

// Before the battle: pick 1 to 6 pokemon from the pokedex. The first one picked leads.
const TeamPicker = ({ pokedex, teamIds, onToggle, onStart, busy, encounterHref }: teamPickerProps) => {
    const full = teamIds.length >= MAX_TEAM_SIZE;

    if (pokedex.length === 0) {
        return (
            <section className="flex flex-col items-center gap-4 rounded-[20px] border border-line bg-bark p-10 text-center">
                <h2 className="m-0 font-pixel text-2xl text-cream">Your pokedex is empty</h2>
                <p className="m-0 font-mono text-sm text-muted">Catch some Pokémon first, then come back to battle.</p>
                <Link to={encounterHref} className="font-mono text-sm text-gold">Find one in the wild</Link>
            </section>
        );
    }

    return (
        <section aria-labelledby="team-h" className="flex flex-col gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col gap-1">
                    <h2 id="team-h" className="m-0 font-pixel text-2xl text-cream">Pick your team</h2>
                    <p className="m-0 font-mono text-xs uppercase tracking-[0.1em] text-muted">
                        {teamIds.length} / {MAX_TEAM_SIZE} chosen · the first one leads
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onStart}
                    disabled={busy || teamIds.length === 0}
                    className="inline-flex min-h-12 items-center rounded-full bg-gold px-7 font-mono text-sm font-medium uppercase tracking-[0.1em] text-ink shadow-[0_0_24px_rgba(224,176,76,0.45)] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
                >
                    Start battle
                </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {pokedex.map((pokemon) => {
                    const position = teamIds.indexOf(pokemon.id);
                    const selected = position !== -1;
                    return (
                        <PokemonCard
                            key={pokemon.id}
                            pokemon={pokemon}
                            selected={selected}
                            onClick={() => onToggle(pokemon)}
                            disabled={busy || (!selected && full)}
                            detail={selected ? `#${position + 1} on your team` : undefined}
                        />
                    );
                })}
            </div>
        </section>
    );
};

export default TeamPicker;
