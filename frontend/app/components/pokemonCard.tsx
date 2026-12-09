import React from 'react';
import type { pokemon } from '~/types';
import PokemonSprite from '~/components/pokemonSprite';
import { TypeTags } from '~/components/typeTag';

type pokemonCardProps = {
    pokemon: pokemon;
    selected?: boolean;
    onClick?: () => void;
    disabled?: boolean;
    // Shown beside the type tags, e.g. "Leads your team" or "Fainted"
    detail?: string;
}

// A small framed card for picking a pokemon, e.g. for a battle team.
export const PokemonCard = ({ pokemon, selected = false, onClick, disabled, detail }: pokemonCardProps) => (
    <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-pressed={onClick ? selected : undefined}
        className={`flex w-full items-center gap-4 rounded border-4 bg-sand p-4 text-left shadow-[inset_0_0_0_2px_var(--color-sand),inset_0_0_0_3px_var(--color-umber)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 ${selected ? 'border-gold ring-4 ring-gold/40' : 'border-brick'}`}
    >
        <div className="shrink-0 rounded bg-parchment">
            <PokemonSprite name={pokemon.name} imageUrl={pokemon.imageUrl} size="sm" dimmed={'fainted' in pokemon && pokemon.fainted === true} />
        </div>
        <div className="flex flex-col gap-1">
            <span className="flex items-baseline gap-2">
                <span className="font-pixel text-lg font-bold uppercase text-umber">{pokemon.name}</span>
                {pokemon.level !== undefined && <span className="whitespace-nowrap font-mono text-xs text-sepia">Lv {pokemon.level}</span>}
            </span>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <TypeTags types={pokemon.types} />
                {detail && <span className="font-mono text-xs text-sepia">{detail}</span>}
            </span>
        </div>
    </button>
)

export default PokemonCard;
