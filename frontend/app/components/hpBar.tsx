import React from "react";
import type { pokemon } from "~/types";

type hpBarProps = {
    pokemon : pokemon
}

const HpBar = ({ pokemon } :hpBarProps) => {
    const { name, stats } = pokemon;
    const maxHp = stats.hp;
    let currentHp = maxHp; // Placeholder for current HP, replace with actual value when available
    // Keep the fill inside the track even if hp goes below 0 or above maxHp
    const hpPercentage = maxHp > 0 ? Math.min(100, Math.max(0, (currentHp / maxHp) * 100)) : 0;

    return (
        <div className="rounded-3xl bg-bark px-7 py-6 font-mono text-cream shadow-xl shadow-black/25">
            <div className="flex items-baseline justify-between gap-4">
                <h3 className="font-pixel text-2xl font-bold uppercase">{name}</h3>
                {/* {level !== undefined && <span className="text-xl text-cream/60">Lv {level}</span>} */}
            </div>

            <div className="mt-4 flex items-center gap-4">
                <span className="text-base font-medium text-gold">HP</span>
                <div
                    role="progressbar"
                    aria-label={`${name} HP`}
                    aria-valuemin={0}
                    aria-valuemax={maxHp}
                    aria-valuenow={currentHp}
                    className="h-3.5 flex-1 overflow-hidden rounded-sm bg-cream/10 ring-2 ring-black/40"
                >
                    <div
                        className="h-full bg-gold transition-[width] duration-500 ease-out"
                        style={{ width: `${hpPercentage}%` }}
                    />
                </div>
            </div>

            <p className="mt-5 text-right text-2xl">{currentHp} / {maxHp}</p>
        </div>
    )
}

export default HpBar;
