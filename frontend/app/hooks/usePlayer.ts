import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { ApiError, createPlayer, findPlayerByName, getPlayer } from "~/api";
import type { player } from "~/types";

const STORAGE_KEY = "pokedex.playerId";

export const getStoredPlayerId = () => localStorage.getItem(STORAGE_KEY);
export const storePlayerId = (id: string) => localStorage.setItem(STORAGE_KEY, id);
export const forgetStoredPlayer = () => localStorage.removeItem(STORAGE_KEY);

const isUnknownPlayer = (error: unknown) =>
    error instanceof ApiError && (error.status === 404 || error.status === 400);

// The player this browser last played as, for the welcome page. A stored id the
// server no longer knows is forgotten. `loading` is true until it's been checked.
export const useStoredPlayer = () => {
    const [player, setPlayer] = useState<player | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const storedId = getStoredPlayerId();
        if (!storedId) {
            setLoading(false);
            return;
        }
        getPlayer(storedId)
            .then(setPlayer)
            .catch((error) => {
                if (isUnknownPlayer(error)) forgetStoredPlayer();
                else console.error("Error loading player:", error);
            })
            .finally(() => setLoading(false));
    }, []);

    const signUp = useCallback(async (name: string) => {
        const created = await createPlayer(name);
        storePlayerId(created.id);
        setPlayer(created);
        return created;
    }, []);

    const signIn = useCallback(async (name: string) => {
        const found = await findPlayerByName(name);
        storePlayerId(found.id);
        setPlayer(found);
        return found;
    }, []);

    return { player, loading, signUp, signIn };
};

// The player named by the :playerId in the URL. Remembers them in this browser, and
// sends an unknown id back to the welcome page.
export const useRoutePlayer = () => {
    const { playerId } = useParams();
    const navigate = useNavigate();
    const [player, setPlayer] = useState<player | null>(null);

    useEffect(() => {
        if (!playerId) return;
        let cancelled = false;
        getPlayer(playerId)
            .then((found) => {
                if (cancelled) return;
                storePlayerId(found.id);
                setPlayer(found);
            })
            .catch((error) => {
                if (cancelled) return;
                if (isUnknownPlayer(error)) {
                    if (getStoredPlayerId() === playerId) forgetStoredPlayer();
                    navigate("/", { replace: true });
                } else {
                    console.error("Error loading player:", error);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [playerId, navigate]);

    return { playerId: playerId ?? "", player };
};
