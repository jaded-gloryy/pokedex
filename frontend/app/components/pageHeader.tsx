import type { ReactNode } from "react";
import { Link } from "react-router";

type pageHeaderProps = {
    title: string;
    back: { label: string; to?: string; onClick?: () => void; disabled?: boolean };
    // Shown on the right, e.g. the turn or how many Poké Balls are left
    aside?: ReactNode;
}

const pillClass =
    "inline-flex min-h-11 items-center rounded-full border border-line px-5 font-mono text-xs font-medium uppercase tracking-[0.1em] text-cream no-underline hover:border-muted disabled:opacity-50";

// The row above the battle and encounter views: a back pill, the title, and a status.
const PageHeader = ({ title, back, aside }: pageHeaderProps) => (
    <header className="flex flex-wrap items-center justify-between gap-3">
        {back.to ? (
            <Link to={back.to} className={pillClass}>← {back.label}</Link>
        ) : (
            <button type="button" onClick={back.onClick} disabled={back.disabled} className={pillClass}>
                ← {back.label}
            </button>
        )}
        <h1 className="m-0 font-pixel text-3xl font-bold tracking-wide text-cream">{title}</h1>
        <span className="min-w-[88px] text-right font-mono text-xs uppercase tracking-[0.1em] text-gold">{aside}</span>
    </header>
);

export default PageHeader;
