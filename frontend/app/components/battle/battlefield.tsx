import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { typeColor } from "~/components/typeTag";
import type { projectile } from "~/hooks/useBattleAnimation";

type battlefieldProps = {
    children: ReactNode;
    // A special move flying from one sprite to the other
    projectile?: projectile | null;
}

type flight = { id: number; x: number; y: number; dx: number; dy: number; color: string };

// The framed arena. Children are the rows: opponent on top, the player below.
const Battlefield = ({ children, projectile }: battlefieldProps) => {
    const ref = useRef<HTMLElement>(null);
    const [flight, setFlight] = useState<flight | null>(null);

    // Measures where the two sprites are, since the rows wrap on narrow screens
    useLayoutEffect(() => {
        const field = ref.current;
        if (!projectile || !field) {
            setFlight(null);
            return;
        }
        const center = (side: string) => {
            const el = field.querySelector(`[data-battler-sprite="${side}"]`);
            if (!el) return null;
            const box = el.getBoundingClientRect();
            const origin = field.getBoundingClientRect();
            return { x: box.left - origin.left + box.width / 2, y: box.top - origin.top + box.height * 0.45 };
        };
        const from = center(projectile.from);
        const to = center(projectile.from === "player" ? "opponent" : "player");
        if (!from || !to) return;
        setFlight({ id: projectile.id, x: from.x, y: from.y, dx: to.x - from.x, dy: to.y - from.y, color: typeColor(projectile.moveType) });
    }, [projectile]);

    return (
        <section
            ref={ref}
            aria-label="Battlefield"
            className="relative flex flex-col gap-4 rounded-md border-8 border-brick bg-sand p-6 shadow-[inset_0_0_0_4px_var(--color-sand),inset_0_0_0_6px_var(--color-umber)] sm:p-8"
        >
            {children}
            {flight && (
                <span
                    key={flight.id}
                    aria-hidden="true"
                    data-battle-anim
                    className="pointer-events-none absolute z-30 size-3 animate-projectile"
                    style={{
                        left: flight.x - 6,
                        top: flight.y - 6,
                        background: flight.color,
                        // A pixel trail behind the shot, pointing back where it came from
                        boxShadow: `${Math.sign(-flight.dx) * 10}px ${Math.sign(-flight.dy) * 5}px 0 -2px ${flight.color}, ${Math.sign(-flight.dx) * 20}px ${Math.sign(-flight.dy) * 10}px 0 -4px ${flight.color}, 0 0 0 2px var(--color-ink)`,
                        ["--dx" as string]: `${flight.dx}px`,
                        ["--dy" as string]: `${flight.dy}px`,
                    }}
                />
            )}
        </section>
    );
};

export default Battlefield;
