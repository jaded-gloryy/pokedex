import MoveButton from "~/components/moveButton";
import type { move } from "~/types";

type moveGridProps = {
    moves: move[];
    onSelect: (move: move) => void;
    disabled?: boolean;
}

// The active pokemon's moves, two by two.
const MoveGrid = ({ moves, onSelect, disabled }: moveGridProps) => (
    <div className="grid flex-[1_1_420px] grid-cols-2 gap-3.5">
        {moves.length === 0 && (
            <p className="col-span-2 font-mono text-sm text-muted">This Pokémon doesn't know any moves.</p>
        )}
        {moves.map((move) => (
            <MoveButton key={move.name} move={move} onClick={() => onSelect(move)} disabled={disabled} />
        ))}
    </div>
);

export default MoveGrid;
