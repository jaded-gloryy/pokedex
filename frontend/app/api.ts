import { API_BASE_URL } from "~/config";
import type { battle, move, player, pokemon, turnResult } from "~/types";

// An error response from the server, with its status and message.
export class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

const request = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const response = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : undefined;
    if (!response.ok) {
        throw new ApiError(response.status, data?.error ?? `Request failed with status ${response.status}.`);
    }
    return data as T;
};

// Players
export const createPlayer = (name: string) => request<player>("POST", "/players", { name });
export const getPlayer = (id: string) => request<player>("GET", `/players/${id}`);
export const renamePlayer = (id: string, name: string) => request<player>("PATCH", `/players/${id}`, { name });
export const deletePlayer = (id: string) => request<void>("DELETE", `/players/${id}`);

// Moves, as PokeAPI describes them (cached by the server)
export const getMove = (idOrName: string) => request<move>("GET", `/moves/${encodeURIComponent(idOrName)}`);

// A player's own pokedex. `search` matches part of a name.
export const getPokedex = (playerId: string, search?: string) =>
    request<pokemon[]>(
        "GET",
        `/players/${playerId}/pokemon${search !== undefined ? `?search=${encodeURIComponent(search)}` : ""}`,
    );

export const getOwnedPokemon = (playerId: string, pokemonId: number) =>
    request<pokemon>("GET", `/players/${playerId}/pokemon/${pokemonId}`);

// Learns a reached level-up move. Once it knows 4, `forget` names the one it gives up.
export const learnMove = (playerId: string, pokemonId: number, learn: string, forget?: string) =>
    request<pokemon>("POST", `/players/${playerId}/pokemon/${pokemonId}/moves`, { learn, forget });

// A pokemon always keeps at least one move.
export const forgetMove = (playerId: string, pokemonId: number, move: string) =>
    request<pokemon>("DELETE", `/players/${playerId}/pokemon/${pokemonId}/moves/${encodeURIComponent(move)}`);

// A player's saved team, leader first. Adding and removing return the new team.
export const getTeam = (playerId: string) => request<pokemon[]>("GET", `/players/${playerId}/team`);
export const addTeamMember = (playerId: string, pokemonId: number) =>
    request<pokemon[]>("POST", `/players/${playerId}/team`, { pokemonId });
export const removeTeamMember = (playerId: string, pokemonId: number) =>
    request<pokemon[]>("DELETE", `/players/${playerId}/team/${pokemonId}`);

// Battles. Every call passes the viewer's id so the server shows their hidden team.
// What every trainer brings to a battle against the computer.
export const STARTING_ITEMS = [
    { name: "potion", quantity: 3 },
    { name: "super-potion", quantity: 1 },
];

export const createComputerBattle = (playerId: string) =>
    request<battle>("POST", "/battle", {
        playerIds: [playerId],
        opponent: "computer",
        items: { [playerId]: STARTING_ITEMS },
    });

export const getBattle = (battleId: string, playerId: string) =>
    request<battle>("GET", `/battle/${battleId}?playerId=${encodeURIComponent(playerId)}`);

export const addToTeam = (battleId: string, playerId: string, pokemonId: number) =>
    request<battle>("POST", `/battle/${battleId}/team`, { playerId, pokemonId });

export const removeFromTeam = (battleId: string, playerId: string, pokemonId: number) =>
    request<battle>("DELETE", `/battle/${battleId}/team/${pokemonId}`, { playerId });

export const startBattle = (battleId: string, playerId: string) =>
    request<battle>("POST", `/battle/${battleId}/start`, { playerId });

export const attack = (battleId: string, playerId: string, moveId: string) =>
    request<turnResultLike>("POST", `/battle/${battleId}/attack`, { playerId, moveId });

// Replacing a fainted pokemon happens right away; otherwise switching uses up the turn.
export const switchPokemon = (battleId: string, playerId: string, pokemonId: number) =>
    request<turnResultLike>("POST", `/battle/${battleId}/replace-active`, { playerId, pokemonId });

// Healing uses up the turn. pokemonId defaults to the active pokemon.
export const spendItem = (battleId: string, playerId: string, itemName: string, pokemonId?: number) =>
    request<turnResultLike>("POST", `/battle/${battleId}/use-item`, { playerId, itemName, pokemonId });

export const leaveBattle = (battleId: string, playerId: string) =>
    request<battle>("POST", `/battle/${battleId}/leave`, { playerId });

// Attacking against another person can wait for their move: 202 with only the battle.
export type turnResultLike = turnResult | { status: "waiting-for-opponent"; battle: battle };

// A random pokemon the player hasn't caught yet. Catching it is a separate call.
export const getWildPokemon = (playerId: string) => request<pokemon>("GET", `/players/${playerId}/pokemon/wild`);
// `level` is the level it was met at; the server's default is 50.
export const catchPokemon = (playerId: string, id: number, level?: number) =>
    request<pokemon>("POST", `/players/${playerId}/pokemon`, { id, level });
// Stands in for signing in until there are passwords.
export const findPlayerByName = (name: string) =>
    request<player>("GET", `/players?name=${encodeURIComponent(name)}`);
