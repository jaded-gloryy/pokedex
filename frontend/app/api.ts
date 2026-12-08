import { API_BASE_URL } from "~/config";
import type { battle, player, pokemon, turnResult } from "~/types";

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

// Pokedex
export const getPokedex = () => request<pokemon[]>("GET", "/pokemon");

// Battles. Every call passes the viewer's id so the server shows their hidden team.
export const createComputerBattle = (playerId: string) =>
    request<battle>("POST", "/battle", { playerIds: [playerId], opponent: "computer" });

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

export const leaveBattle = (battleId: string, playerId: string) =>
    request<battle>("POST", `/battle/${battleId}/leave`, { playerId });

// Attacking against another person can wait for their move: 202 with only the battle.
export type turnResultLike = turnResult | { status: "waiting-for-opponent"; battle: battle };

// A random pokemon the player hasn't caught yet. Catching it is a separate call.
export const getWildPokemon = () => request<pokemon>("GET", "/pokemon/wild");
export const catchPokemon = (id: number) => request<pokemon>("POST", "/pokemon", { id });
// Stands in for signing in until there are passwords.
export const findPlayerByName = (name: string) =>
    request<player>("GET", `/players?name=${encodeURIComponent(name)}`);
