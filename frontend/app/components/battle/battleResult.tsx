import { Link } from "react-router";
import type { battle } from "~/types";

type battleResultProps = {
    battle: battle;
    playerId: string;
    onPlayAgain: () => void;
    homeHref: string;
}

const headline = (battle: battle, playerId: string) => {
    if (battle.endReason === "cancelled") return "Battle cancelled";
    if (battle.winnerId === null) return "It's a draw!";
    if (battle.winnerId === playerId) return "You won!";
    return battle.endReason === "forfeit" ? "You ran away" : "You lost";
};

const detail = (battle: battle, playerId: string) => {
    if (battle.endReason === "cancelled") return "The battle ended before it started.";
    if (battle.winnerId === null) return "Both sides fainted at the same time.";
    if (battle.endReason === "forfeit") {
        return battle.winnerId === playerId ? "Your opponent forfeited." : "You forfeited the battle.";
    }
    return battle.winnerId === playerId ? "Every opposing Pokémon fainted." : "All your Pokémon fainted.";
};

// Shown in place of the actions once the battle is over.
const BattleResult = ({ battle, playerId, onPlayAgain, homeHref }: battleResultProps) => (
    <section
        aria-live="polite"
        className="flex flex-col items-center gap-4 rounded-[20px] border border-line bg-bark p-8 text-center"
    >
        <h2 className="m-0 font-pixel text-4xl text-cream">{headline(battle, playerId)}</h2>
        <p className="m-0 font-mono text-sm text-muted">{detail(battle, playerId)}</p>
        <div className="flex flex-wrap justify-center gap-3">
            <button
                type="button"
                onClick={onPlayAgain}
                className="inline-flex min-h-12 items-center rounded-full bg-gold px-7 font-mono text-sm font-medium uppercase tracking-[0.1em] text-ink"
            >
                Battle again
            </button>
            <Link
                to={homeHref}
                className="inline-flex min-h-12 items-center rounded-full border border-line px-7 font-mono text-sm font-medium uppercase tracking-[0.1em] text-cream no-underline"
            >
                Home
            </Link>
        </div>
    </section>
);

export default BattleResult;
