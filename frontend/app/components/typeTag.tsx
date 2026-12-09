import type { namedResource } from "~/types";

// Each type's background and the text colour that reads on it. Written out in full so
// Tailwind sees every class.
const typeStyles: Record<string, string> = {
    normal: "bg-type-normal text-ink",
    fire: "bg-type-fire text-ink",
    water: "bg-type-water text-ink",
    grass: "bg-type-grass text-ink",
    electric: "bg-type-electric text-ink",
    ice: "bg-type-ice text-ink",
    fighting: "bg-type-fighting text-cream",
    poison: "bg-type-poison text-cream",
    ground: "bg-type-ground text-ink",
    flying: "bg-type-flying text-ink",
    psychic: "bg-type-psychic text-ink",
    bug: "bg-type-bug text-ink",
    rock: "bg-type-rock text-ink",
    ghost: "bg-type-ghost text-cream",
    dragon: "bg-type-dragon text-cream",
    dark: "bg-type-dark text-cream",
    steel: "bg-type-steel text-ink",
    fairy: "bg-type-fairy text-ink",
};

// The CSS colour for a type, for effects drawn in its colour (e.g. attack projectiles).
export const typeColor = (type: typeLike) => {
    const name = typeName(type);
    return name && name in typeStyles ? `var(--color-type-${name})` : "var(--color-sepia)";
};

// Types the chart doesn't know (e.g. "stellar", "???") still get a tag.
const unknownStyle = "bg-sepia text-cream";

// A type as the pokedex sends it ({ name, url }), the battle server sends it, or a move's type
// from /moves, which also comes as { name, url } despite `move.type` being typed as a string.
export type typeLike = string | Pick<namedResource, "name"> | null | undefined;

export const typeName = (type: typeLike): string | undefined =>
    (typeof type === "string" ? type : type?.name)?.toLowerCase() || undefined;

type typeTagProps = {
    type: typeLike;
    className?: string;
}

// A small coloured badge for a Pokémon or move type, in the style of the HP card's status badges.
export const TypeTag = ({ type, className = "" }: typeTagProps) => {
    const name = typeName(type);
    if (!name) return null;
    return (
        <span
            className={`inline-block rounded px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase leading-none tracking-[0.06em] ${typeStyles[name] ?? unknownStyle} ${className}`}
        >
            {name}
        </span>
    );
};

// A Pokémon's types, side by side.
export const TypeTags = ({ types, className = "" }: { types: typeLike[]; className?: string }) => {
    const names = types.map(typeName).filter((n): n is string => Boolean(n));
    if (names.length === 0) return null;
    return (
        <span className={`inline-flex flex-wrap items-center gap-1 ${className}`}>
            {names.map((name) => <TypeTag key={name} type={name} />)}
        </span>
    );
};

export default TypeTag;
