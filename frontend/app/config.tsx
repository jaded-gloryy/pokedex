export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000"

// Stands in for the [GAME TITLE] placeholder in the design until the game has a name.
export const GAME_TITLE = "Pokédex"

// The Battle Lab battle server for online battles. Set VITE_BATTLE_SERVER to use a local one,
// e.g. http://localhost:8787 from `npm run dev:server` in baranovalabs/pokemon-battle-lab.
export const BATTLE_SERVER_URL = import.meta.env.VITE_BATTLE_SERVER ?? "https://battle.baranova.tech"
