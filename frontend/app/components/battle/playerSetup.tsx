import { useState, type FormEvent } from "react";

const MAX_NAME_LENGTH = 24;

type playerSetupProps = {
    onSubmit: (name: string) => Promise<unknown>;
}

// Asks a new player for their trainer name before their first battle.
const PlayerSetup = ({ onSubmit }: playerSetupProps) => {
    const [name, setName] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) {
            setError("Enter a name.");
            return;
        }
        setSaving(true);
        setError(null);
        try {
            await onSubmit(trimmed);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't save your name.");
            setSaving(false);
        }
    };

    return (
        <form
            onSubmit={handleSubmit}
            className="mx-auto flex w-full max-w-md flex-col gap-4 rounded-[20px] border border-line bg-bark p-8"
        >
            <h2 className="m-0 font-pixel text-2xl text-cream">New trainer</h2>
            <label htmlFor="trainer-name" className="font-mono text-xs uppercase tracking-[0.1em] text-muted">
                What's your name?
            </label>
            <input
                id="trainer-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={MAX_NAME_LENGTH}
                autoComplete="nickname"
                className="min-h-12 rounded-xl border-2 border-line bg-ink px-4 font-mono text-cream outline-none focus:border-gold"
            />
            {error && <p role="alert" className="m-0 font-mono text-sm text-[#e8836a]">{error}</p>}
            <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-gold px-7 font-mono text-sm font-medium uppercase tracking-[0.1em] text-ink disabled:opacity-50"
            >
                Let's go
            </button>
        </form>
    );
};

export default PlayerSetup;
