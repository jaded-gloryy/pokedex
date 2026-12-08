import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import * as api from "~/api";
import { useRoutePlayer } from "~/hooks/usePlayer";
import type { battle, battleEvent, battlePokemon, hand, move, pokemon } from "~/types";
import PageHeader from "~/components/pageHeader";
import Screen from "~/components/screen";
import Battlefield from "~/components/battle/battlefield";
import BattlerSlot from "~/components/battle/battlerSlot";
import ActionPrompt from "~/components/battle/actionPrompt";
import MoveGrid from "~/components/battle/moveGrid";
import SwitchPrompt from "~/components/battle/switchPrompt";
import TeamPicker from "~/components/battle/teamPicker";
import BattleResult from "~/components/battle/battleResult";

export function meta() {
    return [{ title: "Battle!" }];
}

const activePokemon = (hand: hand | undefined): battlePokemon | undefined =>
    hand?.team.find((p) => p.id === hand.activePokemonId);

// Switch and pass messages name players by id, so they're rewritten for the viewer.
const describeEvent = (event: battleEvent, playerId: string, battle: battle): string | null => {
    const mine = event.playerId === playerId;
    if (event.action === "switch") {
        const hand = battle.players[event.playerId];
        const name = hand?.team.find((p) => p.id === event.details.to)?.name ?? "a Pokémon";
        return mine ? `You sent out ${name}!` : `The foe sent out ${name}!`;
    }
    if (event.action === "pass") return mine ? "You had nothing to do." : "The foe had nothing to do.";
    if (event.action === "forfeit") return null;
    return event.details.message ?? null;
};

export default function BattleView() {
    const { playerId, player } = useRoutePlayer();
    const home = `/${playerId}`;
    const [searchParams, setSearchParams] = useSearchParams();
    const battleId = searchParams.get("id");

    const [battle, setBattle] = useState<battle | null>(null);
    const [pokedex, setPokedex] = useState<pokemon[] | null>(null);
    const [messages, setMessages] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Runs a request, keeping the controls disabled while it's in flight.
    const run = useCallback(async (work: () => Promise<void>) => {
        setBusy(true);
        setError(null);
        try {
            await work();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Something went wrong.");
        } finally {
            setBusy(false);
        }
    }, []);

    // Loads the battle in the URL, so a refresh picks up where it left off.
    useEffect(() => {
        if (!player || !battleId) return;
        if (battle?.id === battleId) return;
        run(async () => {
            try {
                setBattle(await api.getBattle(battleId, player.id));
                setMessages([]);
            } catch (err) {
                // An old or someone else's battle: start over
                if (err instanceof api.ApiError && (err.status === 404 || err.status === 403)) {
                    setSearchParams({}, { replace: true });
                    setBattle(null);
                    return;
                }
                throw err;
            }
        });
    }, [player, battleId, battle?.id, run, setSearchParams]);

    // The pokedex is only needed while picking a team.
    useEffect(() => {
        if (battle?.status !== "waiting" || pokedex) return;
        run(async () => setPokedex(await api.getPokedex(playerId)));
    }, [battle?.status, pokedex, run, playerId]);

    const newBattle = () =>
        run(async () => {
            if (!player) return;
            let created = await api.createComputerBattle(player.id);
            // Start from the saved team; it can still be changed before the battle starts
            for (const pokemon of await api.getTeam(player.id)) {
                created = await api.addToTeam(created.id, player.id, pokemon.id);
            }
            setBattle(created);
            setMessages([]);
            setPokedex(null);
            setSearchParams({ id: created.id });
        });

    if (!player) return <Screen><p className="font-mono text-muted">Loading…</p></Screen>;

    if (!battle) {
        return (
            <Screen>
                <PageHeader title="Battle!" back={{ label: "Home", to: home }} />
                <section className="flex flex-col items-center gap-5 rounded-[20px] border border-line bg-bark p-10 text-center">
                    <p className="m-0 font-mono text-xs uppercase tracking-[0.16em] text-gold">Trainer {player.name}</p>
                    <h2 className="m-0 font-pixel text-3xl text-cream">Ready to battle the computer?</h2>
                    <button
                        type="button"
                        onClick={newBattle}
                        disabled={busy || Boolean(battleId)}
                        className="inline-flex min-h-12 items-center rounded-full bg-gold px-7 font-mono text-sm font-medium uppercase tracking-[0.1em] text-ink disabled:opacity-50"
                    >
                        New battle
                    </button>
                </section>
                <ErrorText error={error} />
            </Screen>
        );
    }

    const me = battle.players[player.id];
    const opponent = Object.values(battle.players).find((h) => h.playerId !== player.id);
    const myActive = activePokemon(me);
    const theirActive = activePokemon(opponent);

    const leave = () =>
        run(async () => {
            setBattle(await api.leaveBattle(battle.id, player.id));
        });

    if (battle.status === "waiting") {
        const teamIds = me.team.map((p) => p.id);
        const toggle = (pokemon: pokemon) =>
            run(async () => {
                setBattle(
                    teamIds.includes(pokemon.id)
                        ? await api.removeFromTeam(battle.id, player.id, pokemon.id)
                        : await api.addToTeam(battle.id, player.id, pokemon.id),
                );
            });
        const start = () =>
            run(async () => {
                const started = await api.startBattle(battle.id, player.id);
                setBattle(started);
                setMessages([`A computer trainer sent out ${activePokemon(Object.values(started.players).find((h) => h.playerId !== player.id))?.name ?? "a Pokémon"}!`]);
            });
        return (
            <Screen>
                <PageHeader title="Get ready" back={{ label: "Run", onClick: leave, disabled: busy }} />
                {pokedex ? (
                    <TeamPicker pokedex={pokedex} teamIds={teamIds} onToggle={toggle} onStart={start} busy={busy} encounterHref={`${home}/encounter`} />
                ) : (
                    <p className="font-mono text-muted">Loading your pokedex…</p>
                )}
                <ErrorText error={error} />
            </Screen>
        );
    }

    const playTurn = (request: () => Promise<api.turnResultLike>) =>
        run(async () => {
            const result = await request();
            if ("events" in result) {
                setBattle(result.battle);
                setMessages(
                    result.events
                        .map((e) => describeEvent(e, player.id, result.battle))
                        .filter((m): m is string => Boolean(m)),
                );
            } else {
                setBattle(result.battle);
            }
        });

    const chooseMove = (move: move) => playTurn(() => api.attack(battle.id, player.id, move.name));
    const replace = (pokemon: battlePokemon) => playTurn(() => api.switchPokemon(battle.id, player.id, pokemon.id));

    const finished = battle.status === "finished";

    return (
        <Screen>
            <PageHeader
                title="Battle!"
                back={finished ? { label: "Home", to: home } : { label: "Run", onClick: leave, disabled: busy }}
                aside={`Turn ${battle.turn}`}
            />
            <Battlefield>
                {theirActive && <BattlerSlot pokemon={theirActive} side="opponent" />}
                {myActive && <BattlerSlot pokemon={myActive} side="player" />}
            </Battlefield>

            {finished ? (
                <>
                    {messages.length > 0 && (
                        <section aria-label="Last turn" className="flex flex-wrap gap-4">
                            <ActionPrompt messages={messages} />
                        </section>
                    )}
                    <BattleResult battle={battle} playerId={player.id} onPlayAgain={newBattle} homeHref={home} />
                </>
            ) : (
                <section aria-label="Actions" className="flex flex-wrap gap-4">
                    <ActionPrompt
                        messages={messages}
                        question={
                            me.mustSwitch
                                ? `${myActive?.name ?? "Your Pokémon"} fainted!`
                                : `What will ${myActive?.name ?? "your Pokémon"} do?`
                        }
                    />
                    {me.mustSwitch ? (
                        <SwitchPrompt team={me.team} onSelect={replace} disabled={busy} />
                    ) : (
                        <MoveGrid moves={myActive?.learnedMoves ?? []} onSelect={chooseMove} disabled={busy} />
                    )}
                </section>
            )}
            <ErrorText error={error} />
        </Screen>
    );
}

const ErrorText = ({ error }: { error: string | null }) =>
    error ? <p role="alert" className="m-0 font-mono text-sm text-[#e8836a]">{error}</p> : null;
