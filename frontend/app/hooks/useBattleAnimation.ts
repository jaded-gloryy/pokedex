import { useCallback, useEffect, useRef, useState } from "react";
import type { spriteAnim } from "~/components/pokemonSprite";
import type { battlePokemon } from "~/types";

export type battleSide = "player" | "opponent";

// How an attack turned out, which decides what plays at the target.
// hit: the hit step that follows does the impact. status: a sparkle on the target.
// immune: fizzles into a grey puff. failed: a puff on the attacker, no effect travels.
// miss: the effect flies but nothing happens. self: a sparkle on the attacker (protect, endure).
export type attackOutcome = "hit" | "status" | "immune" | "failed" | "miss" | "self";

// One beat of a turn, in the order it happened. `text` is added to the text box as the beat plays.
export type battleStep =
    | { kind: "say"; text: string }
    | { kind: "pause"; ms?: number }
    | {
        kind: "attack";
        side: battleSide;   // the attacker
        moveType?: string;
        damageClass?: string | null;
        outcome: attackOutcome;
        text?: string;
    }
    | {
        kind: "hit";
        side: battleSide;   // the one that's hit
        damage: number;
        hp: number;         // hp left afterwards
        effectiveness?: number;
        critical?: boolean;
        moveType?: string;
        physical?: boolean; // slash marks on the target
        text?: string;
    }
    | { kind: "hp"; side: battleSide; hp: number; text?: string }
    | { kind: "faint"; side: battleSide; text?: string }
    | { kind: "switch"; side: battleSide; pokemon: battlePokemon; text?: string };

export type floatText = { id: number; text: string; tone: "damage" | "super" | "critical" | "weak" };

export type sideView = {
    pokemon: battlePokemon | undefined;
    anim: spriteAnim;
    animKey: number;
    floats: floatText[];
}

// What's drawn over the battlefield, between and on the sprites.
export type battleEffect =
    | { id: number; kind: "orb"; from: battleSide; moveType?: string }
    | { id: number; kind: "bolt"; from: battleSide; moveType?: string }
    | { id: number; kind: "impact"; at: battleSide; moveType?: string; big: boolean; physical: boolean }
    | { id: number; kind: "sparkle"; at: battleSide; moveType?: string }
    | { id: number; kind: "puff"; at: battleSide };

type newEffect = battleEffect extends infer e ? (e extends battleEffect ? Omit<e, "id"> : never) : never;

type animationState = {
    playing: boolean;
    sides: Record<battleSide, sideView>;
    messages: string[];
    effects: battleEffect[];
    shake: { id: number; big: boolean } | null;
}

const idleView = (pokemon: battlePokemon | undefined): sideView => ({
    pokemon,
    anim: pokemon?.fainted ? "fainted" : "idle",
    animKey: 0,
    floats: [],
});

const initial: animationState = {
    playing: false,
    sides: { player: idleView(undefined), opponent: idleView(undefined) },
    messages: [],
    effects: [],
    shake: null,
};

// How long each beat holds, in ms, modelled on Battle Lab. Text beats need time to be read
// even when animations are off. A tap or key press skips the rest of the beat.
const timings = {
    say: 1000,
    used: 650,      // "X used Y!" before the move goes off
    orb: 560,
    bolt: 450,
    lunge: 540,
    hit: 1150,      // impact, blink and the hp drain with its ghost bar
    hp: 900,
    sparkle: 750,
    puff: 600,
    faint: 1100,
    switch: 800,
    pause: 400,     // between one pokemon's attack and the next
};
const reducedTimings: typeof timings = {
    say: 900, used: 600, orb: 0, bolt: 0, lunge: 0, hit: 600, hp: 500, sparkle: 0, puff: 0, faint: 500, switch: 500, pause: 300,
};
// How long effects stay drawn before they're removed (their animations end sooner)
const effectLife = 1000;

const prefersReducedMotion = () =>
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

let nextId = 1;

// Plays a turn's steps one after another on top of the battle's final state. While it plays,
// read `sides`, `messages` and `effects` instead of the battle; once done the battle shows as it is.
// `play` resolves with every line of the text box once the turn has played, or null if it was cut off.
export const useBattleAnimation = () => {
    const [state, setState] = useState<animationState>(initial);
    // Bumped to stop a turn that's playing, e.g. when the page goes away or a new turn starts
    const run = useRef(0);
    // Ends the beat that's waiting, for skipping ahead
    const skipBeat = useRef<(() => void) | null>(null);

    useEffect(() => () => { run.current += 1; }, []);

    const play = useCallback(async (
        steps: battleStep[],
        start: { player?: battlePokemon; opponent?: battlePokemon },
        startMessages: string[] = [],
    ): Promise<string[] | null> => {
        const id = ++run.current;
        const live = () => run.current === id;
        const reduced = prefersReducedMotion();
        const time = reduced ? reducedTimings : timings;
        const lines = [...startMessages];
        const wait = (ms: number) => new Promise<void>((resolve) => {
            if (ms <= 0) return resolve();
            const done = () => { clearTimeout(timer); skipBeat.current = null; resolve(); };
            const timer = setTimeout(done, ms);
            skipBeat.current = done;
        });

        setState({
            playing: true,
            sides: { player: idleView(start.player), opponent: idleView(start.opponent) },
            messages: [...lines],
            effects: [],
            shake: null,
        });

        const update = (fn: (current: animationState) => animationState) => {
            if (live()) setState(fn);
        };
        const setSide = (side: battleSide, fn: (view: sideView) => Partial<sideView>) =>
            update((s) => ({ ...s, sides: { ...s.sides, [side]: { ...s.sides[side], ...fn(s.sides[side]) } } }));
        const animate = (side: battleSide, anim: spriteAnim) =>
            setSide(side, (v) => ({ anim, animKey: v.animKey + 1 }));
        const say = (text: string | undefined) => {
            if (!text) return;
            lines.push(text);
            update((s) => ({ ...s, messages: [...lines] }));
        };
        const setHp = (side: battleSide, hp: number) =>
            setSide(side, (v) => ({ pokemon: v.pokemon && { ...v.pokemon, currentHp: hp } }));
        const addFloat = (side: battleSide, text: string, tone: floatText["tone"]) => {
            const float = { id: nextId++, text, tone };
            setSide(side, (v) => ({ floats: [...v.floats, float] }));
            setTimeout(() => setSide(side, (v) => ({ floats: v.floats.filter((f) => f.id !== float.id) })), 1300);
        };
        const addEffect = (effect: newEffect) => {
            // With reduced motion only the text and hp show what happened
            if (reduced) return;
            const withId = { ...effect, id: nextId++ } as battleEffect;
            update((s) => ({ ...s, effects: [...s.effects, withId] }));
            setTimeout(() => update((s) => ({ ...s, effects: s.effects.filter((e) => e.id !== withId.id) })), effectLife);
        };
        const shake = (big: boolean) => !reduced && update((s) => ({ ...s, shake: { id: nextId++, big } }));
        const other = (side: battleSide): battleSide => (side === "player" ? "opponent" : "player");

        for (const step of steps) {
            if (!live()) return null;
            switch (step.kind) {
                case "say":
                    say(step.text);
                    await wait(time.say);
                    break;
                case "pause":
                    await wait(step.ms ?? time.pause);
                    break;
                case "attack": {
                    say(step.text);
                    await wait(time.used);
                    if (!live()) return null;
                    const target = other(step.side);
                    if (step.outcome === "failed") {
                        addEffect({ kind: "puff", at: step.side });
                        await wait(time.puff);
                        break;
                    }
                    if (step.outcome === "self") {
                        addEffect({ kind: "sparkle", at: step.side, moveType: step.moveType });
                        await wait(time.sparkle);
                        break;
                    }
                    if (step.damageClass === "physical") {
                        animate(step.side, "lunge");
                        await wait(time.lunge);
                        animate(step.side, "idle");
                    } else if (step.moveType === "electric") {
                        addEffect({ kind: "bolt", from: step.side, moveType: step.moveType });
                        await wait(time.bolt);
                    } else {
                        addEffect({ kind: "orb", from: step.side, moveType: step.moveType });
                        await wait(time.orb);
                    }
                    if (step.outcome === "status") {
                        addEffect({ kind: "sparkle", at: target, moveType: step.moveType });
                        await wait(time.sparkle);
                    } else if (step.outcome === "immune") {
                        addEffect({ kind: "puff", at: target });
                        await wait(time.puff);
                    }
                    break;
                }
                case "hit": {
                    say(step.text);
                    const effectiveness = step.effectiveness ?? 1;
                    const big = Boolean(step.critical) || effectiveness > 1;
                    addEffect({ kind: "impact", at: step.side, moveType: step.moveType, big, physical: Boolean(step.physical) });
                    shake(big);
                    animate(step.side, "hit");
                    if (step.damage > 0) addFloat(step.side, String(step.damage), effectiveness > 1 ? "super" : "damage");
                    if (effectiveness > 1) addFloat(step.side, "Super effective!", "super");
                    else if (effectiveness < 1 && effectiveness > 0) addFloat(step.side, "Not very effective", "weak");
                    if (step.critical) addFloat(step.side, "Critical!", "critical");
                    setHp(step.side, step.hp);
                    await wait(time.hit);
                    animate(step.side, "idle");
                    break;
                }
                case "hp":
                    say(step.text);
                    setHp(step.side, step.hp);
                    await wait(time.hp);
                    break;
                case "faint":
                    say(step.text);
                    setSide(step.side, (v) => ({ anim: "faint", animKey: v.animKey + 1, pokemon: v.pokemon && { ...v.pokemon, currentHp: 0, fainted: true } }));
                    await wait(time.faint);
                    setSide(step.side, () => ({ anim: "fainted" }));
                    break;
                case "switch":
                    say(step.text);
                    setSide(step.side, (v) => ({ pokemon: step.pokemon, anim: "enter", animKey: v.animKey + 1, floats: [] }));
                    await wait(time.switch);
                    animate(step.side, "idle");
                    break;
            }
        }
        if (!live()) return null;
        update((s) => ({ ...s, playing: false, effects: [], shake: null }));
        return lines;
    }, []);

    // Drops a turn that's playing, so the battle shows as it is.
    const stop = useCallback(() => {
        run.current += 1;
        skipBeat.current?.();
        setState((s) => ({ ...s, playing: false, effects: [], shake: null }));
    }, []);

    // Ends the current beat early, like pressing A in the games.
    const skip = useCallback(() => skipBeat.current?.(), []);

    return { ...state, play, stop, skip };
};
