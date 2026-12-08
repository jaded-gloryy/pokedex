import type { ReactNode } from "react";

// The framed arena. Children are the rows: opponent on top, the player below.
const Battlefield = ({ children }: { children: ReactNode }) => (
    <section
        aria-label="Battlefield"
        className="flex flex-col gap-4 rounded-md border-8 border-brick bg-sand p-6 shadow-[inset_0_0_0_4px_var(--color-sand),inset_0_0_0_6px_var(--color-umber)] sm:p-8"
    >
        {children}
    </section>
);

export default Battlefield;
