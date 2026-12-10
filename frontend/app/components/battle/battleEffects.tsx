import { useMemo, type CSSProperties } from "react";
import { typeColor } from "~/components/typeTag";
import type { battleEffect, battleSide } from "~/hooks/useBattleAnimation";

export type point = { x: number; y: number };
export type spriteCenters = Record<battleSide, point>;

const other = (side: battleSide): battleSide => (side === "player" ? "opponent" : "player");
const lighter = (color: string) => `color-mix(in srgb, ${color} 50%, white)`;
const cream = "var(--color-cream)";
const random = (min: number, max: number) => min + Math.random() * (max - min);

// A sine-like arc from one sprite to the other, bowing upward
const arcPath = (from: point, to: point) => {
    const lift = 60 + Math.abs(to.x - from.x) * 0.12;
    const cx = (from.x + to.x) / 2, cy = Math.min(from.y, to.y) - lift;
    return `M ${from.x} ${from.y} Q ${cx} ${cy} ${to.x} ${to.y}`;
};

// Pixel squares flying out from a point. Made once per effect so they don't jump on re-render.
const useParticles = (count: number, minDist: number, maxDist: number, colors: string[], life: [number, number]) =>
    useMemo(() => Array.from({ length: count }, (_, i) => {
        const angle = random(0, Math.PI * 2), dist = random(minDist, maxDist);
        return {
            size: i % 3 === 0 ? 6 : 4,
            color: colors[i % colors.length],
            px: Math.cos(angle) * dist,
            py: Math.sin(angle) * dist * 0.7,
            life: random(life[0], life[1]),
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }), []);

const Particles = ({ at, particles }: { at: point; particles: ReturnType<typeof useParticles> }) => (
    <>
        {particles.map((p, i) => (
            <span
                key={i}
                className="absolute animate-particle"
                style={{
                    left: at.x - p.size / 2, top: at.y - p.size / 2, width: p.size, height: p.size, background: p.color,
                    boxShadow: "0 0 0 1px var(--color-ink)",
                    "--px": `${p.px}px`, "--py": `${p.py}px`, "--life": `${p.life}ms`,
                } as CSSProperties}
            />
        ))}
    </>
);

const Ring = ({ at, color, width, delay = 0 }: { at: point; color: string; width: number; delay?: number }) => (
    <span
        className="absolute animate-ring rounded-[50%] border-[3px]"
        style={{
            left: at.x - width / 2, top: at.y - width * 0.22, width, height: width * 0.44, borderColor: color, animationDelay: `${delay}ms`,
            boxShadow: "0 0 0 1px var(--color-ink), inset 0 0 0 1px var(--color-ink)",
        }}
    />
);

// A special move: a pixel orb with a short trail riding an arc, and the arc line drawn behind it.
const Orb = ({ from, to, color }: { from: point; to: point; color: string }) => {
    const d = arcPath(from, to);
    const ride = (size: number, fill: string, delay: number): CSSProperties => ({
        width: size, height: size, background: fill, offsetPath: `path('${d}')`, offsetRotate: "0deg", animationDelay: `${delay}ms`,
    });
    return (
        <>
            <svg className="absolute inset-0 size-full overflow-visible">
                <path d={d} pathLength={1} fill="none" stroke={color} strokeWidth={4} strokeDasharray="1" strokeLinecap="square" className="animate-arc-draw" />
            </svg>
            <span className="absolute left-0 top-0 animate-arc-travel" style={ride(6, lighter(color), 120)} />
            <span className="absolute left-0 top-0 animate-arc-travel" style={ride(10, lighter(color), 80)} />
            <span className="absolute left-0 top-0 animate-arc-travel" style={ride(14, color, 40)} />
            <span
                className="absolute left-0 top-0 animate-arc-travel"
                style={{ ...ride(22, color, 0), boxShadow: `0 0 0 2px var(--color-ink), 0 0 0 7px color-mix(in srgb, ${color} 35%, transparent)` }}
            />
            <span className="absolute left-0 top-0 animate-arc-travel" style={ride(8, cream, 0)} />
        </>
    );
};

// An electric move: a jagged bolt that flashes three times.
const Bolt = ({ from, to, color }: { from: point; to: point; color: string }) => {
    const points = useMemo(() => {
        // Zigzags across the line between the two sprites
        const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy) || 1;
        const nx = -dy / length, ny = dx / length;
        const pts = [from];
        for (let i = 1; i < 9; i++) {
            const t = i / 9, swing = (i % 2 ? 1 : -1) * random(18, 34);
            pts.push({ x: from.x + dx * t + nx * swing, y: from.y + dy * t + ny * swing });
        }
        pts.push(to);
        return pts.map((p) => `${p.x},${p.y}`).join(" ");
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return (
        <svg className="absolute inset-0 size-full animate-bolt overflow-visible">
            <polyline points={points} fill="none" stroke={color} strokeOpacity={0.35} strokeWidth={16} strokeLinejoin="miter" />
            <polyline points={points} fill="none" stroke="var(--color-ink)" strokeWidth={8} strokeLinejoin="miter" />
            <polyline points={points} fill="none" stroke={color} strokeWidth={5} strokeLinejoin="miter" />
            <polyline points={points} fill="none" stroke={cream} strokeWidth={2} strokeLinejoin="miter" />
        </svg>
    );
};

// Lands on the target: a burst of pixels, a ring at its feet and, for physical moves, three slashes.
const Impact = ({ at, color, big, physical }: { at: point; color: string; big: boolean; physical: boolean }) => {
    const particles = useParticles(big ? 18 : 12, big ? 70 : 50, big ? 150 : 110, [color, lighter(color), cream], [300, 800]);
    return (
        <>
            <Ring at={at} color={color} width={big ? 240 : 180} />
            {big && <Ring at={at} color={cream} width={140} delay={60} />}
            <Particles at={at} particles={particles} />
            {physical && (
                <svg className="absolute inset-0 size-full overflow-visible">
                    {[0, 1, 2].map((i) => {
                        const r = 46 + i * 9, x = at.x + (i - 1) * 14, y = at.y - 6;
                        const d = `M ${x - r * 0.7} ${y - r * 0.7} A ${r} ${r} 0 0 0 ${x + r * 0.7} ${y + r * 0.7}`;
                        const slash = { pathLength: 1, fill: "none", strokeDasharray: "1", strokeLinecap: "square" as const, className: "animate-slash", style: { animationDelay: `${i * 70}ms` } };
                        return (
                            <g key={i}>
                                <path d={d} {...slash} stroke="var(--color-ink)" strokeWidth={8} />
                                <path d={d} {...slash} stroke={i === 1 ? cream : color} strokeWidth={5} />
                            </g>
                        );
                    })}
                </svg>
            )}
        </>
    );
};

// A status move taking hold: diamonds twinkling around the pokemon.
const Sparkle = ({ at, color }: { at: point; color: string }) => (
    <>
        {Array.from({ length: 6 }, (_, i) => {
            const angle = (i / 6) * Math.PI * 2;
            return (
                <span
                    key={i}
                    className="absolute size-3 animate-sparkle"
                    style={{
                        left: at.x + Math.cos(angle) * 46 - 6, top: at.y + Math.sin(angle) * 30 - 6,
                        background: i % 2 ? cream : color, transform: "rotate(45deg)", animationDelay: `${i * 60}ms`,
                        boxShadow: "0 0 0 1px var(--color-ink)",
                    }}
                />
            );
        })}
    </>
);

// Nothing happened: a small grey puff that drifts apart.
const Puff = ({ at }: { at: point }) => {
    const particles = useParticles(8, 18, 44, ["var(--color-muted)", "var(--color-sepia)"], [450, 700]);
    return (
        <>
            <Ring at={at} color="var(--color-muted)" width={90} />
            <Particles at={at} particles={particles} />
        </>
    );
};

// Draws the battle's effects over the field, from where the sprites are.
const BattleEffects = ({ effects, centers }: { effects: battleEffect[]; centers: spriteCenters | null }) => {
    if (!centers) return null;
    return (
        <div aria-hidden="true" data-battle-anim className="pointer-events-none absolute inset-0 z-30">
            {effects.map((effect) => {
                const color = "moveType" in effect ? typeColor(effect.moveType) : "var(--color-muted)";
                switch (effect.kind) {
                    case "orb":
                        return <Orb key={effect.id} from={centers[effect.from]} to={centers[other(effect.from)]} color={color} />;
                    case "bolt":
                        return <Bolt key={effect.id} from={centers[effect.from]} to={centers[other(effect.from)]} color={color} />;
                    case "impact":
                        return <Impact key={effect.id} at={centers[effect.at]} color={color} big={effect.big} physical={effect.physical} />;
                    case "sparkle":
                        return <Sparkle key={effect.id} at={centers[effect.at]} color={color} />;
                    case "puff":
                        return <Puff key={effect.id} at={centers[effect.at]} />;
                }
            })}
        </div>
    );
};

export default BattleEffects;
