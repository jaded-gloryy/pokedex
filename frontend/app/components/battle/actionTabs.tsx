export type actionTab = "fight" | "bag" | "switch";

const tabs: { id: actionTab; label: string }[] = [
    { id: "fight", label: "Fight" },
    { id: "bag", label: "Bag" },
    { id: "switch", label: "Switch" },
];

type actionTabsProps = {
    active: actionTab;
    onChange: (tab: actionTab) => void;
    // e.g. no other pokemon to switch to
    disabledTabs?: actionTab[];
    // e.g. no bag in online battles
    hiddenTabs?: actionTab[];
}

// Picks what the player does this turn: attack, use an item, or switch pokemon.
const ActionTabs = ({ active, onChange, disabledTabs = [], hiddenTabs = [] }: actionTabsProps) => (
    <div role="tablist" aria-label="Choose an action" className="flex w-full gap-1 rounded-full border border-line p-1">
        {tabs.filter((tab) => !hiddenTabs.includes(tab.id)).map((tab) => (
            <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active === tab.id}
                onClick={() => onChange(tab.id)}
                disabled={disabledTabs.includes(tab.id)}
                className={`min-h-11 flex-1 rounded-full font-mono text-xs font-medium uppercase tracking-[0.1em] transition disabled:opacity-40 ${
                    active === tab.id ? "bg-gold text-ink" : "text-muted hover:text-cream"
                }`}
            >
                {tab.label}
            </button>
        ))}
    </div>
);

export default ActionTabs;
