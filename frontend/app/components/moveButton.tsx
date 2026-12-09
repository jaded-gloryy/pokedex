import React from 'react';
import TypeTag from '~/components/typeTag';
import type { move } from '~/types';

type moveButtonProps = {
    move: move;
    // From PokeAPI; undefined while it loads
    maxPp?: number;
    // PP left in this battle; undefined means the move hasn't been used yet
    ppLeft?: number;
    onClick?: () => void;
    disabled?: boolean;
}

const MoveButton = ({ move, maxPp, ppLeft, onClick, disabled }: moveButtonProps) => {
    const left = ppLeft ?? maxPp;
    const empty = left === 0;
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled || empty}
            className="flex min-h-15 w-full items-center justify-between gap-2 rounded-xl border-3 border-umber bg-sand px-4 py-3 text-left text-umber shadow-[0_4px_0_var(--color-umber)] transition-all duration-75 hover:brightness-105 active:translate-y-1 active:shadow-none disabled:cursor-not-allowed disabled:opacity-50"
        >
            <span className="font-pixel text-lg font-bold uppercase">{move.name.replace(/-/g, ' ')}</span>
            {(move.type || maxPp !== undefined) && (
                <span className="flex shrink-0 flex-col items-end gap-1">
                    <TypeTag type={move.type} />
                    {maxPp !== undefined && (
                        <span className={`font-mono text-xs font-medium ${empty ? 'text-brick' : 'text-sepia'}`}>
                            PP {left}/{maxPp}
                        </span>
                    )}
                </span>
            )}
        </button>
    );
};

export default MoveButton;
