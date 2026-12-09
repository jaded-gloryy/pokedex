import MoveButton from "~/components/moveButton";
import { useMoveDetails } from "~/hooks/useMoveDetails";
import type { battlePokemon, move } from "~/types";

type moveGridProps = {
    pokemon: battlePokemon;
    onSelect: (moveName: string) => void;
    disabled?: boolean;
}

const STRUGGLE = "struggle";

// The active pokemon's moves, two by two, with the PP each has left. Once every
// move is out of PP the only choice is to struggle, as in the games.
const MoveGrid = ({ pokemon, onSelect, disabled }: moveGridProps) => {
    const moves = pokemon.learnedMoves;
    const details = useMoveDetails(moves.map((m) => m.name));
    const outOfPp = moves.length > 0 && moves.every((m) => pokemon.pp?.[m.name] === 0);

    if (outOfPp) {
        return (
            <div className="flex flex-col gap-3">
                <p className="m-0 font-mono text-xs uppercase tracking-[0.1em] text-muted">Every move is out of PP</p>
                <MoveButton move={{ name: STRUGGLE } as move} onClick={() => onSelect(STRUGGLE)} disabled={disabled} />
            </div>
        );
    }

    return (
        <div className="grid grid-cols-2 gap-3.5">
            {moves.length === 0 && (
                <p className="col-span-2 font-mono text-sm text-muted">This Pokémon doesn't know any moves.</p>
            )}
            {moves.map((move) => (
                <MoveButton
                    key={move.name}
                    // Learned moves only carry a name in computer battles; the type comes from /moves
                    move={{ ...move, type: move.type ?? details[move.name]?.type }}
                    maxPp={details[move.name]?.pp}
                    ppLeft={pokemon.pp?.[move.name]}
                    onClick={() => onSelect(move.name)}
                    disabled={disabled}
                />
            ))}
        </div>
    );
};

export default MoveGrid;
