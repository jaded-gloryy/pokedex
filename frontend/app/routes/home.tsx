import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { getPokedex } from "~/api";
import FramedPanel from "~/components/framedPanel";
import PillAction from "~/components/pillAction";
import PokemonSprite from "~/components/pokemonSprite";
import Screen from "~/components/screen";
import { GAME_TITLE } from "~/config";
import { forgetStoredPlayer, useRoutePlayer } from "~/hooks/usePlayer";
import type { pokemon } from "~/types";

export function meta() {
    return [{ title: GAME_TITLE }];
}

// A trainer's home: start a battle or an encounter, and see the pokemon they've caught.
export default function Home() {
    const { playerId, player } = useRoutePlayer();
    const navigate = useNavigate();
    const [pokedex, setPokedex] = useState<pokemon[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        getPokedex()
            .then(setPokedex)
            .catch((err) => setError(err instanceof Error ? err.message : "Couldn't load your Pokémon."));
    }, []);

    const signOut = () => {
        forgetStoredPlayer();
        navigate("/");
    };

    // The newest catch is the one on display
    const featured = pokedex?.at(-1);

    return (
        <Screen wide>
            <section
                aria-label="Welcome"
                className="flex flex-wrap items-center justify-between gap-12 rounded-[28px] border border-line bg-bark p-8 shadow-[0_30px_80px_rgba(0,0,0,0.5)] sm:p-14"
            >
                <div className="flex flex-[1_1_420px] flex-col gap-5">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-gold">
                            Trainer {player?.name ?? "…"}
                        </span>
                        <button
                            type="button"
                            onClick={signOut}
                            className="min-h-11 font-mono text-xs uppercase tracking-[0.1em] text-muted underline-offset-4 hover:text-cream hover:underline"
                        >
                            Sign out
                        </button>
                    </div>
                    <h1 className="m-0 font-pixel text-5xl leading-none font-bold tracking-wide text-cream sm:text-7xl">{GAME_TITLE}</h1>
                    <p className="m-0 max-w-[440px] font-mono text-sm leading-relaxed uppercase tracking-[0.06em] text-muted">
                        Battle computer trainers. Catch wild Pokémon. Build your team.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-4">
                        <PillAction to={`/${playerId}/battle`} icon="arrows">Start battle</PillAction>
                        <PillAction to={`/${playerId}/encounter`} icon="search" variant="outline">Wild encounter</PillAction>
                    </div>
                </div>

                <FramedPanel gems className="flex w-[300px] flex-none flex-col items-center gap-4 px-7 pt-8 pb-7">
                    <div className="flex size-[220px] items-center justify-center bg-parchment">
                        {featured ? (
                            <PokemonSprite name={featured.name} imageUrl={featured.imageUrl} size="lg" />
                        ) : (
                            <span className="px-6 text-center font-mono text-xs text-sepia">Your newest catch shows up here</span>
                        )}
                    </div>
                    <span className="font-pixel text-2xl font-bold uppercase tracking-[0.12em] text-umber">
                        {featured?.name ?? "???"}
                    </span>
                </FramedPanel>
            </section>

            <section aria-labelledby="team-h" className="flex flex-col gap-5">
                <h2 id="team-h" className="m-0 font-pixel text-3xl font-bold text-cream">
                    Your Pokémon{pokedex ? ` (${pokedex.length})` : ""}
                </h2>
                {error && <p role="alert" className="m-0 font-mono text-sm text-[#e8836a]">{error}</p>}
                {pokedex?.length === 0 && (
                    <p className="m-0 font-mono text-sm text-muted">
                        No Pokémon yet. <Link to={`/${playerId}/encounter`} className="text-gold">Find one in the wild.</Link>
                    </p>
                )}
                <ul className="m-0 grid list-none grid-cols-1 gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
                    {pokedex?.map((pokemon) => (
                        <li
                            key={pokemon.id}
                            className="flex items-center gap-4 rounded border-4 border-brick bg-sand p-4 shadow-[inset_0_0_0_2px_var(--color-sand),inset_0_0_0_3px_var(--color-umber)]"
                        >
                            <div className="shrink-0 bg-parchment">
                                <PokemonSprite name={pokemon.name} imageUrl={pokemon.imageUrl} size="sm" />
                            </div>
                            <div className="flex flex-col gap-1">
                                <span className="font-pixel text-xl font-bold uppercase text-umber">{pokemon.name}</span>
                                <span className="font-mono text-xs text-sepia">{pokemon.types.map((t) => t.name).join(" / ")}</span>
                            </div>
                        </li>
                    ))}
                </ul>
            </section>
        </Screen>
    );
}
