import type { Intent } from "../types";

export interface ScenarioMeta {
  intent: Intent;
  scenario: number | null;
  name: string;
  what: string;
  cadence: string;
  needsClient: boolean;
  prompt: string;
  audience: "sigal" | "client";
  /** Asks for the client's phone, sent with the prompt — not a client reference. */
  phoneInput?: boolean;
  /** Offers PolyWizz | Surense; Surense adds "בשורנס" to the prompt. */
  providerChoice?: boolean;
  /** Asks for a month and policy kinds (the renewals search). */
  monthInput?: boolean;
  /** Asks for the client fields to filter on (the client report). */
  filterInput?: boolean;
}

/** Mirrors agent-spec.md's ten scenarios plus the conversational extras. */
export const SCENARIOS: ScenarioMeta[] = [
  {
    intent: "birthdays",
    scenario: 2,
    name: "ימי הולדת היום",
    what: "למי יש יום הולדת היום, עם פרטי קשר. אומר במפורש כשלאף אחד אין.",
    cadence: "08:00 יומי",
    needsClient: false,
    prompt: "יש ימי הולדת היום?",
    audience: "sigal",
  },
  {
    intent: "inactive_clients",
    scenario: 8,
    name: "לקוחות לא פעילים",
    what: "ללא פעולה בתיק בין שנתיים לשלוש שנים, עם אפשרות לשלוח להם מייל.",
    cadence: "שבועי",
    needsClient: false,
    prompt: "אילו לקוחות לא פעילים?",
    audience: "sigal",
  },
  {
    intent: "client_search",
    scenario: null,
    name: "סקירת לקוח",
    what: "כל הלקוחות לפי מצב תעסוקתי (מנתוני המסלקה), גיל, קטין, מין ומצב משפחתי — טבלה עם כפתור לתיק בשורנס ולוואטסאפ.",
    cadence: "לפי בקשה",
    needsClient: true,
    prompt: "תייצא לי דוח עם:",
    audience: "sigal",
    filterInput: true,
  },
  {
    intent: "whatsapp_conversation",
    scenario: null,
    name: "שיחת וואטסאפ",
    what: "השיחה של מילו עם מספר טלפון, מתוך יומן הוואטסאפ.",
    cadence: "לפי בקשה",
    needsClient: true,
    phoneInput: true,
    prompt: "הראה לי את השיחה עם",
    audience: "sigal",
  },
  {
    intent: "create_client",
    scenario: null,
    name: "יצירת לקוח חדש",
    what: "PolyWizz: SMS עם קישור למילוי פרטים וחתימה, וכשכל המידע מחברות הביטוח יגיע – תיפתח משימה. שורנס: פותח את הלקוח בשורנס ושולח SMS עם קישור לחתימה על ייפוי הכוח (נספח א, ב, ה).",
    cadence: "לפי בקשה",
    needsClient: true,
    phoneInput: true,
    providerChoice: true,
    prompt: "צור לקוח חדש",
    audience: "sigal",
  },
  {
    intent: "policy_renewals",
    scenario: null,
    name: "חידושים",
    what: "ביטוחי חיים / ריסק, חיים משכנתא ובריאות שהתחילו בחודש מסוים — ברירת מחדל: לפני 3 שנים. החיפוש עובר על כל הלקוחות ולוקח כמה דקות; התשובה מגיעה לשיחה.",
    cadence: "לפי בקשה",
    needsClient: true,
    monthInput: true,
    prompt: "חידושים",
    audience: "sigal",
  },
  {
    intent: "analyze_client",
    scenario: null,
    name: "ניתוח תיק",
    what: "ניתוח תיק בגוגל שיטס ללקוח קיים, מנתוני PolyWizz. מילו מבקש אישור לפני שמתחיל (הפעולה עולה כסף), וכשהניתוח מוכן נפתחת משימה עם קישור.",
    cadence: "לפי בקשה",
    needsClient: true,
    prompt: "ניתוח תיק",
    audience: "sigal",
  },
];

export const INTENT_LABELS: Record<string, string> = {
  // Off the actions page, but Milo still answers them in chat.
  missing_products: "מוצרים חסרים",
  client_overview: "סקירת לקוח",
  process_status: "סטטוס תהליך",
  open_tasks: "משימות פתוחות",
  ...Object.fromEntries(SCENARIOS.map((s) => [s.intent, s.name])),
  restart: "התחלת שיחה מחדש",
  help: "עזרה",
  unknown: "שיחה חופשית",
};

export function intentLabel(intent: string | null | undefined): string {
  if (!intent) return "לא נותב";
  return INTENT_LABELS[intent] ?? intent.replace(/_/g, " ");
}
