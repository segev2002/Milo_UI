import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  deleteConversation,
  getConversation,
  listConversations,
  sendTurn,
} from "../lib/api";
import type { ChatMessage, Conversation, ConversationDetail, TurnRequest } from "../types";

const uid = () => Math.random().toString(36).slice(2, 10);

//: How often an answer Milo is still working on (the renewals search) is checked.
const POLL_MS = 10_000;

const OPENING: ChatMessage = {
  id: "opening",
  role: "milo",
  text: "בוקר טוב, סיגל. אפשר לשאול אותי כל דבר על התיקים — הרשימה שלך להיום, תיק של לקוח, מי נעלם. אני עונה רק מה-CRM ומהמערכות, ואם אני לא יודע אני אומר את זה.",
  at: new Date().toISOString(),
};

/** A saved conversation as chat bubbles. */
function fromServer(detail: ConversationDetail): ChatMessage[] {
  return [
    OPENING,
    ...detail.messages.map(
      (m): ChatMessage => ({
        id: m.id,
        role: m.role === "user" ? "sigal" : "milo",
        text: m.text,
        at: m.at,
        waiting: m.pending,
        intent: m.intent,
        status: m.status,
        report: m.report ?? null,
        data: m.data ?? null,
        missing_information: m.missing_information,
      }),
    ),
  ];
}

export function useMilo() {
  const [messages, setMessages] = useState<ChatMessage[]>([OPENING]);
  const [busy, setBusy] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  //: A saved conversation is on its way from the server (2-3 seconds).
  const [loading, setLoading] = useState(false);
  //: The conversation in view, for answers that arrive after the user moved on.
  //  Set together with `conversationId` everywhere it changes.
  const current = useRef<string | null>(null);

  const refreshList = useCallback(async () => {
    try {
      setConversations(await listConversations());
    } catch {
      // The list is a convenience: the chat works without it.
    }
  }, []);

  const ask = useCallback(
    async (prompt: string, request: TurnRequest = {}) => {
      const label = prompt.trim();
      if (!label && !request.intent) return;

      const askedAt = new Date().toISOString();
      const outgoing: ChatMessage = { id: uid(), role: "sigal", text: label, at: askedAt };
      const placeholderId = uid();
      setMessages((prev) => [
        ...prev,
        outgoing,
        { id: placeholderId, role: "milo", text: "", at: askedAt, pending: true },
      ]);
      setBusy(true);

      const started = performance.now();
      try {
        const result = await sendTurn({
          message: label,
          ...request,
          conversation_id: current.current,
        });
        const durationMs = Math.round(performance.now() - started);

        setMessages((prev) =>
          prev.map((message) =>
            message.id === placeholderId
              ? {
                  ...message,
                  pending: false,
                  waiting: result.pending,
                  text: result.reply,
                  intent: result.intent,
                  status: result.status,
                  report: result.report,
                  data: result.data ?? null,
                  missing_information: result.missing_information,
                  awaiting: result.awaiting,
                  withheld: result.withheld,
                  durationMs,
                }
              : message,
          ),
        );
        if (result.conversation_id && !current.current) {
          current.current = result.conversation_id;
          setConversationId(result.conversation_id);
        }
        void refreshList();

        if (request.intent === "restart") {
          current.current = null;
          setMessages([OPENING]);
          setConversationId(null);
        }
        return result;
      } catch (error) {
        const durationMs = Math.round(performance.now() - started);
        const text =
          error instanceof ApiError ? error.message : "משהו השתבש בפנייה למילו.";
        setMessages((prev) =>
          prev.map((message) =>
            message.id === placeholderId
              ? { ...message, pending: false, failed: true, text, durationMs }
              : message,
          ),
        );
        return null;
      } finally {
        setBusy(false);
      }
    },
    [refreshList],
  );

  /** Open a saved conversation (from the list, or a WhatsApp link). */
  const open = useCallback(async (id: string) => {
    if (id === current.current) return true;
    const previous = current.current;
    // Marked at once, so the list shows the pick while it loads.
    current.current = id;
    setConversationId(id);
    setLoading(true);
    try {
      const detail = await getConversation(id);
      // Another conversation was picked meanwhile: that one wins.
      if (current.current === id) setMessages(fromServer(detail));
      return true;
    } catch {
      if (current.current === id) {
        current.current = previous;
        setConversationId(previous);
      }
      return false;
    } finally {
      if (current.current === id || current.current === previous) setLoading(false);
    }
  }, []);

  const newChat = useCallback(() => {
    setLoading(false);
    current.current = null;
    setConversationId(null);
    setMessages([OPENING]);
  }, []);

  const remove = useCallback(
    async (id: string) => {
      await deleteConversation(id);
      if (current.current === id) newChat();
      setConversations((prev) => prev?.filter((c) => c.id !== id) ?? null);
    },
    [newChat],
  );

  //: An answer still coming: check the conversation until it arrives.
  const waiting = messages.some((m) => m.waiting);
  useEffect(() => {
    if (!waiting || !conversationId) return;
    const timer = window.setInterval(async () => {
      let detail: ConversationDetail;
      try {
        detail = await getConversation(conversationId);
      } catch {
        return;
      }
      if (current.current !== conversationId || detail.messages.some((m) => m.pending)) return;
      setMessages(fromServer(detail));
      void refreshList();
      if (document.hidden && "Notification" in window && Notification.permission === "granted") {
        const note = new Notification("מילו סיים לחפש", { body: detail.title ?? "", tag: conversationId });
        note.onclick = () => {
          window.focus();
          note.close();
        };
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [waiting, conversationId, refreshList]);

  return { messages, busy, loading, ask, newChat, open, remove, conversationId, conversations, refreshList };
}
