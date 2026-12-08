import { useState, type FormEvent } from "react";

const MAX_NAME_LENGTH = 24;

type mode = "sign-up" | "sign-in";

type authFormProps = {
    onSignUp: (name: string) => Promise<unknown>;
    onSignIn: (name: string) => Promise<unknown>;
}

// Sign up or sign in with a trainer name. A stub until there are real accounts:
// the password can be left empty and isn't sent anywhere.
const AuthForm = ({ onSignUp, onSignIn }: authFormProps) => {
    const [mode, setMode] = useState<mode>("sign-up");
    const [name, setName] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) {
            setError("Enter your trainer name.");
            return;
        }
        setSaving(true);
        setError(null);
        try {
            await (mode === "sign-up" ? onSignUp : onSignIn)(trimmed);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Something went wrong.");
            setSaving(false);
        }
    };

    const tabClass = (tab: mode) =>
        `min-h-11 flex-1 rounded-full font-mono text-xs font-medium uppercase tracking-[0.1em] transition ${
            mode === tab ? "bg-gold text-ink" : "text-muted hover:text-cream"
        }`;
    const inputClass =
        "min-h-12 rounded-xl border-2 border-line bg-ink px-4 font-mono text-cream outline-none focus:border-gold";
    const labelClass = "font-mono text-xs uppercase tracking-[0.1em] text-muted";

    return (
        <form onSubmit={handleSubmit} className="flex w-full max-w-md flex-col gap-4">
            <div role="tablist" aria-label="Sign up or sign in" className="flex gap-1 rounded-full border border-line p-1">
                <button type="button" role="tab" aria-selected={mode === "sign-up"} onClick={() => { setMode("sign-up"); setError(null); }} className={tabClass("sign-up")}>
                    New trainer
                </button>
                <button type="button" role="tab" aria-selected={mode === "sign-in"} onClick={() => { setMode("sign-in"); setError(null); }} className={tabClass("sign-in")}>
                    Sign in
                </button>
            </div>

            <label htmlFor="trainer-name" className={labelClass}>Trainer name</label>
            <input
                id="trainer-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={MAX_NAME_LENGTH}
                autoComplete="username"
                className={inputClass}
            />

            <label htmlFor="trainer-password" className={labelClass}>Password (optional for now)</label>
            <input
                id="trainer-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
                className={inputClass}
            />

            {error && <p role="alert" className="m-0 font-mono text-sm text-[#e8836a]">{error}</p>}

            <button
                type="submit"
                disabled={saving}
                className="mt-2 inline-flex min-h-12 items-center justify-center rounded-full bg-gold px-7 font-mono text-sm font-medium uppercase tracking-[0.1em] text-ink shadow-[0_0_24px_rgba(224,176,76,0.45)] disabled:opacity-50"
            >
                {mode === "sign-up" ? "Start my journey" : "Sign in"}
            </button>
        </form>
    );
};

export default AuthForm;
