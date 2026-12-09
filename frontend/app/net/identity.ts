import { BATTLE_SERVER_URL } from "~/config";

// Each pokedex player gets one registered player on the battle server, so they can reconnect
// mid-battle. The token is shown only once, so it's kept in this browser.
const tokenKey = (playerId: string) => `pokedex.battleToken.${playerId}`;

export const forgetBattleToken = (playerId: string) => localStorage.removeItem(tokenKey(playerId));

// The stored token, or a new registration under the trainer's name. Returns undefined when the
// server can't register them (e.g. it's down), and they play as a guest instead.
export const getBattleToken = async (playerId: string, name: string): Promise<string | undefined> => {
    const stored = localStorage.getItem(tokenKey(playerId));
    if (stored) return stored;
    try {
        const response = await fetch(`${BATTLE_SERVER_URL}/api/players`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: name.slice(0, 24) }),
        });
        if (!response.ok) return undefined;
        const { token } = (await response.json()) as { token?: string };
        if (!token) return undefined;
        localStorage.setItem(tokenKey(playerId), token);
        return token;
    } catch {
        return undefined;
    }
};
