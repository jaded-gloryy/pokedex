// The Battle Lab battle server's WebSocket protocol, version 1, written out as types.
// The source of truth is src/protocol/messages.ts in baranovalabs/pokemon-battle-lab, and the
// server serves it as JSON Schema at GET /protocol/schema.json.

export const PROTOCOL_VERSION = 1;
export const MAX_TEAM_SIZE = 6;
export const MAX_MOVES = 4;
export const MIN_LEVEL = 1;

// The room creator is side a, the player who joined is side b.
export type sideId = "a" | "b";

export type teamMember = {
    species: number;   // PokeAPI pokemon id
    level: number;     // 1-100
    moves: string[];   // 1-4 PokeAPI move names the species can learn by that level; no status moves yet
    nickname?: string;
}

export type onlineAction = { kind: "move"; move: number } | { kind: "switch"; slot: number };

export type clientMessage =
    | { type: "hello"; v: number; token?: string; name?: string; client?: string }
    | { type: "create_room" }
    | { type: "join_room"; code: string }
    | { type: "leave_room" }
    | { type: "submit_team"; team: teamMember[] }
    | { type: "action"; turn: number; action: onlineAction }
    | { type: "forfeit" }
    | { type: "ping"; t?: number };

export type publicMove = { name: string; type: string; power: number; accuracy: number; damageClass: string };

export type publicFighter = {
    species: number;
    name: string;
    label: string;   // nickname or title-cased name
    level: number;
    types: string[];
    height?: number;
    hp: number;
    maxHp: number;
    sprites: { front: string | null; back: string | null; home: string | null; artwork: string | null };
    moves?: publicMove[];   // only on your own side
}

export type publicSide = {
    player: { id: string; name: string };
    active: number;   // index into fighters
    fighters: publicFighter[];
}

export type snapshot = { turn: number; sides: { a: publicSide; b: publicSide } };

// `side` is the attacker for move and miss, and the side it happened to otherwise.
export type battleEvent =
    | { kind: "switch"; side: sideId; slot: number }
    | { kind: "move"; side: sideId; move: string; moveType: string; damageClass?: string }
    | { kind: "miss"; side: sideId }
    | { kind: "immune"; side: sideId }
    | { kind: "hit"; side: sideId; damage: number; hp: number; effectiveness: number; critical: boolean }
    | { kind: "faint"; side: sideId; slot: number };

export type roomPlayer = { id: string; name: string; side: sideId; ready: boolean; connected: boolean };

export type errorCode =
    | "bad_message" | "version_mismatch" | "not_found" | "room_full" | "not_in_room"
    | "bad_team" | "bad_action" | "wrong_phase" | "unauthorized" | "internal";

export type need = "move" | "switch" | "wait";
export type endReason = "knockout" | "forfeit" | "disconnect";

export type serverMessage =
    | { type: "welcome"; v: number; playerId: string; name: string; guest: boolean }
    | { type: "room"; code: string; you: sideId; players: roomPlayer[] }
    | { type: "left_room" }
    | { type: "battle_start"; battleId: string; you: sideId; snapshot: snapshot }
    | { type: "request_action"; turn: number; need: need }
    | { type: "turn_result"; turn: number; events: battleEvent[]; snapshot: snapshot }
    | { type: "battle_end"; winner: sideId | null; reason: endReason; xp: unknown[] }
    | { type: "opponent_status"; connected: boolean }
    | { type: "error"; code: errorCode; message: string }
    | { type: "pong"; t?: number };

export const otherSide = (side: sideId): sideId => (side === "a" ? "b" : "a");
