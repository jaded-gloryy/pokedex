import type { battleSide, battleStep } from "~/hooks/useBattleAnimation";
import { describeEventLines } from "~/hooks/useOnlineBattle";
import { toBattler } from "~/net/battler";
import type { battleEvent, sideId, snapshot } from "~/net/protocol";

const sentences = (line: string) => (line.match(/[^.!?]+[.!?]+/g) ?? [line]).map((s) => s.trim()).filter(Boolean);

// Turns a battle server turn into animation beats. The server already sends what happened
// in order (move, miss/immune/hit, faint, switch), with the text box lines to match.
export const onlineTurnSteps = (events: battleEvent[], before: snapshot, after: snapshot, you: sideId): battleStep[] => {
    const sideOf = (side: sideId): battleSide => (side === you ? "player" : "opponent");
    const described = describeEventLines(events, before, after, you);
    // The move that's playing, for the impact's colour and slash marks
    let lastMove: { type?: string; physical: boolean } = { physical: false };

    const steps: battleStep[] = [];
    described.forEach(({ event, line }, i) => {
        const side = sideOf(event.side);
        switch (event.kind) {
            case "switch": {
                const fighter = after.sides[event.side].fighters[event.slot];
                if (!fighter) {
                    steps.push({ kind: "say", text: line });
                    break;
                }
                // It comes in with the hp it had before this turn, not after it
                const earlier = before.sides[event.side].fighters[event.slot];
                const pokemon = { ...toBattler(fighter, event.slot), currentHp: earlier?.hp ?? fighter.hp, fainted: false };
                steps.push({ kind: "switch", side, pokemon, text: line }, { kind: "pause" });
                break;
            }
            case "move": {
                const next = described[i + 1]?.event;
                const damageClass = event.damageClass ?? "special";
                lastMove = { type: event.moveType, physical: damageClass === "physical" };
                // A pause before each pokemon's move after the first
                if (steps.length && steps[steps.length - 1].kind !== "pause") steps.push({ kind: "pause" });
                steps.push({
                    kind: "attack",
                    side,
                    moveType: event.moveType,
                    damageClass,
                    outcome: next?.kind === "miss" ? "miss" : next?.kind === "immune" ? "immune" : "hit",
                    text: line,
                });
                break;
            }
            case "hit": {
                // The impact and hp drain first, then "A critical hit!", "It's super effective!" and
                // the damage as their own beats
                steps.push({
                    kind: "hit",
                    side,
                    damage: event.damage,
                    hp: event.hp,
                    effectiveness: event.effectiveness,
                    critical: event.critical,
                    moveType: lastMove.type,
                    physical: lastMove.physical,
                });
                for (const text of sentences(line)) steps.push({ kind: "say", text });
                break;
            }
            case "faint":
                steps.push({ kind: "faint", side, text: line });
                break;
            default:
                steps.push({ kind: "say", text: line });
        }
    });
    if (steps[steps.length - 1]?.kind === "pause") steps.pop();
    return steps;
};
