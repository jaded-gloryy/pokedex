import type { attackOutcome, battleSide, battleStep } from "~/hooks/useBattleAnimation";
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

// "pikachu used thunderbolt. A critical hit! It's super effective! eevee took 12 damage."
// becomes ["A critical hit!", "It's super effective!", "eevee took 12 damage."]: what came after
// "X used Y", one sentence per beat. ", but it missed." comes through as "But it missed."
export const afterUsed = (message: string): string[] => {
    const match = message.match(/^.*? used [^.,!]+[.,!]?\s*(.*)$/);
    const rest = match ? match[1] : message;
    return (rest.match(/[^.!?]+[.!?]+/g) ?? (rest ? [rest] : []))
        // Names stay as the server writes them; only "but it missed." needs a capital
        .map((sentence) => sentence.trim().replace(/^but /, "But "))
        .filter(Boolean);
};

const outcomes: Record<NonNullable<attackDetails["outcome"]>, attackOutcome> = {
    hit: "hit",
    status: "status",
    "no-effect": "immune",
    protected: "immune",
    miss: "miss",
    failed: "failed",
    protect: "self",
    endure: "self",
};

// Turns a computer battle's turn events into animation beats, one pokemon's move at a time:
// "X used Y!", the move's effect, the impact and hp drain, then each result line on its own.
// `before` is the battle as it was shown going into the turn and `after` the battle the server
// sent back. `describe` gives the text box line for switches, items and the like.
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
    const pauseBetween = () => {
        if (steps.length && steps[steps.length - 1].kind !== "pause") steps.push({ kind: "pause" });
    };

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
            pauseBetween();
            continue;
        }

        if (event.action === "attack") {
            const d = event.details as attackDetails;
            if (d.skipped || !d.move) {
                if (text) steps.push({ kind: "say", text });
                pauseBetween();
                continue;
            }
            const foe = other(side);
            const attacker = d.attacker?.name ?? "It";
            const defender = d.defender?.name;
            const outcome = d.outcome ? outcomes[d.outcome] : "hit";
            steps.push({
                kind: "attack",
                side,
                moveType: d.move.type,
                damageClass: d.move.damageClass,
                outcome,
                text: `${attacker} used ${d.move.name}!`,
            });
            if (outcome === "hit" && d.defender) {
                steps.push({
                    kind: "hit",
                    side: foe,
                    damage: d.damageDealt ?? 0,
                    hp: d.defender.currentHp,
                    effectiveness: d.typeMultiplier,
                    critical: d.critical,
                    moveType: d.move.type,
                    physical: d.move.damageClass === "physical",
                });
                shownHp[foe] = d.defender.currentHp;
            }

            // The result, a sentence per beat. Faints and recoil play as they're told.
            let attackerHpShown = false;
            for (const sentence of afterUsed(d.message ?? "")) {
                if (/ fainted!$/.test(sentence)) {
                    const who = defender && sentence.toLowerCase().startsWith(defender.toLowerCase()) ? foe : side;
                    steps.push({ kind: "faint", side: who, text: sentence });
                } else if (/recoil|crashed|energy drained/.test(sentence) && d.attacker && d.attacker.currentHp !== shownHp[side]) {
                    steps.push({ kind: "hp", side, hp: d.attacker.currentHp, text: sentence });
                    shownHp[side] = d.attacker.currentHp;
                    attackerHpShown = true;
                } else {
                    steps.push({ kind: "say", text: sentence });
                }
            }
            // Any other change to the attacker's hp the message didn't call out
            if (!attackerHpShown && d.attacker && d.attacker.currentHp !== shownHp[side]) {
                steps.push({ kind: "hp", side, hp: d.attacker.currentHp });
                shownHp[side] = d.attacker.currentHp;
            }
            pauseBetween();
            continue;
        }

        if (event.action === "residual") {
            const hp = Number(event.details.currentHp);
            const status = String(event.details.status);
            const message = String(event.details.message ?? "");
            const [hurt, ...rest] = message.match(/[^.!?]+[.!?]+/g) ?? [message];
            steps.push({ kind: "hit", side, damage: Number(event.details.damage) || 0, hp, moveType: status === "burn" ? "fire" : "poison", text: hurt?.trim() });
            shownHp[side] = hp;
            if (event.details.fainted) steps.push({ kind: "faint", side, text: rest.join(" ").trim() || undefined });
            pauseBetween();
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
            pauseBetween();
            continue;
        }

        if (text) steps.push({ kind: "say", text });
    }
    // No pause needed after the last beat
    if (steps[steps.length - 1]?.kind === "pause") steps.pop();
    return steps;
};
