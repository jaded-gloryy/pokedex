import type { ReactNode } from "react";

// The dark page every view sits on, with its centered column.
const Screen = ({ children, wide = false }: { children: ReactNode; wide?: boolean }) => (
    <main className="min-h-screen bg-ink px-6 py-10 font-mono text-cream sm:py-12">
        <div className={`mx-auto flex flex-col gap-6 ${wide ? "max-w-[1120px] gap-12" : "max-w-[1000px]"}`}>
            {children}
        </div>
    </main>
);

export default Screen;
