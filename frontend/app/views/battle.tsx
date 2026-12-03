import React, { useState, useEffect } from 'react'
import { API_BASE_URL } from "~/config";
import type { battle, pokemon } from "~/types"
import HpBar from '~/components/hpBar'

export default function battleView({ battle }: { battle: battle }) {
    const [testPokemon, setTestPokemon] = useState<pokemon | null>(null);

    useEffect(() => {
        const fetchPokemon = async () => {
            try {
                const response = await fetch(`${API_BASE_URL}/pokemon/1`);
                const data = await response.json();
                setTestPokemon(data);
            } catch (error) {
                console.error('Error fetching Pokemon:', error);
            }
        }
        fetchPokemon();
    }, []);

    return (
        <div className="battle-view">
            {/* <HpBar pokemon={battle.players[0].hand[0]} /> */}
            {testPokemon && <HpBar pokemon={testPokemon} />}
        </div>
    )
}