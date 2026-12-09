import type { battleSide, battleStep } from "~/hooks/useBattleAnimation";
import { describeEventLines } from "~/hooks/useOnlineBattle";
import { toBattler } from "~/net/battler";
import type { battleEvent, sideId, snapshot } from "~/net/protocol";

// Turns a battle server turn into animation steps. The server already sends what happened
// in order (move, miss/immune/hit, faint, switch), with the text box lines to match.
export const onlineTurnSteps = (events: battleEvent[], before: snapshot, after: snapshot, you: sideId): battleStep[] => {
    const sideOf = (side: sideId): battleSide => (side === you ? "player" : "opponent");
    const described = describeEventLines(events, before, after, you);

    return described.flatMap(({ event, line }, i): battleStep[] => {
        const side = sideOf(event.side);
        switch (event.kind) {
            case "switch": {
                const fighter = after.sides[event.side].fighters[event.slot];
                if (!fighter) return [{ kind: "say", text: line }];
                // It comes in with the hp it had before this turn, not after it
                const earlier = before.sides[event.side].fighters[event.slot];
                const pokemon = { ...toBattler(fighter, event.slot), currentHp: earlier?.hp ?? fighter.hp, fainted: false };
                return [{ kind: "switch", side, pokemon, text: line }];
            }
            case "move": {
                // A miss or an immune target shows no attack, as in the games
                const next = described[i + 1]?.event;
                if (next?.kind === "miss" || next?.kind === "immune") return [{ kind: "say", text: line }];
                return [{ kind: "attack", side, moveType: event.moveType, damageClass: event.damageClass ?? "special", text: line }];
            }
            case "hit":
                return [{ kind: "hit", side, damage: event.damage, hp: event.hp, effectiveness: event.effectiveness, critical: event.critical, text: line }];
            case "faint":
                return [{ kind: "faint", side, text: line }];
            default:
                return [{ kind: "say", text: line }];
        }
    });
};
