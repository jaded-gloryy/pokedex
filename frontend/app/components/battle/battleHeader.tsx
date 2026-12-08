type battleHeaderProps = {
    title?: string;
    turn?: number;
    // Forfeits the battle; left out once the battle is over
    onRun?: () => void;
    runDisabled?: boolean;
}

const pillClass =
    "inline-flex min-h-11 items-center rounded-full border border-line px-5 font-mono text-xs font-medium uppercase tracking-[0.1em] text-cream no-underline hover:border-muted disabled:opacity-50";

const BattleHeader = ({ title = "Battle!", turn, onRun, runDisabled }: battleHeaderProps) => (
    <header className="flex flex-wrap items-center justify-between gap-3">
        {onRun ? (
            <button type="button" onClick={onRun} disabled={runDisabled} className={pillClass}>
                ← Run
            </button>
        ) : (
            <a href="/" className={pillClass}>← Home</a>
        )}
        <h1 className="m-0 font-pixel text-3xl font-bold tracking-wide text-cream">{title}</h1>
        <span className="min-w-[88px] text-right font-mono text-xs uppercase tracking-[0.1em] text-gold">
            {turn !== undefined ? `Turn ${turn}` : ""}
        </span>
    </header>
);

export default BattleHeader;
