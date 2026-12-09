import { useEffect } from "react";
import { useNavigate } from "react-router";
import { getStoredPlayerId } from "~/hooks/usePlayer";

// /battle from before battles moved under /:playerId. Goes to the remembered
// trainer's battle page, or the welcome page.
export default function BattleRedirect() {
    const navigate = useNavigate();
    useEffect(() => {
        const playerId = getStoredPlayerId();
        navigate(playerId ? `/${playerId}/battle${window.location.search}` : "/", { replace: true });
    }, [navigate]);
    return null;
}
