import PokemonSprite from "~/components/pokemonSprite";
import FramedPanel from "~/components/framedPanel";

// The classic three. Sprites come straight from the PokeAPI sprite repo so the
// choice shows before anything is fetched.
export const STARTERS = [
    { id: 1, name: "bulbasaur", type: "grass" },
    { id: 4, name: "charmander", type: "fire" },
    { id: 7, name: "squirtle", type: "water" },
];

const spriteUrl = (id: number) =>
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;

type starterPickerProps = {
    onPick: (id: number) => void;
    busy?: boolean;
}

// Shown to a trainer with an empty pokedex, so they have something to battle with.
const StarterPicker = ({ onPick, busy }: starterPickerProps) => (
    <section aria-labelledby="starter-h" className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
            <h2 id="starter-h" className="m-0 font-pixel text-3xl font-bold text-cream">Choose your starter</h2>
            <p className="m-0 font-mono text-xs uppercase tracking-[0.1em] text-muted">
                It joins your Pokédex and leads your team
            </p>
        </div>
        <ul className="m-0 grid list-none grid-cols-1 gap-6 p-0 sm:grid-cols-3">
            {STARTERS.map((starter) => (
                <li key={starter.id}>
                    <FramedPanel gems className="h-full">
                        <button
                            type="button"
                            onClick={() => onPick(starter.id)}
                            disabled={busy}
                            className="flex w-full flex-col items-center gap-3 px-4 pt-6 pb-5 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <PokemonSprite name={starter.name} imageUrl={spriteUrl(starter.id)} size="md" platform />
                            <span className="font-pixel text-2xl font-bold uppercase tracking-[0.08em] text-umber">{starter.name}</span>
                            <span className="font-mono text-xs uppercase tracking-[0.1em] text-sepia">{starter.type}</span>
                        </button>
                    </FramedPanel>
                </li>
            ))}
        </ul>
    </section>
);

export default StarterPicker;
