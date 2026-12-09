import { useCallback, useEffect, useRef, useState } from "react";
import type { spriteAnim } from "~/components/pokemonSprite";
import type { battlePokemon } from "~/types";

export type battleSide = "player" | "opponent";

// One beat of a turn, in the order it happened. `text` is added to the text box as the
// beat plays; with `replace` it replaces the last line (e.g. "X used Y!" becomes the full result).
export type battleStep =
    | { kind: "say"; text: string; replace?: boolean }
    | { kind: "attack"; side: battleSide; moveType?: string; damageClass?: string | null; text?: string }
    | {
        kind: "hit";
        side: battleSide;   // the one that's hit
        damage: number;
        hp: number;         // hp left afterwards
        effectiveness?: number;
        critical?: boolean;
        text?: string;
        replace?: boolean;
    }
    | { kind: "hp"; side: battleSide; hp: number; text?: string; replace?: boolean }
    | { kind: "faint"; side: battleSide; text?: string; replace?: boolean }
    | { kind: "switch"; side: battleSide; pokemon: battlePokemon; text?: string; replace?: boolean };

export type floatText = { id: number; text: string; tone: "damage" | "super" | "critical" | "weak" };

export type sideView = {
    pokemon: battlePokemon | undefined;
    anim: spriteAnim;
    animKey: number;
    floats: floatText[];
}

export type projectile = { id: number; from: battleSide; moveType?: string };

type animationState = {
    playing: boolean;
    sides: Record<battleSide, sideView>;
    messages: string[];
    projectile: projectile | null;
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
    projectile: null,
};

// How long each beat holds, in ms. The text box needs time to be read even when
// animations are off.
const timings = {
    say: 1000,
    lunge: 560,
    projectile: 560,
    hit: 900,
    hp: 800,
    faint: 1100,
    switch: 800,
};
const reducedTimings: typeof timings = { say: 800, lunge: 0, projectile: 0, hit: 700, hp: 600, faint: 600, switch: 600 };

const prefersReducedMotion = () =>
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

let nextId = 1;

// Plays a turn's steps one after another on top of the battle's final state. While it plays,
// read `sides` and `messages` instead of the battle; once done the battle shows as it is.
export const useBattleAnimation = () => {
    const [state, setState] = useState<animationState>(initial);
    // Bumped to stop a turn that's playing, e.g. when the page goes away or a new turn starts
    const run = useRef(0);

    useEffect(() => () => { run.current += 1; }, []);

    const play = useCallback(async (
        steps: battleStep[],
        start: { player?: battlePokemon; opponent?: battlePokemon },
        startMessages: string[] = [],
    ) => {
        const id = ++run.current;
        const live = () => run.current === id;
        const time = prefersReducedMotion() ? reducedTimings : timings;
        const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

        setState({
            playing: true,
            sides: { player: idleView(start.player), opponent: idleView(start.opponent) },
            messages: startMessages,
            projectile: null,
        });

        const update = (fn: (current: animationState) => animationState) => {
            if (live()) setState(fn);
        };
        const setSide = (side: battleSide, fn: (view: sideView) => Partial<sideView>) =>
            update((s) => ({ ...s, sides: { ...s.sides, [side]: { ...s.sides[side], ...fn(s.sides[side]) } } }));
        const animate = (side: battleSide, anim: spriteAnim) =>
            setSide(side, (v) => ({ anim, animKey: v.animKey + 1 }));
        const say = (text: string | undefined, replace = false) => {
            if (!text) return;
            update((s) => ({ ...s, messages: replace && s.messages.length ? [...s.messages.slice(0, -1), text] : [...s.messages, text] }));
        };
        const setHp = (side: battleSide, hp: number) =>
            setSide(side, (v) => ({ pokemon: v.pokemon && { ...v.pokemon, currentHp: hp } }));
        const addFloat = (side: battleSide, text: string, tone: floatText["tone"]) => {
            const float = { id: nextId++, text, tone };
            setSide(side, (v) => ({ floats: [...v.floats, float] }));
            setTimeout(() => setSide(side, (v) => ({ floats: v.floats.filter((f) => f.id !== float.id) })), 1300);
        };

        for (const step of steps) {
            if (!live()) return;
            switch (step.kind) {
                case "say":
                    say(step.text, step.replace);
                    await wait(time.say);
                    break;
                case "attack": {
                    say(step.text);
                    // Give the text a beat before the move goes off
                    await wait(time.say * 0.5);
                    if (step.damageClass === "physical") {
                        animate(step.side, "lunge");
                        await wait(time.lunge);
                    } else {
                        update((s) => ({ ...s, projectile: { id: nextId++, from: step.side, moveType: step.moveType } }));
                        await wait(time.projectile);
                        update((s) => ({ ...s, projectile: null }));
                    }
                    animate(step.side, "idle");
                    break;
                }
                case "hit": {
                    say(step.text, step.replace);
                    animate(step.side, "hit");
                    if (step.damage > 0) addFloat(step.side, String(step.damage), (step.effectiveness ?? 1) > 1 ? "super" : "damage");
                    if ((step.effectiveness ?? 1) > 1) addFloat(step.side, "Super effective!", "super");
                    else if ((step.effectiveness ?? 1) < 1 && (step.effectiveness ?? 1) > 0) addFloat(step.side, "Not very effective", "weak");
                    if (step.critical) addFloat(step.side, "Critical!", "critical");
                    setHp(step.side, step.hp);
                    await wait(time.hit);
                    animate(step.side, "idle");
                    break;
                }
                case "hp":
                    say(step.text, step.replace);
                    setHp(step.side, step.hp);
                    await wait(time.hp);
                    break;
                case "faint":
                    say(step.text, step.replace);
                    setSide(step.side, (v) => ({ anim: "faint", animKey: v.animKey + 1, pokemon: v.pokemon && { ...v.pokemon, currentHp: 0, fainted: true } }));
                    await wait(time.faint);
                    setSide(step.side, () => ({ anim: "fainted" }));
                    break;
                case "switch":
                    say(step.text, step.replace);
                    setSide(step.side, (v) => ({ pokemon: step.pokemon, anim: "enter", animKey: v.animKey + 1, floats: [] }));
                    await wait(time.switch);
                    animate(step.side, "idle");
                    break;
            }
        }
        update((s) => ({ ...s, playing: false, projectile: null }));
    }, []);

    // Drops a turn that's playing, so the battle shows as it is.
    const stop = useCallback(() => {
        run.current += 1;
        setState((s) => ({ ...s, playing: false, projectile: null }));
    }, []);

    return { ...state, play, stop };
};
