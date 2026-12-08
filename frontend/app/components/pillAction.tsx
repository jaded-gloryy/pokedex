import type { ReactNode } from "react";
import { Link } from "react-router";

type pillActionProps = {
    children: ReactNode;
    icon: "arrows" | "search";
    variant?: "primary" | "outline";
    to?: string;
    onClick?: () => void;
    disabled?: boolean;
}

const icons = {
    arrows: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 17 5-5-5-5" />
            <path d="m13 17 5-5-5-5" />
        </svg>
    ),
    search: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
        </svg>
    ),
};

// The rounded call-to-action with a round icon on the right, from the home and encounter designs.
// Renders a link when given `to`, otherwise a button.
const PillAction = ({ children, icon, variant = "primary", to, onClick, disabled }: pillActionProps) => {
    const className = `inline-flex items-center gap-5 rounded-full py-2 pr-2 pl-7 font-mono text-sm font-medium uppercase tracking-[0.1em] text-cream no-underline transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 ${
        variant === "primary" ? "bg-bark sm:bg-[#33281f]" : "border border-[#4a3b30]"
    }`;
    const iconClass = `flex size-12 items-center justify-center rounded-full ${
        variant === "primary" ? "bg-gold text-ink shadow-[0_0_24px_rgba(224,176,76,0.55)]" : "bg-brick text-cream"
    }`;
    const content = (
        <>
            {children}
            <span className={iconClass}>{icons[icon]}</span>
        </>
    );

    if (to) {
        return (
            <Link to={to} className={className}>
                {content}
            </Link>
        );
    }
    return (
        <button type="button" onClick={onClick} disabled={disabled} className={className}>
            {content}
        </button>
    );
};

export default PillAction;
