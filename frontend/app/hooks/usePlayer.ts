import { useCallback, useEffect, useState } from "react";
import { ApiError, createPlayer, getPlayer } from "~/api";
import type { player } from "~/types";

const STORAGE_KEY = "pokedex.playerId";

// The player playing in this browser. Their id is kept in localStorage so they stay
// signed in; a stored id the server no longer knows is forgotten.
// `loading` is true until the stored id has been checked.
export const usePlayer = () => {
    const [player, setPlayer] = useState<player | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const storedId = localStorage.getItem(STORAGE_KEY);
        if (!storedId) {
            setLoading(false);
            return;
        }
        getPlayer(storedId)
            .then(setPlayer)
            .catch((error) => {
                if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
                    localStorage.removeItem(STORAGE_KEY);
                } else {
                    console.error("Error loading player:", error);
                }
            })
            .finally(() => setLoading(false));
    }, []);

    const signUp = useCallback(async (name: string) => {
        const created = await createPlayer(name);
        localStorage.setItem(STORAGE_KEY, created.id);
        setPlayer(created);
        return created;
    }, []);

    const signOut = useCallback(() => {
        localStorage.removeItem(STORAGE_KEY);
        setPlayer(null);
    }, []);

    return { player, loading, signUp, signOut, setPlayer };
};
