type pokemonSpriteProps = {
    name: string;
    imageUrl: string | null;
    size?: 'sm' | 'md' | 'lg';
    // Draws the oval platform the pokemon stands on
    platform?: boolean;
    fainted?: boolean;
}

const sizes = {
    sm: { box: 'size-16', platform: 'w-20 h-3 -mt-1' },
    md: { box: 'size-44', platform: 'w-56 h-7 -mt-2.5' },
    lg: { box: 'size-60', platform: 'w-72 h-8 -mt-3' },
};

export const PokemonSprite = ({ name, imageUrl, size = 'md', platform = false, fainted = false }: pokemonSpriteProps) => {
    const { box, platform: platformSize } = sizes[size];
    return (
        <div className="flex flex-col items-center">
            <div className={`${box} relative z-10 flex items-center justify-center`}>
                {imageUrl ? (
                    <img
                        src={imageUrl}
                        alt={name}
                        className={`size-full object-contain [image-rendering:pixelated] transition-all duration-500 ${fainted ? 'translate-y-4 opacity-0' : ''}`}
                    />
                ) : (
                    <span className="font-mono text-xs text-sepia">{name}</span>
                )}
            </div>
            {platform && <div aria-hidden="true" className={`${platformSize} rounded-[50%] bg-platform`} />}
        </div>
    )
}

export default PokemonSprite;
