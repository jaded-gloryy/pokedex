import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import BattleEffects, { type spriteCenters } from "~/components/battle/battleEffects";
import type { battleEffect } from "~/hooks/useBattleAnimation";

type battlefieldProps = {
    children: ReactNode;
    // Attack effects drawn between and on the sprites
    effects?: battleEffect[];
    // Shakes the field on a hit; a new id shakes it again
    shake?: { id: number; big: boolean } | null;
    // Tapping the field skips ahead while a turn plays
    onTap?: () => void;
}

// The framed arena. Children are the rows: opponent on top, the player below.
const Battlefield = ({ children, effects = [], shake, onTap }: battlefieldProps) => {
    const ref = useRef<HTMLElement>(null);
    const [centers, setCenters] = useState<spriteCenters | null>(null);

    // Where each sprite's middle is, inside the frame, since the rows wrap on narrow screens.
    // Also sets --gap-x/--gap-y (player to opponent) so lunges cover a quarter of the real distance.
    const measure = useCallback(() => {
        const field = ref.current;
        if (!field) return;
        const origin = field.getBoundingClientRect();
        const center = (side: string) => {
            const sprite = field.querySelector(`[data-battler-sprite="${side}"] [data-sprite-box]`);
            if (!sprite) return null;
            const box = sprite.getBoundingClientRect();
            return {
                x: box.left - origin.left - field.clientLeft + box.width / 2,
                y: box.top - origin.top - field.clientTop + box.height * 0.55,
            };
        };
        const player = center("player"), opponent = center("opponent");
        if (!player || !opponent) return;
        field.style.setProperty("--gap-x", `${opponent.x - player.x}px`);
        field.style.setProperty("--gap-y", `${opponent.y - player.y}px`);
        setCenters((current) =>
            current && current.player.x === player.x && current.player.y === player.y
                && current.opponent.x === opponent.x && current.opponent.y === opponent.y
                ? current : { player, opponent });
    }, []);

    useLayoutEffect(measure, [measure, effects]);
    useEffect(() => {
        const field = ref.current;
        if (!field || typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver(measure);
        observer.observe(field);
        return () => observer.disconnect();
    }, [measure]);

    // Restarts the shake animation without remounting the field
    useEffect(() => {
        const field = ref.current;
        if (!field || !shake) return;
        field.classList.remove("animate-field-shake", "animate-field-shake-big");
        void field.offsetWidth;
        field.classList.add(shake.big ? "animate-field-shake-big" : "animate-field-shake");
    }, [shake]);

    return (
        <section
            ref={ref}
            aria-label="Battlefield"
            data-battle-anim
            onClick={onTap}
            className="relative flex flex-col gap-4 rounded-md border-8 border-brick bg-sand p-6 shadow-[inset_0_0_0_4px_var(--color-sand),inset_0_0_0_6px_var(--color-umber)] sm:p-8"
        >
            {children}
            <BattleEffects effects={effects} centers={centers} />
        </section>
    );
};

export default Battlefield;
