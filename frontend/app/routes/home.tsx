import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { addTeamMember, catchPokemon, getPokedex, getTeam, removeTeamMember } from "~/api";
import StarterPicker from "~/components/home/starterPicker";
import PokedexSection from "~/components/home/pokedexSection";
import TeamSection, { MAX_TEAM_SIZE } from "~/components/home/teamSection";
import FramedPanel from "~/components/framedPanel";
import PillAction from "~/components/pillAction";
import PokemonSprite from "~/components/pokemonSprite";
import Screen from "~/components/screen";
import { GAME_TITLE } from "~/config";
import { forgetStoredPlayer, useRoutePlayer } from "~/hooks/usePlayer";
import type { pokemon } from "~/types";

// Starters begin at level 5, as in the games.
const STARTER_LEVEL = 5;

export function meta() {
    return [{ title: GAME_TITLE }];
}

// A trainer's home: start a battle or an encounter, and see the pokemon they've caught.
export default function Home() {
    const { playerId, player } = useRoutePlayer();
    const navigate = useNavigate();
    const [pokedex, setPokedex] = useState<pokemon[] | null>(null);
    const [team, setTeam] = useState<pokemon[] | null>(null);
    const [search, setSearch] = useState("");
    const [matches, setMatches] = useState<pokemon[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const showError = (err: unknown, fallback: string) => setError(err instanceof Error ? err.message : fallback);

    useEffect(() => {
        if (!playerId) return;
        Promise.all([getPokedex(playerId), getTeam(playerId)])
            .then(([dex, saved]) => {
                setPokedex(dex);
                setTeam(saved);
            })
            .catch((err) => showError(err, "Couldn't load your Pokémon."));
    }, [playerId]);

    // Searches on the server once typing pauses. An empty search shows the whole pokedex.
    useEffect(() => {
        const text = search.trim();
        if (!text) {
            setMatches(null);
            return;
        }
        let cancelled = false;
        const timer = setTimeout(() => {
            getPokedex(playerId, text)
                .then((found) => !cancelled && setMatches(found))
                .catch((err) => !cancelled && showError(err, "Couldn't search your Pokédex."));
        }, 250);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [search, playerId]);

    const teamIds = team?.map((p) => p.id) ?? [];

    const toggleTeam = async (pokemon: pokemon) => {
        setBusy(true);
        setError(null);
        try {
            setTeam(
                teamIds.includes(pokemon.id)
                    ? await removeTeamMember(playerId, pokemon.id)
                    : await addTeamMember(playerId, pokemon.id),
            );
        } catch (err) {
            showError(err, "Couldn't change your team.");
        } finally {
            setBusy(false);
        }
    };

    const signOut = () => {
        forgetStoredPlayer();
        navigate("/");
    };

    // A new trainer's first pokemon: it's caught and put at the front of the team.
    const pickStarter = async (id: number) => {
        setBusy(true);
        setError(null);
        try {
            const starter = await catchPokemon(playerId, id, STARTER_LEVEL);
            setTeam(await addTeamMember(playerId, starter.id));
            setPokedex([starter]);
        } catch (err) {
            showError(err, "Couldn't pick your starter.");
        } finally {
            setBusy(false);
        }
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
                        Battle computer trainers and friends online. Catch wild Pokémon. Build your team.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-4">
                        <PillAction to={`/${playerId}/battle`} icon="arrows">Start battle</PillAction>
                        <PillAction to={`/${playerId}/online`} icon="arrows" variant="outline">Online battle</PillAction>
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

            {error && <p role="alert" className="m-0 font-mono text-sm text-[#e8836a]">{error}</p>}

            {pokedex?.length === 0 ? (
                <StarterPicker onPick={pickStarter} busy={busy} />
            ) : (
                <TeamSection team={team} onRemove={toggleTeam} busy={busy} />
            )}

            {pokedex?.length !== 0 && <PokedexSection
                results={search.trim() ? matches : pokedex}
                total={pokedex?.length ?? null}
                search={search}
                onSearch={setSearch}
                teamIds={teamIds}
                teamFull={teamIds.length >= MAX_TEAM_SIZE}
                onToggle={toggleTeam}
                busy={busy}
                encounterHref={`/${playerId}/encounter`}
                detailsHref={(pokemon) => `/${playerId}/pokemon/${pokemon.id}`}
            />}
        </Screen>
    );
}
