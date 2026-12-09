import HpBar from "~/components/hpBar";
import PokemonSprite from "~/components/pokemonSprite";
import type { floatText, sideView } from "~/hooks/useBattleAnimation";
import type { battlePokemon } from "~/types";
import { backSpriteUrl } from "~/utils/sprites";

// Where every pokemon starts, matching the server.
const DEFAULT_LEVEL = 5;

type battlerSlotProps = {
    pokemon: battlePokemon;
    side: "player" | "opponent";
    // What the sprite is doing while a turn plays; idle (or fainted) otherwise
    view?: Pick<sideView, "anim" | "animKey" | "floats">;
}

const floatTones: Record<floatText["tone"], string> = {
    damage: "text-4xl text-cream",
    super: "text-xl text-gold",
    critical: "text-xl text-[#e8836a]",
    weak: "text-lg text-muted",
};

const floats = (pokemon: battlePokemon) =>
    pokemon.types.some((t) => t.name === "flying" || t.name === "ghost");

// One row of the battlefield: the HP card and the sprite on its platform.
// The opponent's card sits left of their sprite, the player's sits right of theirs.
const BattlerSlot = ({ pokemon, side, view }: battlerSlotProps) => {
    const isPlayer = side === "player";
    const card = (
        <div className="flex flex-[0_1_340px] justify-center">
            <HpBar
                name={pokemon.name}
                currentHp={pokemon.currentHp}
                maxHp={pokemon.maxHp}
                level={pokemon.level ?? DEFAULT_LEVEL}
                showNumbers={isPlayer}
                status={pokemon.status}
                types={pokemon.types}
            />
        </div>
    );
    const sprite = (
        <div className="relative" data-battler-sprite={side}>
            <PokemonSprite
                name={pokemon.name}
                imageUrl={isPlayer ? backSpriteUrl(pokemon) : pokemon.imageUrl}
                fallbackUrl={isPlayer ? pokemon.imageUrl : undefined}
                platform
                anim={view?.anim ?? (pokemon.fainted ? "fainted" : "idle")}
                animKey={view?.animKey}
                floats={floats(pokemon)}
                facing={isPlayer ? "up-right" : "down-left"}
            />
            {/* Damage numbers and "Super effective!" rise off the sprite */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[18%] z-20" data-battle-anim>
                {view?.floats.map((float, i) => (
                    <span
                        key={float.id}
                        style={{ top: `${i * 30}px` }}
                        className={`absolute left-1/2 animate-float-text whitespace-nowrap font-pixel font-bold [text-shadow:2px_2px_0_var(--color-ink),-2px_-2px_0_var(--color-ink),2px_-2px_0_var(--color-ink),-2px_2px_0_var(--color-ink)] ${floatTones[float.tone]}`}
                    >
                        {float.text}
                    </span>
                ))}
            </div>
        </div>
    );

    return (
        <div
            aria-label={isPlayer ? "Your Pokémon" : "Opponent's Pokémon"}
            className="flex flex-wrap items-center justify-between gap-6"
        >
            {isPlayer ? <>{sprite}{card}</> : <>{card}{sprite}</>}
        </div>
    );
};

export default BattlerSlot;
