import { getMove } from "~/api";
import { MAX_MOVES, type teamMember } from "~/net/protocol";
import type { pokemon } from "~/types";

// Every pokedex pokemon fights at level 50, so that's the level sent to the battle server.
export const ONLINE_LEVEL = 50;

// The battle server doesn't support status moves (no damage) yet.
const isDamaging = async (name: string) => {
    try {
        const move = await getMove(name);
        return Boolean(move.power) && move.damageClass !== "status";
    } catch {
        // Let the server decide if PokeAPI is unreachable from here
        return true;
    }
};

// The saved team as the battle server takes it. Pokemon that know no damaging moves are left
// out and named in `skipped`, since the server would refuse the whole team.
export const toOnlineTeam = async (team: pokemon[]): Promise<{ team: teamMember[]; skipped: string[] }> => {
    const members: teamMember[] = [];
    const skipped: string[] = [];
    for (const pokemon of team) {
        const names = pokemon.learnedMoves.map((m) => m.name).slice(0, MAX_MOVES);
        const checks = await Promise.all(names.map(isDamaging));
        const moves = names.filter((_, i) => checks[i]);
        if (moves.length === 0) skipped.push(pokemon.name);
        else members.push({ species: pokemon.id, level: ONLINE_LEVEL, moves });
    }
    return { team: members, skipped };
};
