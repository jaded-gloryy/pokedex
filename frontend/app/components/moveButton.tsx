import React from 'react';
import type { move } from '~/types';

type moveButtonProps = {
    move: move;
    onClick?: () => void;
    disabled?: boolean;
}

// The server doesn't track PP yet, so only the move's max PP is shown.
const MoveButton = ({ move, onClick, disabled }: moveButtonProps) => (
    <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="flex min-h-15 w-full items-center justify-between gap-2 rounded-xl border-3 border-umber bg-sand px-4 py-3 text-left text-umber shadow-[0_4px_0_var(--color-umber)] transition-all duration-75 hover:brightness-105 active:translate-y-1 active:shadow-none disabled:cursor-not-allowed disabled:opacity-50"
    >
        <span className="font-pixel text-lg font-bold uppercase">{move.name.replace(/-/g, ' ')}</span>
        {move.pp !== undefined && <span className="font-mono text-xs font-medium text-sepia">PP {move.pp}</span>}
    </button>
)

export default MoveButton;
