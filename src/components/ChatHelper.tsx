import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CloseIcon } from './Icons';
import './ChatHelper.css';

interface Message {
  id: number;
  from: 'you' | 'valor';
  text: string;
}

const GREETING = 'Ask me to play a song, artist or album, skip, shuffle, or open sleep mode. Type "help" for everything I understand.';
const SUGGESTIONS = ["What's playing?", 'Shuffle on', 'Sleep mode'];

/** A small folded tab in the left strip that opens into an offline command chat. */
export function ChatHelper({ answer }: { answer: (text: string) => string }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<Message[]>([{ id: 0, from: 'valor', text: GREETING }]);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const send = (text: string) => {
    const t = text.trim();
    if (!t) return;
    const reply = answer(t);
    const id = (nextId.current += 2);
    const added: Message[] = [
      { id: id - 1, from: 'you', text: t },
      { id, from: 'valor', text: reply },
    ];
    setMessages((m) => [...m, ...added].slice(-40));
    setDraft('');
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(draft);
  };

  if (!open) {
    return (
      <button type="button" className="chat-tab" onClick={() => setOpen(true)} aria-expanded="false">
        <span className="chat-tab-dot" aria-hidden="true" />
        Ask Valor
      </button>
    );
  }

  return (
    <section
      className="chat-panel"
      aria-label="Ask Valor"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <header className="chat-head">
        <span className="chat-tab-dot" aria-hidden="true" />
        <strong>Ask Valor</strong>
        <span className="chat-note">Works offline</span>
        <button type="button" className="chat-close" onClick={() => setOpen(false)} aria-label="Close chat">
          <CloseIcon size={12} />
        </button>
      </header>
      <div className="chat-log" ref={log} aria-live="polite">
        {messages.map((m) => (
          <p key={m.id} className={`chat-msg from-${m.from}`}>
            {m.text}
          </p>
        ))}
      </div>
      <div className="chat-suggestions">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" onClick={() => send(s)}>
            {s}
          </button>
        ))}
      </div>
      <form className="chat-input" onSubmit={onSubmit}>
        <input
          ref={input}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Play hope…"
          aria-label="Message"
          maxLength={200}
        />
        <button type="submit" disabled={!draft.trim()}>
          Send
        </button>
      </form>
    </section>
  );
}
