import { useCallback, useEffect, useReducer, useRef } from "react";
import { BATTLE_SERVER_URL } from "~/config";
import { BattleClient, type connectionStatus } from "~/net/battleClient";
import { forgetBattleToken, getBattleToken } from "~/net/identity";
import {
    otherSide,
    type battleEvent,
    type endReason,
    type need,
    type roomPlayer,
    type serverMessage,
    type sideId,
    type snapshot,
    type teamMember,
} from "~/net/protocol";
import type { player } from "~/types";

export type onlineState = {
    status: connectionStatus;
    guest: boolean | null;
    room: { code: string; you: sideId; players: roomPlayer[] } | null;
    // Set once the server has the team; it only shows as ready once it's been checked
    teamSent: boolean;
    battle: {
        battleId: string;
        you: sideId;
        snapshot: snapshot;
        // The last turn's events and the snapshot before it, for playing the turn out. `seq` counts turns seen.
        lastTurn?: { seq: number; events: battleEvent[]; before: snapshot };
    } | null;
    request: { turn: number; need: need } | null;
    // What happened last turn, for the text box
    messages: string[];
    result: { winner: sideId | null; reason: endReason } | null;
    opponentConnected: boolean;
    error: string | null;
}

const initialState: onlineState = {
    status: "connecting",
    guest: null,
    room: null,
    teamSent: false,
    battle: null,
    request: null,
    messages: [],
    result: null,
    opponentConnected: true,
    error: null,
};

const titleCase = (name: string) => name.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

// Turns a turn's events into lines like the computer battles show. Names come from the
// snapshot before the turn, following switches as they happen.
export const describeEvents = (events: battleEvent[], before: snapshot, after: snapshot, you: sideId): string[] =>
    describeEventLines(events, before, after, you).map(({ line }) => line);

// describeEvents, with each line next to the event it describes.
export const describeEventLines = (events: battleEvent[], before: snapshot, after: snapshot, you: sideId): { event: battleEvent; line: string }[] => {
    const active = { a: before.sides.a.active, b: before.sides.b.active };
    const name = (side: sideId) => {
        const label = (after.sides[side].fighters[active[side]] ?? before.sides[side].fighters[active[side]])?.label ?? "Pokémon";
        return side === you ? label : `the foe's ${label}`;
    };
    const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

    const lines: { event: battleEvent; line: string }[] = [];
    for (const event of events) {
        const push = (line: string) => lines.push({ event, line });
        switch (event.kind) {
            case "switch":
                active[event.side] = event.slot;
                push(event.side === you
                    ? `Go, ${after.sides[you].fighters[event.slot]?.label}!`
                    : `${after.sides[event.side].player.name} sent out ${after.sides[event.side].fighters[event.slot]?.label}!`);
                break;
            case "move":
                push(`${capital(name(event.side))} used ${titleCase(event.move)}!`);
                break;
            case "miss":
                push(`${capital(name(event.side))}'s attack missed!`);
                break;
            case "immune":
                push(`It doesn't affect ${name(event.side)}...`);
                break;
            case "hit": {
                const notes = [
                    event.critical ? "A critical hit!" : "",
                    event.effectiveness > 1 ? "It's super effective!" : event.effectiveness < 1 ? "It's not very effective..." : "",
                ].filter(Boolean);
                push([...notes, `${capital(name(event.side))} took ${event.damage} damage.`].join(" "));
                break;
            }
            case "faint":
                push(`${capital(name(event.side))} fainted!`);
                break;
        }
    }
    return lines;
};

type actionType =
    | { type: "status"; status: connectionStatus }
    | { type: "message"; message: serverMessage }
    | { type: "teamSent" }
    | { type: "error"; error: string | null }
    | { type: "reset" };

const reducer = (state: onlineState, action: actionType): onlineState => {
    switch (action.type) {
        case "status":
            return { ...state, status: action.status };
        case "teamSent":
            return { ...state, teamSent: true, error: null };
        case "error":
            return { ...state, error: action.error };
        case "reset":
            return { ...initialState, status: state.status, guest: state.guest };
        case "message":
            return onMessage(state, action.message);
    }
};

const onMessage = (state: onlineState, message: serverMessage): onlineState => {
    switch (message.type) {
        case "welcome":
            return { ...state, guest: message.guest, error: null };
        case "room": {
            const me = message.players.find((p) => p.side === message.you);
            return { ...state, room: { code: message.code, you: message.you, players: message.players }, teamSent: state.teamSent || Boolean(me?.ready), result: null };
        }
        case "left_room":
            return { ...initialState, status: state.status, guest: state.guest };
        case "battle_start": {
            // Sent again after a reconnect: the snapshot is the whole truth
            const rejoined = state.battle?.battleId === message.battleId;
            const opponent = message.snapshot.sides[otherSide(message.you)];
            return {
                ...state,
                battle: { battleId: message.battleId, you: message.you, snapshot: message.snapshot },
                messages: rejoined ? state.messages : [`${opponent.player.name} sent out ${opponent.fighters[opponent.active]?.label}!`],
                result: null,
                opponentConnected: true,
                error: null,
            };
        }
        case "request_action":
            return { ...state, request: { turn: message.turn, need: message.need } };
        case "turn_result": {
            if (!state.battle) return state;
            return {
                ...state,
                messages: describeEvents(message.events, state.battle.snapshot, message.snapshot, state.battle.you),
                battle: {
                    ...state.battle,
                    snapshot: message.snapshot,
                    lastTurn: { seq: (state.battle.lastTurn?.seq ?? 0) + 1, events: message.events, before: state.battle.snapshot },
                },
                error: null,
            };
        }
        case "battle_end":
            // The room is closed, but the last battle stays on screen behind the result
            return { ...state, result: { winner: message.winner, reason: message.reason }, request: null, room: null, teamSent: false };
        case "opponent_status":
            return { ...state, opponentConnected: message.connected };
        case "error":
            // A refused team can be fixed and sent again
            return { ...state, error: message.message, teamSent: message.code === "bad_team" ? false : state.teamSent };
        default:
            return state;
    }
};

// An online battle against another player on the battle server, as the pokedex `player`.
// Connects when the player is known and disconnects when the page goes away.
export const useOnlineBattle = (player: player | null) => {
    const [state, dispatch] = useReducer(reducer, initialState);
    const client = useRef<BattleClient | null>(null);

    useEffect(() => {
        if (!player) return;
        let cancelled = false;

        const start = async (retried = false) => {
            const token = await getBattleToken(player.id, player.name);
            if (cancelled) return;
            const connection = new BattleClient({
                serverUrl: BATTLE_SERVER_URL,
                token,
                name: player.name,
                onStatus: (status) => !cancelled && dispatch({ type: "status", status }),
                onMessage: (message) => {
                    if (cancelled) return;
                    // A token the server no longer knows (e.g. its database was reset): register again
                    if (message.type === "error" && message.code === "unauthorized" && token && !retried) {
                        forgetBattleToken(player.id);
                        connection.close();
                        void start(true);
                        return;
                    }
                    dispatch({ type: "message", message });
                },
            });
            client.current = connection;
            connection.connect();
        };
        void start();

        return () => {
            cancelled = true;
            client.current?.close();
            client.current = null;
        };
    }, [player?.id, player?.name]);

    const send = useCallback((message: Parameters<BattleClient["send"]>[0]) => {
        if (!client.current?.send(message)) dispatch({ type: "error", error: "Not connected to the battle server." });
    }, []);

    return {
        state,
        createRoom: () => send({ type: "create_room" }),
        // Room codes are uppercase, without I, O, 0 or 1
        joinRoom: (code: string) => send({ type: "join_room", code: code.trim().toUpperCase() }),
        leaveRoom: () => send({ type: "leave_room" }),
        submitTeam: (team: teamMember[]) => {
            send({ type: "submit_team", team });
            dispatch({ type: "teamSent" });
        },
        chooseMove: (move: number) => state.request && send({ type: "action", turn: state.request.turn, action: { kind: "move", move } }),
        switchTo: (slot: number) => state.request && send({ type: "action", turn: state.request.turn, action: { kind: "switch", slot } }),
        forfeit: () => send({ type: "forfeit" }),
        // Back to the lobby after a battle
        dismissResult: () => dispatch({ type: "reset" }),
        clearError: () => dispatch({ type: "error", error: null }),
    };
};
