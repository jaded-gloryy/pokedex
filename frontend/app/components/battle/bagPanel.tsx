import type { battlePokemon } from "~/types";

// How much each item heals, matching the server.
const itemInfo: Record<string, { label: string; heals: number }> = {
    potion: { label: "Potion", heals: 20 },
    "super-potion": { label: "Super Potion", heals: 50 },
};

export const itemLabel = (name: string) => itemInfo[name]?.label ?? name.replace(/-/g, " ");

type bagPanelProps = {
    items: { name: string; quantity: number }[];
    target: battlePokemon | undefined;
    onUse: (itemName: string) => void;
    disabled?: boolean;
}

// The items the player brought. Using one heals the active pokemon and takes the turn.
const BagPanel = ({ items, target, onUse, disabled }: bagPanelProps) => {
    const fullHp = target ? target.currentHp >= target.maxHp : true;
    return (
        <div className="flex flex-col gap-3">
            {fullHp && <p className="m-0 font-mono text-xs uppercase tracking-[0.1em] text-muted">{target?.name ?? "Your Pokémon"} is at full HP</p>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {items.map((item) => (
                    <button
                        key={item.name}
                        type="button"
                        onClick={() => onUse(item.name)}
                        disabled={disabled || item.quantity <= 0 || fullHp}
                        className="flex min-h-15 items-center justify-between gap-3 rounded-xl border-3 border-umber bg-sand px-4 py-3 text-left text-umber shadow-[0_4px_0_var(--color-umber)] transition-all duration-75 hover:brightness-105 active:translate-y-1 active:shadow-none disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <span className="flex flex-col">
                            <span className="font-pixel text-lg font-bold uppercase">{itemLabel(item.name)}</span>
                            {itemInfo[item.name] && (
                                <span className="font-mono text-xs text-sepia">Heals {itemInfo[item.name].heals} HP</span>
                            )}
                        </span>
                        <span className="font-mono text-sm font-medium">×{item.quantity}</span>
                    </button>
                ))}
                {items.length === 0 && <p className="m-0 font-mono text-sm text-muted">Your bag is empty.</p>}
            </div>
        </div>
    );
};

export default BagPanel;
