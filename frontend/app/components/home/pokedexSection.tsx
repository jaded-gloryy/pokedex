import { Link } from "react-router";
import PokemonCard from "~/components/pokemonCard";
import type { pokemon } from "~/types";

type pokedexSectionProps = {
    // What matches the search, or the whole pokedex when there's no search
    results: pokemon[] | null;
    total: number | null;
    search: string;
    onSearch: (text: string) => void;
    teamIds: number[];
    teamFull: boolean;
    onToggle: (pokemon: pokemon) => void;
    busy?: boolean;
    encounterHref: string;
}

// Every pokemon the player has caught, searchable by name. Clicking one adds it to or
// takes it off the team.
const PokedexSection = ({ results, total, search, onSearch, teamIds, teamFull, onToggle, busy, encounterHref }: pokedexSectionProps) => (
    <section aria-labelledby="pokedex-h" className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-1">
                <h2 id="pokedex-h" className="m-0 font-pixel text-3xl font-bold text-cream">
                    Pokédex{total !== null ? ` (${total})` : ""}
                </h2>
                <p className="m-0 font-mono text-xs uppercase tracking-[0.1em] text-muted">
                    {teamFull ? "Your team is full · take one off to add another" : "Click a Pokémon to add it to your team"}
                </p>
            </div>
            <div className="flex w-full max-w-xs flex-col gap-1">
                <label htmlFor="pokedex-search" className="font-mono text-xs uppercase tracking-[0.1em] text-muted">
                    Search by name
                </label>
                <input
                    id="pokedex-search"
                    type="search"
                    value={search}
                    onChange={(e) => onSearch(e.target.value)}
                    className="min-h-11 rounded-xl border-2 border-line bg-bark px-4 font-mono text-cream outline-none focus:border-gold"
                />
            </div>
        </div>

        {total === 0 && (
            <p className="m-0 font-mono text-sm text-muted">
                No Pokémon yet. <Link to={encounterHref} className="text-gold">Find one in the wild.</Link>
            </p>
        )}
        {total !== 0 && results?.length === 0 && (
            <p className="m-0 font-mono text-sm text-muted">No Pokémon match “{search.trim()}”.</p>
        )}

        <ul className="m-0 grid list-none grid-cols-1 gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {results?.map((pokemon) => {
                const onTeam = teamIds.includes(pokemon.id);
                return (
                    <li key={pokemon.id}>
                        <PokemonCard
                            pokemon={pokemon}
                            selected={onTeam}
                            onClick={() => onToggle(pokemon)}
                            disabled={busy || (!onTeam && teamFull)}
                            detail={onTeam ? "On your team" : undefined}
                        />
                    </li>
                );
            })}
        </ul>
    </section>
);

export default PokedexSection;
