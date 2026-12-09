import { useEffect } from "react";
import { useNavigate } from "react-router";
import AuthForm from "~/components/authForm";
import FramedPanel from "~/components/framedPanel";
import Screen from "~/components/screen";
import { useStoredPlayer } from "~/hooks/usePlayer";
import { GAME_TITLE } from "~/config";

export function meta() {
    return [{ title: GAME_TITLE }, { name: "description", content: "Battle computer trainers and catch wild Pokémon." }];
}

// The page for new and signed-out trainers. A trainer this browser remembers goes
// straight to their home page.
export default function Welcome() {
    const navigate = useNavigate();
    const { player, loading, signUp, signIn } = useStoredPlayer();

    useEffect(() => {
        if (player) navigate(`/${player.id}`, { replace: true });
    }, [player, navigate]);

    if (loading || player) {
        return <Screen wide><p className="font-mono text-muted">Loading…</p></Screen>;
    }

    return (
        <Screen wide>
            <section
                aria-label="Welcome"
                className="flex flex-wrap items-center justify-between gap-12 rounded-[28px] border border-line bg-bark p-8 shadow-[0_30px_80px_rgba(0,0,0,0.5)] sm:p-14"
            >
                <div className="flex flex-[1_1_420px] flex-col gap-5">
                    <span className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-gold">Welcome, trainer</span>
                    <h1 className="m-0 font-pixel text-5xl leading-none font-bold tracking-wide text-cream sm:text-7xl">{GAME_TITLE}</h1>
                    <p className="m-0 max-w-[440px] font-mono text-sm leading-relaxed uppercase tracking-[0.06em] text-muted">
                        Battle computer trainers. Catch wild Pokémon. Build your team.
                    </p>
                </div>
                <FramedPanel gems className="flex w-full max-w-md flex-col gap-4 p-7">
                    <div className="rounded-2xl bg-bark p-6">
                        <AuthForm onSignUp={signUp} onSignIn={signIn} />
                    </div>
                </FramedPanel>
            </section>
        </Screen>
    );
}
