import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ChatMessage, Conversation, TurnRequest } from "../types";
import { useCached } from "../lib/cache";
import { intentLabel } from "../lib/catalog";
import { ReportView, Callout } from "./ReportView";
import { ClientDossierView } from "./ClientDossier";
import { ChatBubbles } from "./TaskDetails";
import { Button, Card, Tag, Typing, confirmDialog } from "./ui";
import { LuHistory, LuSendHorizontal, LuSquarePen, LuTrash2, LuX } from "react-icons/lu";

//: The history list open or closed, remembered on this computer only.
const HISTORY_KEY = "milo.chat.history";

export function Chat({
  messages,
  busy,
  loading,
  onAsk,
  onNewChat,
  conversations,
  conversationId,
  onOpen,
  onDelete,
  onLoadList,
}: {
  messages: ChatMessage[];
  busy: boolean;
  loading: boolean;
  onAsk: (prompt: string, request?: TurnRequest) => void;
  onNewChat: () => void;
  conversations: Conversation[] | null;
  conversationId: string | null;
  onOpen: (id: string) => void;
  onDelete: (id: string) => Promise<void>;
  onLoadList: () => void;
}) {
  const [draft, setDraft] = useCached("chat.draft", "");
  const endRef = useRef<HTMLDivElement>(null);
  const [history, setHistory] = useState(() => {
    try {
      return window.innerWidth >= 768 && localStorage.getItem(HISTORY_KEY) !== "closed";
    } catch {
      return window.innerWidth >= 768;
    }
  });

  useEffect(() => {
    if (conversations === null) onLoadList();
  }, [conversations, onLoadList]);

  function toggleHistory() {
    const next = !history;
    setHistory(next);
    try {
      localStorage.setItem(HISTORY_KEY, next ? "open" : "closed");
    } catch {
      // Private window: not remembered.
    }
  }

  /** On a phone the list covers the chat, so picking one closes it. */
  function pick(id: string) {
    onOpen(id);
    if (window.innerWidth < 768) setHistory(false);
  }

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  function submit() {
    const prompt = draft.trim();
    if (!prompt || busy || loading) return;
    onAsk(prompt);
    setDraft("");
  }

  return (
    <Card className="relative flex h-full overflow-hidden">
      {history && (
        <History
          conversations={conversations}
          activeId={conversationId}
          onPick={pick}
          onDelete={onDelete}
          onClose={toggleHistory}
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
      <div className="relative flex shrink-0 items-center gap-1 border-b border-line px-3 py-2.5">
        <IconButton label="היסטוריה" active={history} onClick={toggleHistory}>
          <LuHistory className="h-[1.125rem] w-[1.125rem]" />
        </IconButton>
        <IconButton label="שיחה חדשה" onClick={onNewChat} disabled={busy}>
          <LuSquarePen className="h-[1.125rem] w-[1.125rem]" />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-6">
        {loading ? (
          <div className="fade-in flex gap-3">
            <img src="/milo.png" alt="מילו" className="mt-0.5 h-8 w-8 shrink-0 rounded-xl bg-champagne object-cover" />
            <div className="inline-flex items-center gap-2 rounded-2xl rounded-ss-md border border-line bg-white px-4 py-3 text-xs text-muted">
              <Typing /> טוען את השיחה
            </div>
          </div>
        ) : (
          messages.map((message) => (
            <Bubble key={message.id} message={message} busy={busy} onAsk={onAsk} />
          ))
        )}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 border-t border-line bg-white px-5 py-4">
        <div className="flex items-end gap-3">
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  submit();
                }
              }}
              rows={4}
              placeholder="שאלו על לקוח, על הרשימה שלכם, על הנחה, על מסמך…"
              className="flex-1 resize-none rounded-xl border border-line bg-paper px-3.5 py-2.5 text-sm text-body placeholder:text-muted/70 focus:border-ink-500 focus:bg-white focus:outline-none"
            />
          <Button onClick={submit} disabled={busy || loading || !draft.trim()}>
            <LuSendHorizontal className="h-4 w-4 rotate-180" />
            {/* Icon only on a phone, where the box needs the room. */}
            <span className="sr-only sm:not-sr-only">שלח</span>
          </Button>
        </div>
      </div>
      </div>
    </Card>
  );
}

function IconButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`group relative grid h-9 w-9 place-items-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-ink-600 disabled:opacity-50 ${
        active ? "bg-paper text-ink-900" : "text-muted hover:bg-paper hover:text-ink-900"
      }`}
    >
      {children}
      {/* The label, at once on hover or keyboard focus (the browser's own tooltip is slow). */}
      <span
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-full z-30 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink-900 px-2 py-1 text-[0.6875rem] font-medium text-champagne opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {label}
      </span>
    </button>
  );
}

/** "שאל את מילו" conversations from the last 30 days, newest first. */
function History({
  conversations,
  activeId,
  onPick,
  onDelete,
  onClose,
}: {
  conversations: Conversation[] | null;
  activeId: string | null;
  onPick: (id: string) => void;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const groups = groupByAge(conversations ?? []);
  return (
    <aside className="absolute inset-y-0 start-0 z-20 flex w-64 shrink-0 flex-col border-e border-line bg-white shadow-xl md:static md:w-60 md:shadow-none">
      <div className="flex shrink-0 items-center justify-between px-4 pb-2 pt-4">
        <span className="text-xs font-semibold text-ink-900">היסטוריה</span>
        {/* On a phone the list covers the header, so it closes from here. */}
        <button
          type="button"
          aria-label="סגירה"
          onClick={onClose}
          className="grid h-7 w-7 place-items-center rounded-md text-muted hover:text-ink-900 md:hidden"
        >
          <LuX className="h-4 w-4" />
        </button>
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {conversations === null ? (
          <div className="px-2 py-3">
            <Typing />
          </div>
        ) : !conversations.length ? (
          <p className="px-2 py-3 text-xs text-muted">אין שיחות</p>
        ) : (
          groups.map(([title, items]) => (
            <div key={title} className="mb-2">
              <div className="px-2 pb-1 pt-2 text-[0.6875rem] text-muted">{title}</div>
              {items.map((c) => (
                <div
                  key={c.id}
                  className={`group flex items-center rounded-lg ${
                    c.id === activeId ? "bg-champagne font-medium text-ink-900" : "text-body hover:bg-paper"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onPick(c.id)}
                    title={c.title ?? ""}
                    className="min-w-0 flex-1 truncate px-2 py-2 text-start text-[0.8125rem]"
                  >
                    {c.title || "שיחה"}
                  </button>
                  <button
                    type="button"
                    aria-label="מחיקה"
                    title="מחיקה"
                    onClick={async () => {
                      const yes = await confirmDialog({ title: "למחוק את השיחה?", confirmLabel: "מחיקה", danger: true });
                      if (yes) await onDelete(c.id).catch(() => null);
                    }}
                    className="me-1 grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted hover:text-blocked md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                  >
                    <LuTrash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ))
        )}
      </nav>
    </aside>
  );
}

function groupByAge(conversations: Conversation[]): [string, Conversation[]][] {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const weekAgo = startOfToday.getTime() - 6 * 86_400_000;
  const groups: [string, Conversation[]][] = [
    ["היום", []],
    ["7 ימים אחרונים", []],
    ["ישן יותר", []],
  ];
  for (const c of conversations) {
    const at = new Date(c.updated_at).getTime();
    groups[at >= startOfToday.getTime() ? 0 : at >= weekAgo ? 1 : 2][1].push(c);
  }
  return groups.filter(([, items]) => items.length);
}

function Bubble({
  message,
  busy,
  onAsk,
}: {
  message: ChatMessage;
  busy: boolean;
  onAsk: (prompt: string, request?: TurnRequest) => void;
}) {
  if (message.role === "sigal") {
    return (
      <div className="fade-in flex justify-end">
        <div className="max-w-[78%] rounded-2xl rounded-ee-md bg-ink-900 px-4 py-2.5 text-sm leading-relaxed text-champagne">
          {message.text}
        </div>
      </div>
    );
  }

  return (
    <div className="fade-in flex gap-3">
      <img src="/milo.png" alt="מילו" className="mt-0.5 h-8 w-8 shrink-0 rounded-xl bg-champagne object-cover" />
      <div className="min-w-0 flex-1 space-y-3">
        {message.pending ? (
          <div className="inline-flex items-center gap-2 rounded-2xl rounded-ss-md border border-line bg-white px-4 py-3 text-xs text-muted">
            <Typing /> בודק
          </div>
        ) : (
          <>
            {/* With a report, his reply is that same report as Markdown —
                rendering both would say everything twice. */}
            {message.waiting && (
              <div className="inline-flex items-center gap-2 rounded-2xl rounded-ss-md border border-line bg-white px-4 py-3 text-sm text-body">
                <Typing /> {message.text}
              </div>
            )}
            {message.text && !message.report && !message.waiting && (
              <div
                className={`whitespace-pre-wrap rounded-2xl rounded-ss-md border px-4 py-3 text-sm leading-relaxed ${
                  message.failed
                    ? "border-[#f3d3d0] bg-[#fbeceb] text-blocked"
                    : "border-line bg-white text-body"
                }`}
              >
                <Linked text={message.text} />
              </div>
            )}

            {/* Prefer the structured answer: this console renders it, rather
                than displaying whatever layout the backend chose. `report` is
                the fallback for intents that have no typed payload yet. */}
            {message.data?.kind === "client_dossier" ? (
              <ClientDossierView dossier={message.data} />
            ) : message.data?.kind === "whatsapp_conversation" && message.data.messages.length ? (
              <ChatBubbles chat={message.data.messages} />
            ) : message.data?.kind === "confirm" ? (
              <>
              {message.report && <ReportView report={message.report} />}
              <div className="flex flex-wrap gap-2">
              <Button
                disabled={busy}
                onClick={() =>
                  message.data?.kind === "confirm" &&
                  onAsk(message.data.prompt, {
                    intent: message.data.intent,
                    client_crm_id: message.data.client_crm_id,
                  })
                }
              >
                {message.data.label}
              </Button>
              {message.data.test && (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    message.data?.kind === "confirm" &&
                    message.data.test &&
                    onAsk(message.data.test.prompt, {
                      intent: message.data.intent,
                      client_crm_id: message.data.client_crm_id,
                    })
                  }
                >
                  {message.data.test.label}
                </Button>
              )}
              </div>
              </>
            ) : (
              message.report && <ReportView report={message.report} />
            )}

            {!message.report && !message.data && !!message.missing_information?.length && (
              <Callout tone="warm" title="מידע חסר">
                {message.missing_information}
              </Callout>
            )}
            {!message.report && !message.data && !!message.awaiting?.length && (
              <Callout tone="ink" title="ממתין ל">
                {message.awaiting}
              </Callout>
            )}
            {!!message.withheld?.length && (
              <Callout tone="red" title="הוסתר">
                {message.withheld}
              </Callout>
            )}

            {!message.failed && (message.intent || message.durationMs || message.demo) && (
              <div className="flex flex-wrap items-center gap-2">
                {message.demo && <Tag tone="warm">דוגמה — לא ממילו</Tag>}
                {message.intent && <Tag tone="ink">{intentLabel(message.intent)}</Tag>}
                {message.durationMs != null && (
                  <span className="text-[0.75rem] text-muted">
                    {(message.durationMs / 1000).toFixed(1)}s
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Turn whatever Sigal typed in the client box into the right request field. */
export function clientReference(value: string): TurnRequest {
  const trimmed = value.trim();
  if (!trimmed) return {};
  if (/^[Cc]-?\d+$/.test(trimmed)) return { client_crm_id: trimmed.toUpperCase() };
  if (/^\d{9}$/.test(trimmed)) return { client_id_number: trimmed };
  return { client_name: trimmed };
}

/** Milo's text with every https:// link clickable — e.g. the signing link
 *  "צור לקוח חדש" sends, so it can be opened straight from the chat. */
function Linked({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" rel="noreferrer" dir="ltr" className="break-all underline">
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}
