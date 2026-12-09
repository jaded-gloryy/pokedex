import type { ReactNode } from "react";

type framedPanelProps = {
    children: ReactNode;
    className?: string;
    // Gold diamonds on the corners, as on the home and encounter cards
    gems?: boolean;
    label?: string;
}

const gemPositions = ["-top-[13px] -left-[13px]", "-top-[13px] -right-[13px]", "-bottom-[13px] -left-[13px]", "-bottom-[13px] -right-[13px]"];

// The cream card with the brick frame used for the battlefield, encounters and featured pokemon.
const FramedPanel = ({ children, className = "", gems = false, label }: framedPanelProps) => (
    <section
        aria-label={label}
        className={`relative rounded-md border-8 border-brick bg-sand shadow-[inset_0_0_0_4px_var(--color-sand),inset_0_0_0_6px_var(--color-umber)] ${className}`}
    >
        {gems &&
            gemPositions.map((position) => (
                <div
                    key={position}
                    aria-hidden="true"
                    className={`absolute ${position} size-3.5 rotate-45 border-2 border-umber bg-gold`}
                />
            ))}
        {children}
    </section>
);

export default FramedPanel;
