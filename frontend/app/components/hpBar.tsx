import React from "react";
import { TypeTags, type typeLike } from "~/components/typeTag";
import type { pokemonStatus } from "~/types";

type hpBarProps = {
    name: string;
    currentHp: number;
    maxHp: number;
    level?: number;
    // The opponent's exact HP is hidden, like in the games
    showNumbers?: boolean;
    status?: pokemonStatus;
    types?: typeLike[];
}

const statusBadges = {
    burn: { label: "BRN", title: "Burned", className: "bg-[#d9763b] text-ink" },
    poison: { label: "PSN", title: "Poisoned", className: "bg-[#9a5fb4] text-cream" },
    toxic: { label: "TOX", title: "Badly poisoned", className: "bg-[#6e3a86] text-cream" },
};

// Green above half, gold above a fifth, brick below that.
const barColor = (percentage: number) =>
    percentage > 50 ? "bg-leaf" : percentage > 20 ? "bg-gold" : "bg-brick";

const HpBar = ({ name, currentHp, maxHp, level, showNumbers = true, status = null, types = [] }: hpBarProps) => {
    // Keep the fill inside the track even if hp goes below 0 or above maxHp
    const hpPercentage = maxHp > 0 ? Math.min(100, Math.max(0, (currentHp / maxHp) * 100)) : 0;

    return (
        <div data-battle-anim className="flex w-full max-w-sm flex-col gap-3 rounded-2xl bg-bark px-6 py-5 font-mono text-cream shadow-xl shadow-bark/35">
            <div className="flex items-baseline justify-between gap-4">
                <div className="flex items-baseline gap-2">
                    <h3 className="font-pixel text-xl font-bold uppercase">{name}</h3>
                    {status && (
                        <span
                            title={statusBadges[status].title}
                            aria-label={statusBadges[status].title}
                            className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-medium ${statusBadges[status].className}`}
                        >
                            {statusBadges[status].label}
                        </span>
                    )}
                </div>
                {level !== undefined && <span className="text-sm text-muted">Lv {level}</span>}
            </div>

            <TypeTags types={types} className="-mt-1" />

            <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-gold">HP</span>
                <div
                    role="progressbar"
                    aria-label={`${name} HP`}
                    aria-valuemin={0}
                    aria-valuemax={maxHp}
                    aria-valuenow={currentHp}
                    className="relative h-3 flex-1 overflow-hidden rounded-sm border-2 border-ink bg-line"
                >
                    {/* Lost HP lingers in brick for a moment, then catches up */}
                    <div
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 bg-brick transition-[width] delay-300 duration-700 ease-in-out"
                        style={{ width: `${hpPercentage}%` }}
                    />
                    <div
                        className={`relative h-full transition-[width] duration-500 ease-out ${barColor(hpPercentage)}`}
                        style={{ width: `${hpPercentage}%` }}
                    />
                </div>
            </div>

            {showNumbers && <p className="self-end text-sm">{currentHp} / {maxHp}</p>}
        </div>
    )
}

export default HpBar;
