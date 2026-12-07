import React, { useState } from 'react';
import type { move } from '~/types';

type moveButtonProps = {
    move: move;
    onClick?: () => void;
    disabled?: boolean;
}

const MoveButton = ({ move, onClick, disabled }: moveButtonProps) => {
    const [isHovered, setIsHovered] = useState(false);
    
    const maxPp = move.pp ?? 0;
    let currentPp = maxPp; // Placeholder for current PP, replace with actual value when available

    return (
        <button
            type="button"
            onClick={onClick}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            disabled={disabled || currentPp <= 0}
            className="flex w-full items-center justify-between gap-4 rounded-2xl border-4 border-b-8 border-umber bg-cream px-8 py-6 text-umber shadow-lg shadow-black/25 transition-all duration-75 hover:brightness-105 active:translate-y-1 active:border-b-4 disabled:cursor-not-allowed disabled:opacity-50"
        >
            <span className="font-pixel text-2xl font-bold uppercase">{move.name}</span>
            <span className="font-mono text-xl font-medium">PP {currentPp}/{maxPp}</span>
        </button>
    )
}

export default MoveButton;
