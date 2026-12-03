import React from 'react';
import type { move } from '~/types';

const moveCard = (move: move) => {
    return (
        <div className="move-card">
            <h3>{move.name}</h3>
        </div>
    )
}

export default moveCard;