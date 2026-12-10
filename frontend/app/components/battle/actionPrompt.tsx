type actionPromptProps = {
    // What happened last turn, in order. Shown above the question.
    messages: string[];
    question?: string;
    // Tapping the box skips ahead while a turn plays
    onTap?: () => void;
}

// The text box beside the moves: last turn's play-by-play, then "What will X do?".
const ActionPrompt = ({ messages, question, onTap }: actionPromptProps) => (
    <div
        aria-live="polite"
        onClick={onTap}
        className="flex flex-[1_1_300px] flex-col justify-center gap-3 rounded-[20px] border border-line bg-bark px-7 py-6 font-pixel text-cream"
    >
        {messages.map((message, i) => (
            <p key={i} className="m-0 text-base leading-snug text-muted">{message}</p>
        ))}
        {question && <p className="m-0 text-2xl leading-tight">{question}</p>}
    </div>
);

export default ActionPrompt;
