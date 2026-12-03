import type { pokemon } from '~/types';

export const pokemonSprite = (pokemon: pokemon) => {
    return (
        <div className="pokemon-sprite">
            <img src={pokemon.imageUrl} alt={pokemon.name} />
        </div>
    )
}