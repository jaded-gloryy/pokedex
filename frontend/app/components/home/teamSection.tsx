import PokemonCard from "~/components/pokemonCard";
import type { pokemon } from "~/types";

export const MAX_TEAM_SIZE = 6;

type teamSectionProps = {
    team: pokemon[] | null;
    onRemove: (pokemon: pokemon) => void;
    busy?: boolean;
}

// The saved team, leader first, with empty slots up to 6. Clicking a member takes it off.
const TeamSection = ({ team, onRemove, busy }: teamSectionProps) => {
    const empty = Math.max(0, MAX_TEAM_SIZE - (team?.length ?? 0));
    return (
        <section aria-labelledby="team-h" className="flex flex-col gap-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 id="team-h" className="m-0 font-pixel text-3xl font-bold text-cream">Your team</h2>
                <p className="m-0 font-mono text-xs uppercase tracking-[0.1em] text-muted">
                    {team ? `${team.length} / ${MAX_TEAM_SIZE}` : "…"} · click a Pokémon to take it off
                </p>
            </div>
            <ul className="m-0 grid list-none grid-cols-1 gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
                {team?.map((pokemon, i) => (
                    <li key={pokemon.id}>
                        <PokemonCard
                            pokemon={pokemon}
                            onClick={() => onRemove(pokemon)}
                            disabled={busy}
                            detail={i === 0 ? "Leads your team" : pokemon.types.map((t) => t.name).join(" / ")}
                        />
                    </li>
                ))}
                {team &&
                    Array.from({ length: empty }, (_, i) => (
                        <li
                            key={`empty-${i}`}
                            className="flex min-h-[104px] items-center justify-center rounded border-2 border-dashed border-line font-mono text-xs uppercase tracking-[0.1em] text-muted"
                        >
                            Empty slot
                        </li>
                    ))}
            </ul>
        </section>
    );
};

export default TeamSection;
