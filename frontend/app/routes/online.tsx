import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { getTeam } from "~/api";
import ActionPrompt from "~/components/battle/actionPrompt";
import ActionTabs, { type actionTab } from "~/components/battle/actionTabs";
import Battlefield from "~/components/battle/battlefield";
import BattlerSlot from "~/components/battle/battlerSlot";
import SwitchPrompt from "~/components/battle/switchPrompt";
import MoveButton from "~/components/moveButton";
import PageHeader from "~/components/pageHeader";
import PokemonCard from "~/components/pokemonCard";
import Screen from "~/components/screen";
import { useOnlineBattle, type onlineState } from "~/hooks/useOnlineBattle";
import { useRoutePlayer } from "~/hooks/usePlayer";
import { otherSide, type publicSide, type sideId } from "~/net/protocol";
import { toOnlineTeam } from "~/net/team";
import { toBattler } from "~/net/battler";
import { useBattleAnimation } from "~/hooks/useBattleAnimation";
import { useSkipKeys } from "~/hooks/useSkipKeys";
import { onlineTurnSteps } from "~/utils/onlineTurnSteps";
import type { pokemon } from "~/types";

export function meta() {
    return [{ title: "Online battle" }];
}

const activeOf = (side: publicSide) => side.fighters[side.active];

const statusText: Record<onlineState["status"], string> = {
    connecting: "Connecting…",
    open: "Online",
    reconnecting: "Reconnecting…",
    closed: "Offline",
};

const buttonClass =
    "inline-flex min-h-12 items-center justify-center rounded-full bg-gold px-7 font-mono text-sm font-medium uppercase tracking-[0.1em] text-ink disabled:cursor-not-allowed disabled:opacity-50";
const outlineClass =
    "inline-flex min-h-12 items-center justify-center rounded-full border border-line px-7 font-mono text-sm font-medium uppercase tracking-[0.1em] text-cream no-underline hover:border-muted disabled:opacity-50";

// Battles against another player on the Battle Lab battle server. One player creates a room
// and shares its code, the other joins with it, both bring their saved team, and the server
// referees every turn.
export default function OnlineBattle() {
    const { playerId, player } = useRoutePlayer();
    const home = `/${playerId}`;
    const online = useOnlineBattle(player);
    const { state } = online;
    const [team, setTeam] = useState<pokemon[] | null>(null);
    const [code, setCode] = useState("");
    const [preparing, setPreparing] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);
    const [tab, setTab] = useState<actionTab>("fight");
    const anim = useBattleAnimation();
    useSkipKeys(anim.playing, anim.skip);
    const battle = state.battle;
    // The text box lines once a turn has played; the reducer's lines until then
    const [playedMessages, setPlayedMessages] = useState<{ seq: number; lines: string[] } | null>(null);

    // Both pokemon pop out when a battle starts. Layout effects start the animation before the
    // new snapshot is painted, so its final hp never flashes up first.
    useLayoutEffect(() => {
        if (!battle) return;
        const { snapshot, you } = battle;
        const mine = snapshot.sides[you], theirs = snapshot.sides[otherSide(you)];
        void anim.play([
            { kind: "switch", side: "opponent", pokemon: toBattler(activeOf(theirs), theirs.active), text: `${theirs.player.name} sent out ${activeOf(theirs)?.label}!` },
            { kind: "switch", side: "player", pokemon: toBattler(activeOf(mine), mine.active), text: `Go, ${activeOf(mine)?.label}!` },
        ], {});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [battle?.battleId]);

    // Each turn plays out beat by beat over the new snapshot
    useLayoutEffect(() => {
        if (!battle?.lastTurn) return;
        const { events, before, seq } = battle.lastTurn;
        const side = (snap: typeof before, id: sideId) => toBattler(activeOf(snap.sides[id]), snap.sides[id].active);
        void anim.play(onlineTurnSteps(events, before, battle.snapshot, battle.you), {
            player: side(before, battle.you),
            opponent: side(before, otherSide(battle.you)),
        }).then((lines) => lines && setPlayedMessages({ seq, lines }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [battle?.lastTurn?.seq]);

    useEffect(() => {
        if (!playerId) return;
        getTeam(playerId).then(setTeam).catch(() => setNotice("Couldn't load your team."));
    }, [playerId]);

    // A new turn starts on the moves
    useEffect(() => setTab("fight"), [state.request?.turn]);

    // The code box starts empty again once a room is joined
    useEffect(() => {
        if (state.room) setCode("");
    }, [state.room?.code]);

    const sendTeam = async () => {
        if (!team) return;
        setPreparing(true);
        setNotice(null);
        try {
            const { team: members, skipped } = await toOnlineTeam(team);
            if (members.length === 0) {
                setNotice("None of your team knows a damaging move, and online battles don't support status moves yet.");
                return;
            }
            if (skipped.length) setNotice(`Left out ${skipped.join(", ")}: online battles don't support status moves yet.`);
            online.submitTeam(members);
        } finally {
            setPreparing(false);
        }
    };

    if (!player) return <Screen><p className="font-mono text-muted">Loading…</p></Screen>;

    const error = state.error ?? notice;
    const errorText = error ? <p role="alert" className="m-0 font-mono text-sm text-[#e8836a]">{error}</p> : null;

    // The battle, and the result over it once it's over
    if (state.battle) {
        const { snapshot, you } = state.battle;
        const mine = snapshot.sides[you];
        const theirs = snapshot.sides[otherSide(you)];
        const myActive = activeOf(mine);
        const myTeam = mine.fighters.map(toBattler);
        const need = state.request?.need;
        const canSwitch = mine.fighters.some((f, i) => f.hp > 0 && i !== mine.active);
        const finished = Boolean(state.result) && !anim.playing;
        // While a turn plays out, the field and text box show it beat by beat and nothing can be picked
        const playing = anim.playing;
        const shownTheirs = playing ? anim.sides.opponent.pokemon : toBattler(activeOf(theirs), theirs.active);
        const shownMine = playing ? anim.sides.player.pokemon : toBattler(myActive, mine.active);
        const turnLines = playedMessages && playedMessages.seq === state.battle.lastTurn?.seq ? playedMessages.lines : state.messages;
        // The text box keeps the latest few lines, like the games' one message at a time
        const shownMessages = (playing ? anim.messages : turnLines).slice(-4);

        return (
            <Screen>
                <PageHeader
                    title="Online battle"
                    back={finished ? { label: "Home", to: home } : { label: "Forfeit", onClick: online.forfeit }}
                    aside={finished ? statusText[state.status] : `Turn ${snapshot.turn} · vs ${theirs.player.name}`}
                />
                <Battlefield effects={anim.effects} shake={anim.shake} onTap={anim.skip}>
                    {shownTheirs && <BattlerSlot pokemon={shownTheirs} side="opponent" view={playing ? anim.sides.opponent : undefined} />}
                    {shownMine && <BattlerSlot pokemon={shownMine} side="player" view={playing ? anim.sides.player : undefined} />}
                </Battlefield>

                {!state.opponentConnected && !finished && (
                    <p role="status" className="m-0 font-mono text-sm text-gold">
                        {theirs.player.name} lost their connection. They have a minute to come back before you win.
                    </p>
                )}
                {state.status === "reconnecting" && (
                    <p role="status" className="m-0 font-mono text-sm text-gold">Reconnecting to the battle server…</p>
                )}

                {finished ? (
                    <>
                        {shownMessages.length > 0 && (
                            <section aria-label="Last turn" className="flex flex-wrap gap-4">
                                <ActionPrompt messages={shownMessages} />
                            </section>
                        )}
                        <OnlineResult state={state} you={you} opponent={theirs.player.name} onLobby={online.dismissResult} home={home} />
                    </>
                ) : (
                    <section aria-label="Actions" className="flex flex-wrap gap-4">
                        <ActionPrompt
                            messages={shownMessages}
                            onTap={anim.skip}
                            question={
                                playing ? undefined
                                : need === "switch" ? `${myActive.label} fainted!`
                                : need === "wait" ? `Waiting for ${theirs.player.name}…`
                                : need === "move" ? `What will ${myActive.label} do?`
                                : undefined
                            }
                        />
                        <div className="flex flex-[1_1_420px] flex-col gap-3">
                            {need === "switch" && (
                                <SwitchPrompt team={myTeam} activeId={mine.active} onSelect={(p) => online.switchTo(p.id)} disabled={playing} />
                            )}
                            {need === "move" && (
                                <>
                                    <ActionTabs active={tab} onChange={setTab} hiddenTabs={["bag"]} disabledTabs={canSwitch ? [] : ["switch"]} />
                                    {tab === "fight" && (
                                        <div className="grid grid-cols-2 gap-3.5">
                                            {(myActive.moves ?? []).map((move, i) => (
                                                <MoveButton key={move.name} move={{ name: move.name, url: "", type: move.type }} onClick={() => online.chooseMove(i)} disabled={playing} />
                                            ))}
                                        </div>
                                    )}
                                    {tab === "switch" && (
                                        <SwitchPrompt
                                            team={myTeam}
                                            activeId={mine.active}
                                            onSelect={(p) => online.switchTo(p.id)}
                                            disabled={playing}
                                            title="Switching uses your turn"
                                        />
                                    )}
                                </>
                            )}
                        </div>
                    </section>
                )}
                {errorText}
            </Screen>
        );
    }

    // In a room, waiting for an opponent and both teams
    if (state.room) {
        const { room } = state;
        const opponent = room.players.find((p) => p.side !== room.you);
        const me = room.players.find((p) => p.side === room.you);
        return (
            <Screen>
                <PageHeader title="Online battle" back={{ label: "Leave room", onClick: online.leaveRoom }} aside={statusText[state.status]} />
                <section className="flex flex-col items-center gap-4 rounded-[20px] border border-line bg-bark p-8 text-center">
                    <p className="m-0 font-mono text-xs uppercase tracking-[0.16em] text-gold">Room code</p>
                    <RoomCode code={room.code} />
                    <p className="m-0 font-mono text-sm text-muted">
                        {!opponent
                            ? "Share this code with your opponent so they can join."
                            : room.you === "a" ? `${opponent.name} joined.` : `You joined ${opponent.name}'s room.`}
                    </p>
                    <ul className="m-0 flex list-none flex-wrap justify-center gap-3 p-0">
                        {room.players.map((p) => (
                            <li key={p.id} className="rounded-full border border-line px-4 py-2 font-mono text-xs uppercase tracking-[0.08em] text-cream">
                                {p.name}{p.side === room.you ? " (you)" : ""} · {p.ready ? "ready" : p.connected ? "picking a team" : "away"}
                            </li>
                        ))}
                    </ul>
                </section>

                <section aria-labelledby="online-team-h" className="flex flex-col gap-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                        <h2 id="online-team-h" className="m-0 font-pixel text-3xl font-bold text-cream">Your team</h2>
                        <p className="m-0 font-mono text-xs uppercase tracking-[0.1em] text-muted">
                            Your saved team · <Link to={home} className="text-gold">change it at home</Link>
                        </p>
                    </div>
                    {team?.length === 0 && (
                        <p className="m-0 font-mono text-sm text-muted">Your team is empty. Add Pokémon to it at home first.</p>
                    )}
                    <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
                        {team?.map((p) => <li key={p.id}><PokemonCard pokemon={p} /></li>)}
                    </ul>
                    <div className="flex flex-wrap items-center gap-4">
                        <button
                            type="button"
                            onClick={sendTeam}
                            disabled={!team?.length || state.teamSent || preparing}
                            className={buttonClass}
                        >
                            {me?.ready ? "Ready!" : state.teamSent ? "Checking your team…" : "Ready to battle"}
                        </button>
                        <p className="m-0 font-mono text-xs text-muted">The battle starts once both trainers are ready. Your Pokémon fight at their own levels.</p>
                    </div>
                </section>
                {errorText}
            </Screen>
        );
    }

    // The lobby: create a room or join one with a code
    const connected = state.status === "open" && state.guest !== null;
    return (
        <Screen>
            <PageHeader title="Online battle" back={{ label: "Home", to: home }} aside={statusText[state.status]} />
            {state.status === "closed" && (
                <p role="alert" className="m-0 font-mono text-sm text-[#e8836a]">
                    Couldn't reach the battle server. <button type="button" onClick={() => window.location.reload()} className="text-gold underline">Try again</button>
                </p>
            )}
            <div className="flex flex-wrap gap-6">
                <section className="flex flex-[1_1_300px] flex-col items-start gap-4 rounded-[20px] border border-line bg-bark p-8">
                    <h2 className="m-0 font-pixel text-3xl text-cream">Create a room</h2>
                    <p className="m-0 font-mono text-sm text-muted">Get a code to share with a friend.</p>
                    <button type="button" onClick={online.createRoom} disabled={!connected} className={buttonClass}>Create room</button>
                </section>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        online.joinRoom(code);
                    }}
                    className="flex flex-[1_1_300px] flex-col items-start gap-4 rounded-[20px] border border-line bg-bark p-8"
                >
                    <h2 className="m-0 font-pixel text-3xl text-cream">Join a room</h2>
                    <label htmlFor="room-code" className="font-mono text-sm text-muted">Enter the code your friend shared</label>
                    <div className="flex flex-wrap gap-3">
                        <input
                            id="room-code"
                            value={code}
                            onChange={(e) => setCode(e.target.value.toUpperCase())}
                            maxLength={6}
                            autoComplete="off"
                            spellCheck={false}
                            placeholder="K7M2QX"
                            className="min-h-12 w-40 rounded-xl border-2 border-line bg-ink px-4 font-pixel text-2xl tracking-[0.2em] text-cream uppercase outline-none focus:border-gold"
                        />
                        <button type="submit" disabled={!connected || code.trim().length !== 6} className={outlineClass}>Join</button>
                    </div>
                </form>
            </div>
            <p className="m-0 font-mono text-xs text-muted">
                {state.guest ? "Playing as a guest: if you lose your connection mid-battle, you lose." : "Online battles are refereed by the Battle Lab server."}
            </p>
            {errorText}
        </Screen>
    );
}

// The Clipboard API, or the older copy command where the API is blocked (e.g. an embedded
// browser without clipboard permission).
const copyText = async (text: string) => {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        const box = document.createElement("textarea");
        box.value = text;
        box.setAttribute("readonly", "");
        box.style.position = "fixed";
        box.style.opacity = "0";
        document.body.appendChild(box);
        box.select();
        try {
            return document.execCommand("copy");
        } catch {
            return false;
        } finally {
            box.remove();
        }
    }
};

// The room code as a button that copies it, so it's easy to paste to a friend.
const RoomCode = ({ code }: { code: string }) => {
    const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(() => () => clearTimeout(timer.current), []);

    const copy = async () => {
        setCopied((await copyText(code)) ? "yes" : "failed");
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(null), 2000);
    };

    return (
        <div className="flex flex-col items-center gap-2">
            <button
                type="button"
                onClick={copy}
                aria-label={`Room code ${code}. Copy to clipboard`}
                title="Copy to clipboard"
                className="cursor-pointer select-all rounded-xl border-2 border-transparent bg-transparent px-4 py-1 font-pixel text-6xl tracking-[0.2em] text-cream hover:border-line focus-visible:border-gold focus-visible:outline-none"
            >
                {code}
            </button>
            <p role="status" className="m-0 min-h-4 font-mono text-xs uppercase tracking-[0.1em] text-muted">
                {copied === "yes" ? "Copied!" : copied === "failed" ? "Couldn't copy. Select it instead." : "Click to copy"}
            </p>
        </div>
    );
};

const headline = (state: onlineState, you: sideId) => {
    if (!state.result) return "";
    if (state.result.winner === null) return "Battle closed";
    return state.result.winner === you ? "You won!" : "You lost";
};

const detail = (state: onlineState, you: sideId, opponent: string) => {
    if (!state.result) return "";
    const won = state.result.winner === you;
    switch (state.result.reason) {
        case "knockout":
            return won ? `Every one of ${opponent}'s Pokémon fainted.` : "All your Pokémon fainted.";
        case "forfeit":
            return won ? `${opponent} forfeited.` : "You forfeited the battle.";
        case "disconnect":
            return won ? `${opponent} didn't come back in time.` : "You were away too long.";
    }
};

const OnlineResult = ({ state, you, opponent, onLobby, home }: { state: onlineState; you: sideId; opponent: string; onLobby: () => void; home: string }) => (
    <section aria-live="polite" className="flex flex-col items-center gap-4 rounded-[20px] border border-line bg-bark p-8 text-center">
        <h2 className="m-0 font-pixel text-4xl text-cream">{headline(state, you)}</h2>
        <p className="m-0 font-mono text-sm text-muted">{detail(state, you, opponent)}</p>
        <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={onLobby} className={buttonClass}>Battle again</button>
            <Link to={home} className={outlineClass}>Home</Link>
        </div>
    </section>
);
