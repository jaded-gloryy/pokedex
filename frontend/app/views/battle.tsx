import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import * as api from "~/api";
import { useRoutePlayer } from "~/hooks/usePlayer";
import type { battle, battleEvent, battlePokemon, hand, pokemon } from "~/types";
import PageHeader from "~/components/pageHeader";
import Screen from "~/components/screen";
import Battlefield from "~/components/battle/battlefield";
import BattlerSlot from "~/components/battle/battlerSlot";
import ActionPrompt from "~/components/battle/actionPrompt";
import MoveGrid from "~/components/battle/moveGrid";
import SwitchPrompt from "~/components/battle/switchPrompt";
import BagPanel, { itemLabel } from "~/components/battle/bagPanel";
import ActionTabs, { type actionTab } from "~/components/battle/actionTabs";
import TeamPicker from "~/components/battle/teamPicker";
import BattleResult from "~/components/battle/battleResult";
import { useBattleAnimation } from "~/hooks/useBattleAnimation";
import { useSkipKeys } from "~/hooks/useSkipKeys";
import { computerTurnSteps } from "~/utils/computerTurnSteps";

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
    if (event.action === "item") {
        const used = `${mine ? "You" : "The foe"} used a ${itemLabel(String(event.details.itemName))}.`;
        return event.details.message ? `${used} ${event.details.message}` : used;
    }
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
    const [tab, setTab] = useState<actionTab>("fight");
    const anim = useBattleAnimation();
    useSkipKeys(anim.playing, anim.skip);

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
            anim.stop();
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
            anim.stop();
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
                const theirs = activePokemon(Object.values(started.players).find((h) => h.playerId !== player.id));
                const mine = activePokemon(started.players[player.id]);
                const sentOut = `A computer trainer sent out ${theirs?.name ?? "a Pokémon"}!`;
                setBattle(started);
                setMessages([sentOut]);
                // Both pokemon pop out onto the field
                void anim.play([
                    ...(theirs ? [{ kind: "switch" as const, side: "opponent" as const, pokemon: theirs, text: sentOut }] : []),
                    ...(mine ? [{ kind: "switch" as const, side: "player" as const, pokemon: mine, text: `Go, ${mine.name}!` }] : []),
                ], {}).then((lines) => lines && setMessages(lines));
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
            const before = battle;
            const result = await request();
            setTab("fight");
            const shownBefore = {
                player: activePokemon(before.players[player.id]),
                opponent: activePokemon(Object.values(before.players).find((h) => h.playerId !== player.id)),
            };
            if ("events" in result) {
                setBattle(result.battle);
                const describe = (e: battleEvent) => describeEvent(e, player.id, result.battle);
                setMessages(result.events.map(describe).filter((m): m is string => Boolean(m)));
                // Plays the turn out over the new state, one beat at a time, then keeps its lines
                void anim.play(computerTurnSteps(result.events, before, result.battle, player.id, describe), shownBefore)
                    .then((lines) => lines && setMessages(lines));
            } else {
                setBattle(result.battle);
                // Replacing a fainted pokemon comes back without events
                const incoming = activePokemon(result.battle.players[player.id]);
                if (incoming && incoming.id !== shownBefore.player?.id) {
                    const text = `Go, ${incoming.name}!`;
                    setMessages([text]);
                    void anim.play([{ kind: "switch", side: "player", pokemon: incoming, text }], shownBefore);
                }
            }
        });

    const chooseMove = (moveName: string) => playTurn(() => api.attack(battle.id, player.id, moveName));
    const useBagItem = (itemName: string) => playTurn(() => api.spendItem(battle.id, player.id, itemName));
    const canSwitch = me.team.some((p) => !p.fainted && p.id !== me.activePokemonId);
    const replace = (pokemon: battlePokemon) => playTurn(() => api.switchPokemon(battle.id, player.id, pokemon.id));

    const finished = battle.status === "finished" && !anim.playing;
    // While a turn plays out, the field and text box show it beat by beat and nothing can be picked
    const locked = busy || anim.playing;
    const shownMine = anim.playing ? anim.sides.player.pokemon : myActive;
    const shownTheirs = anim.playing ? anim.sides.opponent.pokemon : theirActive;
    // The text box keeps the latest few lines, like the games' one message at a time
    const shownMessages = (anim.playing ? anim.messages : messages).slice(-4);

    return (
        <Screen>
            <PageHeader
                title="Battle!"
                back={finished ? { label: "Home", to: home } : { label: "Run", onClick: leave, disabled: locked }}
                aside={`Turn ${battle.turn}`}
            />
            <Battlefield effects={anim.effects} shake={anim.shake} onTap={anim.skip}>
                {shownTheirs && <BattlerSlot pokemon={shownTheirs} side="opponent" view={anim.playing ? anim.sides.opponent : undefined} />}
                {shownMine && <BattlerSlot pokemon={shownMine} side="player" view={anim.playing ? anim.sides.player : undefined} />}
            </Battlefield>

            {finished ? (
                <>
                    {shownMessages.length > 0 && (
                        <section aria-label="Last turn" className="flex flex-wrap gap-4">
                            <ActionPrompt messages={shownMessages} />
                        </section>
                    )}
                    <BattleResult battle={battle} playerId={player.id} onPlayAgain={newBattle} homeHref={home} />
                </>
            ) : (
                <section aria-label="Actions" className="flex flex-wrap gap-4">
                    <ActionPrompt
                        messages={shownMessages}
                        onTap={anim.skip}
                        question={
                            anim.playing ? undefined
                            : me.mustSwitch
                                ? `${myActive?.name ?? "Your Pokémon"} fainted!`
                                : `What will ${myActive?.name ?? "your Pokémon"} do?`
                        }
                    />
                    <div className="flex flex-[1_1_420px] flex-col gap-3">
                        {me.mustSwitch ? (
                            <SwitchPrompt team={me.team} onSelect={replace} disabled={locked} activeId={me.activePokemonId} />
                        ) : (
                            <>
                                <ActionTabs active={tab} onChange={setTab} disabledTabs={canSwitch ? [] : ["switch"]} />
                                {tab === "fight" && myActive && (
                                    <MoveGrid pokemon={myActive} onSelect={chooseMove} disabled={locked} />
                                )}
                                {tab === "bag" && (
                                    <BagPanel items={me.items ?? []} target={myActive} onUse={useBagItem} disabled={locked} />
                                )}
                                {tab === "switch" && (
                                    <SwitchPrompt
                                        team={me.team}
                                        onSelect={replace}
                                        disabled={locked}
                                        activeId={me.activePokemonId}
                                        title="Switching uses your turn"
                                    />
                                )}
                            </>
                        )}
                    </div>
                </section>
            )}
            <ErrorText error={error} />
        </Screen>
    );
}

const ErrorText = ({ error }: { error: string | null }) =>
    error ? <p role="alert" className="m-0 font-mono text-sm text-[#e8836a]">{error}</p> : null;
