import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { ApiError, forgetMove, getOwnedPokemon, learnMove } from "~/api";
import FramedPanel from "~/components/framedPanel";
import PageHeader from "~/components/pageHeader";
import PokemonSprite from "~/components/pokemonSprite";
import TypeTag, { TypeTags } from "~/components/typeTag";
import Screen from "~/components/screen";
import { useMoveDetails } from "~/hooks/useMoveDetails";
import { useRoutePlayer } from "~/hooks/usePlayer";
import type { move, pokemon } from "~/types";

export function meta() {
    return [{ title: "Pokémon" }];
}

const MAX_MOVES = 4;

const moveLabel = (name: string) => name.replace(/-/g, " ");

// "40 power · 25 PP", from PokeAPI once it's loaded. The type shows as a tag beside it.
const moveFacts = (details?: move) => {
    if (!details) return "";
    const parts = [details.power ? `${details.power} power` : "status", details.pp ? `${details.pp} PP` : null];
    return parts.filter(Boolean).join(" · ");
};

// Experience through the current level, as a bar.
const XpBar = ({ pokemon }: { pokemon: pokemon }) => {
    const start = pokemon.levelXp ?? 0;
    const next = pokemon.nextLevelXp;
    const xp = pokemon.xp ?? start;
    const percentage = next ? Math.min(100, Math.max(0, ((xp - start) / (next - start)) * 100)) : 100;
    return (
        <div className="flex w-full flex-col gap-2">
            <div className="flex items-center gap-3">
                <span className="font-mono text-xs font-medium text-gold">XP</span>
                <div
                    role="progressbar"
                    aria-label="Experience to the next level"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(percentage)}
                    className="h-3 flex-1 overflow-hidden rounded-sm border-2 border-ink bg-line"
                >
                    <div className="h-full bg-[#5aa9d6] transition-[width] duration-500" style={{ width: `${percentage}%` }} />
                </div>
            </div>
            <p className="m-0 self-end font-mono text-xs text-muted">
                {next ? `${(next - xp).toLocaleString()} XP to level ${pokemon.level + 1}` : "Max level"}
            </p>
        </div>
    );
};

const actionClass =
    "inline-flex min-h-11 items-center rounded-full px-5 font-mono text-xs font-medium uppercase tracking-[0.1em] disabled:cursor-not-allowed disabled:opacity-50";

// A pokedex pokemon's level and experience, and the moves it knows, can learn and will learn.
export default function PokemonDetail() {
    const { playerId, player } = useRoutePlayer();
    const { pokemonId } = useParams();
    const id = Number(pokemonId);
    const home = `/${playerId}`;

    const [pokemon, setPokemon] = useState<pokemon | null>(null);
    const [missing, setMissing] = useState(false);
    // A move picked to learn while the pokemon already knows 4: the next click picks one to forget
    const [learning, setLearning] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!playerId || !Number.isInteger(id)) return;
        getOwnedPokemon(playerId, id)
            .then(setPokemon)
            .catch((err) => {
                if (err instanceof ApiError && (err.status === 404 || err.status === 400)) setMissing(true);
                else setError(err instanceof Error ? err.message : "Couldn't load this Pokémon.");
            });
    }, [playerId, id]);

    const known = pokemon?.learnedMoves.map((m) => m.name) ?? [];
    const learnable = pokemon?.learnableMoves ?? [];
    const upcoming = (pokemon?.levelUpMoves ?? []).filter((m) => m.level > (pokemon?.level ?? 0));
    const details = useMoveDetails([...known, ...learnable.map((m) => m.name), ...upcoming.map((m) => m.name)]);

    const change = async (work: () => Promise<pokemon>) => {
        setBusy(true);
        setError(null);
        try {
            setPokemon(await work());
            setLearning(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't change its moves.");
        } finally {
            setBusy(false);
        }
    };

    const learn = (name: string) => {
        if (known.length >= MAX_MOVES) {
            setLearning(learning === name ? null : name);
            return;
        }
        change(() => learnMove(playerId, id, name));
    };
    const forget = (name: string) =>
        change(() => (learning ? learnMove(playerId, id, learning, name) : forgetMove(playerId, id, name)));

    if (!player || (!pokemon && !missing && !error)) {
        return <Screen><p className="font-mono text-muted">Loading…</p></Screen>;
    }

    if (!pokemon) {
        return (
            <Screen>
                <PageHeader title="Pokémon" back={{ label: "Home", to: home }} />
                <p role="alert" className="m-0 font-mono text-sm text-[#e8836a]">
                    {missing ? "That Pokémon isn't in your Pokédex." : error}
                </p>
            </Screen>
        );
    }

    return (
        <Screen>
            <PageHeader title={pokemon.name} back={{ label: "Home", to: home }} aside={`Lv ${pokemon.level}`} />

            <section className="flex flex-wrap items-center gap-8 rounded-[20px] border border-line bg-bark p-8">
                <FramedPanel className="flex size-[200px] flex-none items-center justify-center bg-parchment">
                    <PokemonSprite name={pokemon.name} imageUrl={pokemon.imageUrl} size="lg" />
                </FramedPanel>
                <div className="flex flex-[1_1_280px] flex-col gap-3">
                    <h2 className="m-0 font-pixel text-4xl font-bold uppercase text-cream">{pokemon.name}</h2>
                    <div className="flex flex-wrap items-center gap-3">
                        <p className="m-0 font-mono text-sm uppercase tracking-[0.1em] text-muted">Level {pokemon.level}</p>
                        <TypeTags types={pokemon.types} />
                    </div>
                    <XpBar pokemon={pokemon} />
                    <p className="m-0 font-mono text-xs text-muted">Win battles to earn XP. Every Pokémon that faced a fainted foe shares its XP.</p>
                </div>
            </section>

            {error && <p role="alert" className="m-0 font-mono text-sm text-[#e8836a]">{error}</p>}

            <section aria-labelledby="known-h" className="flex flex-col gap-4">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <h2 id="known-h" className="m-0 font-pixel text-3xl font-bold text-cream">Moves</h2>
                    <p className="m-0 font-mono text-xs uppercase tracking-[0.1em] text-muted">
                        {learning
                            ? `Pick a move to forget for ${moveLabel(learning)}`
                            : `${known.length} / ${MAX_MOVES} · a Pokémon keeps at least one`}
                    </p>
                </div>
                <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2">
                    {known.map((name) => (
                        <li key={name} className="flex items-center justify-between gap-3 rounded-xl border-3 border-umber bg-sand px-4 py-3 text-umber">
                            <span className="flex flex-col">
                                <span className="font-pixel text-lg font-bold uppercase">{moveLabel(name)}</span>
                                <span className="flex items-center gap-2">
                                    <TypeTag type={details[name]?.type} />
                                    <span className="font-mono text-xs text-sepia">{moveFacts(details[name])}</span>
                                </span>
                            </span>
                            <button
                                type="button"
                                onClick={() => forget(name)}
                                disabled={busy || (!learning && known.length === 1)}
                                className={`${actionClass} ${learning ? "bg-gold text-ink" : "border border-umber text-umber"}`}
                            >
                                Forget
                            </button>
                        </li>
                    ))}
                </ul>
            </section>

            <section aria-labelledby="learnable-h" className="flex flex-col gap-4">
                <h2 id="learnable-h" className="m-0 font-pixel text-3xl font-bold text-cream">Can learn now</h2>
                {learnable.length === 0 ? (
                    <p className="m-0 font-mono text-sm text-muted">Nothing new right now. Level up to reach more moves.</p>
                ) : (
                    <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2">
                        {learnable.map((m) => (
                            <li
                                key={m.name}
                                className={`flex items-center justify-between gap-3 rounded-xl border border-line bg-bark px-4 py-3 ${learning === m.name ? "ring-2 ring-gold" : ""}`}
                            >
                                <span className="flex flex-col">
                                    <span className="font-pixel text-lg font-bold uppercase text-cream">{moveLabel(m.name)}</span>
                                    <span className="flex items-center gap-2">
                                        <TypeTag type={details[m.name]?.type} />
                                        <span className="font-mono text-xs text-muted">Lv {m.level}{details[m.name] ? ` · ${moveFacts(details[m.name])}` : ""}</span>
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => learn(m.name)}
                                    disabled={busy}
                                    aria-pressed={learning === m.name}
                                    className={`${actionClass} bg-gold text-ink`}
                                >
                                    {learning === m.name ? "Cancel" : "Learn"}
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {upcoming.length > 0 && (
                <section aria-labelledby="upcoming-h" className="flex flex-col gap-4">
                    <h2 id="upcoming-h" className="m-0 font-pixel text-3xl font-bold text-cream">Learns later</h2>
                    <ul className="m-0 flex list-none flex-wrap gap-3 p-0">
                        {upcoming.map((m) => (
                            <li key={m.name} className="rounded-full border border-line px-4 py-2 font-mono text-xs uppercase tracking-[0.08em] text-muted">
                                Lv {m.level} · {moveLabel(m.name)}
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </Screen>
    );
}
