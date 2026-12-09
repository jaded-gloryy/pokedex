import type { battleSide, battleStep } from "~/hooks/useBattleAnimation";
import type { battle, battleEvent, battlePokemon, hand } from "~/types";

type summary = { id: number; name: string; currentHp: number; maxHp: number };

// What the server reports for one attack (see resolveAttack in the battle controller).
type attackDetails = {
    skipped?: boolean;
    message?: string;
    outcome?: "hit" | "miss" | "failed" | "protect" | "protected" | "endure" | "status" | "no-effect" | null;
    damageDealt?: number;
    typeMultiplier?: number;
    critical?: boolean;
    move?: { name: string; type?: string; damageClass?: string | null };
    attacker?: summary | null;
    defender?: summary | null;
};

const activeOf = (hand: hand | undefined) => hand?.team.find((p) => p.id === hand.activePokemonId);

// Turns a computer battle's turn events into animation steps. `before` is the battle as it
// was shown going into the turn and `after` the battle the server sent back. `describe` gives
// the text box line for events that don't come with one the player should read (switches etc).
export const computerTurnSteps = (
    events: battleEvent[],
    before: battle,
    after: battle,
    playerId: string,
    describe: (event: battleEvent) => string | null,
): battleStep[] => {
    const sideOf = (id: string): battleSide => (id === playerId ? "player" : "opponent");
    const other = (side: battleSide): battleSide => (side === "player" ? "opponent" : "player");
    // Hp as shown so far, so recoil and healing only animate when they change something
    const shownHp: Record<battleSide, number | undefined> = { player: undefined, opponent: undefined };
    for (const hand of Object.values(before.players)) shownHp[sideOf(hand.playerId)] = activeOf(hand)?.currentHp;

    const steps: battleStep[] = [];
    for (const event of events) {
        const side = sideOf(event.playerId);
        const text = describe(event) ?? undefined;

        if (event.action === "switch") {
            const id = event.details.to as number;
            const incoming = after.players[event.playerId]?.team.find((p) => p.id === id);
            if (!incoming) {
                if (text) steps.push({ kind: "say", text });
                continue;
            }
            // Show it with the hp it came in with, not what it has after the rest of the turn
            const earlier = before.players[event.playerId]?.team.find((p) => p.id === id);
            const pokemon: battlePokemon = { ...incoming, currentHp: earlier?.currentHp ?? incoming.currentHp, fainted: false };
            shownHp[side] = pokemon.currentHp;
            steps.push({ kind: "switch", side, pokemon, text });
            continue;
        }

        if (event.action === "attack") {
            const d = event.details as attackDetails;
            if (d.skipped || !d.move) {
                if (text) steps.push({ kind: "say", text });
                continue;
            }
            const foe = other(side);
            const used = `${d.attacker?.name ?? "It"} used ${d.move.name}!`;
            const lands = d.outcome === "hit" || d.outcome === "status";
            steps.push(lands
                ? { kind: "attack", side, moveType: d.move.type, damageClass: d.move.damageClass, text: used }
                : { kind: "say", text: used });

            if (d.outcome === "hit" && d.defender) {
                steps.push({
                    kind: "hit",
                    side: foe,
                    damage: d.damageDealt ?? 0,
                    hp: d.defender.currentHp,
                    effectiveness: d.typeMultiplier,
                    critical: d.critical,
                    text,
                    replace: true,
                });
                shownHp[foe] = d.defender.currentHp;
            } else if (text) {
                steps.push({ kind: "say", text, replace: true });
            }
            // Recoil, drain and crash damage change the attacker's hp too
            if (d.attacker && d.attacker.currentHp !== shownHp[side]) {
                steps.push({ kind: "hp", side, hp: d.attacker.currentHp });
                shownHp[side] = d.attacker.currentHp;
            }
            if (d.defender && d.defender.currentHp === 0) steps.push({ kind: "faint", side: foe });
            if (d.attacker && d.attacker.currentHp === 0) steps.push({ kind: "faint", side });
            continue;
        }

        if (event.action === "residual") {
            const hp = Number(event.details.currentHp);
            steps.push({ kind: "hit", side, damage: Number(event.details.damage) || 0, hp, text });
            shownHp[side] = hp;
            if (event.details.fainted) steps.push({ kind: "faint", side });
            continue;
        }

        if (event.action === "item") {
            const target = Number(event.details.pokemonId);
            const active = activeOf(before.players[event.playerId]);
            if (active?.id === target && typeof event.details.currentHp === "number") {
                steps.push({ kind: "hp", side, hp: event.details.currentHp, text });
                shownHp[side] = event.details.currentHp;
            } else if (text) {
                steps.push({ kind: "say", text });
            }
            continue;
        }

        if (text) steps.push({ kind: "say", text });
    }
    return steps;
};
