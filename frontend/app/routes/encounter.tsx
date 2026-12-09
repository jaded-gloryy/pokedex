import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { ApiError, catchPokemon, getWildPokemon } from "~/api";
import FramedPanel from "~/components/framedPanel";
import PageHeader from "~/components/pageHeader";
import PillAction from "~/components/pillAction";
import PokemonSprite from "~/components/pokemonSprite";
import Screen from "~/components/screen";
import { useRoutePlayer } from "~/hooks/usePlayer";
import type { pokemon } from "~/types";

export function meta() {
    return [{ title: "Wild encounter" }];
}

const STARTING_BALLS = 5;
// The chance one Poké Ball catches the pokemon. Rolled here for now; the server just
// adds whatever is caught to the pokedex.
const CATCH_CHANCE = 0.4;

type phase =
    | { kind: "searching" }
    | { kind: "none-left" }   // every pokemon is already caught
    | { kind: "appeared"; message: string }
    | { kind: "caught" }
    | { kind: "fled" };   // out of Poké Balls

// Meet a random pokemon the trainer hasn't caught, and try to catch it.
export default function Encounter() {
    const { playerId } = useRoutePlayer();
    const home = `/${playerId}`;
    const [wild, setWild] = useState<pokemon | null>(null);
    const [phase, setPhase] = useState<phase>({ kind: "searching" });
    const [balls, setBalls] = useState(STARTING_BALLS);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const search = useCallback(async () => {
        setPhase({ kind: "searching" });
        setWild(null);
        setBalls(STARTING_BALLS);
        setError(null);
        try {
            setWild(await getWildPokemon(playerId));
            setPhase({ kind: "appeared", message: "Throw a Poké Ball to try to catch it." });
        } catch (err) {
            if (err instanceof ApiError && err.status === 409) {
                setPhase({ kind: "none-left" });
                return;
            }
            setError(err instanceof Error ? err.message : "Couldn't find a wild Pokémon.");
        }
    }, [playerId]);

    useEffect(() => {
        search();
    }, [search]);

    const throwBall = async () => {
        if (!wild || balls === 0) return;
        setBusy(true);
        setError(null);
        const left = balls - 1;
        setBalls(left);
        try {
            if (Math.random() < CATCH_CHANCE) {
                await catchPokemon(playerId, wild.id, wild.level);
                setPhase({ kind: "caught" });
            } else if (left === 0) {
                setPhase({ kind: "fled" });
            } else {
                setPhase({ kind: "appeared", message: "Oh no! It broke free." });
            }
        } catch (err) {
            // The ball wasn't wasted if saving the catch failed
            setBalls(balls);
            setError(err instanceof Error ? err.message : "Couldn't catch it. Try again.");
        } finally {
            setBusy(false);
        }
    };

    const message =
        phase.kind === "appeared" ? phase.message
        : phase.kind === "caught" ? `Gotcha! ${wild?.name} was caught!`
        : phase.kind === "fled" ? `Out of Poké Balls. ${wild?.name} got away!`
        : null;

    return (
        <Screen>
            <PageHeader title="Wild encounter" back={{ label: "Home", to: home }} aside={`Poké Balls × ${balls}`} />

            <FramedPanel gems label="Encounter" className="flex flex-col items-center gap-5 px-8 py-12 text-center">
                {phase.kind === "searching" && !error && (
                    <p className="m-0 font-pixel text-2xl text-umber">Searching the tall grass…</p>
                )}

                {phase.kind === "none-left" && (
                    <>
                        <h2 className="m-0 font-pixel text-4xl font-bold text-umber">You caught them all!</h2>
                        <p className="m-0 font-mono text-sm text-sepia">There are no wild Pokémon left to find.</p>
                        <PillAction to={home} icon="arrows">Home</PillAction>
                    </>
                )}

                {wild && phase.kind !== "searching" && phase.kind !== "none-left" && (
                    <>
                        <h2 className="m-0 font-pixel text-3xl font-bold text-umber sm:text-4xl">
                            A wild <span className="uppercase">{wild.name}</span> appeared!
                            {wild.level !== undefined && <span className="ml-3 font-mono text-lg text-sepia">Lv {wild.level}</span>}
                        </h2>
                        <PokemonSprite
                            name={wild.name}
                            imageUrl={wild.imageUrl}
                            size="lg"
                            platform
                            fainted={phase.kind === "fled"}
                        />
                        <span className="font-mono text-sm uppercase tracking-[0.1em] text-sepia">
                            {wild.types.map((t) => t.name).join(" / ")}
                        </span>
                        <p aria-live="polite" className="m-0 min-w-[320px] rounded-2xl bg-bark px-7 py-4 font-pixel text-xl text-cream">
                            {message}
                        </p>

                        <div className="flex flex-wrap justify-center gap-4">
                            {phase.kind === "appeared" ? (
                                <>
                                    <PillAction onClick={throwBall} disabled={busy} icon="arrows">Throw Poké Ball</PillAction>
                                    <RunLink to={home}>Run</RunLink>
                                </>
                            ) : (
                                <>
                                    <PillAction onClick={search} icon="search">Find another</PillAction>
                                    <RunLink to={home}>Home</RunLink>
                                </>
                            )}
                        </div>
                    </>
                )}

                {error && (
                    <div className="flex flex-col items-center gap-3">
                        <p role="alert" className="m-0 font-mono text-sm text-[#8a3320]">{error}</p>
                        {!wild && <PillAction onClick={search} icon="search">Try again</PillAction>}
                    </div>
                )}
            </FramedPanel>
        </Screen>
    );
}

const RunLink = ({ to, children }: { to: string; children: string }) => (
    <Link
        to={to}
        className="inline-flex min-h-16 items-center rounded-full border-2 border-umber px-8 font-mono text-sm font-medium uppercase tracking-[0.1em] text-umber no-underline"
    >
        {children}
    </Link>
);
