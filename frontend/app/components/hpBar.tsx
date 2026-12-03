import React from "react";

type hpBarProps = {
    pokemon : {
        name: string;
        hp: number;
        maxHp: number;
    }
    
}

const hpBar = ({ pokemon } :hpBarProps) => {
    const name = pokemon.name;
    const hp = pokemon.hp;
    const maxHp = pokemon.maxHp;
    const hpPercentage = (hp / maxHp) * 100;
    return (
    <div className="">

    </div>
    )
}