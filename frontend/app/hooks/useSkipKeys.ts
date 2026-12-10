import { useEffect } from "react";

// While a turn plays, Enter, Space or Escape skips to the next beat.
export const useSkipKeys = (active: boolean, skip: () => void) => {
    useEffect(() => {
        if (!active) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Enter" && event.key !== " " && event.key !== "Escape") return;
            event.preventDefault();
            skip();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [active, skip]);
};
