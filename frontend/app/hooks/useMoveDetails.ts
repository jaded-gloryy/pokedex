import { useEffect, useState } from "react";
import { getMove } from "~/api";
import type { move } from "~/types";

// Fetched moves, shared by every component for the whole visit.
const cache = new Map<string, Promise<move>>();

const loadMove = (name: string) => {
    if (!cache.has(name)) {
        const pending = getMove(name);
        // Don't keep failures, so the next render can try again
        pending.catch(() => cache.delete(name));
        cache.set(name, pending);
    }
    return cache.get(name)!;
};

// PokeAPI details (max PP, type, power) for the named moves, keyed by name.
// Moves still loading or that failed to load are missing from the result.
export const useMoveDetails = (names: string[]) => {
    const [details, setDetails] = useState<Record<string, move>>({});
    const key = names.join(",");

    useEffect(() => {
        let cancelled = false;
        for (const name of names) {
            loadMove(name)
                .then((found) => !cancelled && setDetails((current) => ({ ...current, [name]: found })))
                .catch((error) => console.error(`Error loading move ${name}:`, error));
        }
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    return details;
};
