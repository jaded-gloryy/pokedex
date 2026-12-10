import type { CSSProperties } from 'react';

// What a sprite is doing in battle. `idle` is the resting bounce; `fainted` is the end
// state of `faint` (sunk out of sight), for a pokemon that fainted before this render.
export type spriteAnim = 'idle' | 'lunge' | 'hit' | 'faint' | 'fainted' | 'enter';

type pokemonSpriteProps = {
    name: string;
    imageUrl: string | null;
    // Used if imageUrl fails to load, e.g. a missing back sprite
    fallbackUrl?: string | null;
    size?: 'sm' | 'md' | 'lg';
    // Draws the oval platform the pokemon stands on
    platform?: boolean;
    // Outside battles: fades the sprite away (e.g. a wild pokemon that fled)
    fainted?: boolean;
    // Greyed out, e.g. a fainted pokemon on a switch card
    dimmed?: boolean;
    // Battle animation. Changing animKey replays the same animation.
    anim?: spriteAnim;
    animKey?: number;
    // Flying and ghost types float as they idle
    floats?: boolean;
    // Which way a lunge goes, toward the foe
    facing?: 'up-right' | 'down-left';
}

const sizes = {
    sm: { box: 'size-16', platform: 'w-20 h-3 -mt-1' },
    md: { box: 'size-44', platform: 'w-56 h-7 -mt-6' },
    lg: { box: 'size-60', platform: 'w-72 h-8 -mt-9' },
};

// A quarter of the way to the foe. The battlefield sets --gap-x/--gap-y from where the sprites are.
const lunges = {
    'up-right': { '--lunge-x': 'calc(var(--gap-x, 224px) * 0.25)', '--lunge-y': 'calc(var(--gap-y, -112px) * 0.25)' },
    'down-left': { '--lunge-x': 'calc(var(--gap-x, 224px) * -0.25)', '--lunge-y': 'calc(var(--gap-y, -112px) * -0.25)' },
} as Record<string, CSSProperties>;

const motionClass: Record<spriteAnim, string> = {
    idle: 'animate-idle-hop',
    lunge: 'animate-lunge',
    hit: 'animate-shake',
    faint: '',
    fainted: '',
    enter: 'animate-enter',
};

const imageClass: Record<spriteAnim, string> = {
    idle: '',
    lunge: '',
    hit: 'animate-blink',
    faint: 'animate-faint',
    fainted: 'translate-y-[105%] opacity-0 grayscale',
    enter: '',
};

export const PokemonSprite = ({
    name, imageUrl, fallbackUrl, size = 'md', platform = false, fainted = false, dimmed = false,
    anim, animKey = 0, floats = false, facing = 'up-right',
}: pokemonSpriteProps) => {
    const { box, platform: platformSize } = sizes[size];
    const down = anim === 'faint' || anim === 'fainted';
    const img = imageUrl ? (
        <img
            src={imageUrl}
            alt={name}
            onError={fallbackUrl ? (e) => {
                if (e.currentTarget.src !== fallbackUrl) e.currentTarget.src = fallbackUrl;
            } : undefined}
            className={`size-full object-contain [image-rendering:pixelated] ${anim
                ? imageClass[anim]
                : `transition-all duration-500 ${fainted ? 'translate-y-4 opacity-0' : ''}`} ${dimmed ? 'grayscale opacity-60' : ''}`}
        />
    ) : (
        <span className="font-mono text-xs text-sepia">{name}</span>
    );

    return (
        <div className="flex flex-col items-center" data-battle-anim={anim ? '' : undefined}>
            {/* Clipped while fainting, so the sprite sinks behind the platform */}
            <div data-sprite-box className={`${box} relative z-10 ${down ? 'overflow-hidden' : ''}`}>
                {anim ? (
                    <div className={`size-full ${floats && !down ? 'animate-idle-float' : ''}`}>
                        <div
                            key={`${anim}-${animKey}`}
                            style={lunges[facing]}
                            className={`flex size-full items-center justify-center ${motionClass[anim]}`}
                        >
                            {img}
                        </div>
                    </div>
                ) : (
                    <div className="flex size-full items-center justify-center">{img}</div>
                )}
            </div>
            {platform && (
                <div
                    aria-hidden="true"
                    className={`${platformSize} rounded-[50%] bg-platform transition-opacity duration-700 ${anim === 'fainted' || (anim === 'faint') ? 'opacity-40' : ''}`}
                />
            )}
        </div>
    )
}

export default PokemonSprite;
