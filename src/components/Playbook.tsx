import { useEffect, useState, type ReactNode } from "react";
import {
  LuCake,
  LuCalendarClock,
  LuClipboardList,
  LuFileSpreadsheet,
  LuListChecks,
  LuPackageSearch,
  LuUserPlus,
  LuUserSearch,
  LuUserX,
} from "react-icons/lu";
import { SiWhatsapp } from "react-icons/si";
import { SCENARIOS } from "../lib/catalog";
import { useCached } from "../lib/cache";
import type { ScenarioMeta } from "../lib/catalog";
import type { TurnRequest } from "../types";
import { clientReference } from "./Chat";
import { Window } from "./Systems";
import { Button, MonthField, TiltCard } from "./ui";

/** Each skill's card: an icon on the white tile and a face colour, in the console's own greens and blues. */
const LOOK: Record<string, { icon: ReactNode; color: string }> = {
  missing_products: { icon: <LuPackageSearch className="h-full w-full text-[#0b6b57]" />, color: "linear-gradient(135deg, #0b6b57, #063d33)" },
  birthdays: { icon: <LuCake className="h-full w-full text-[#c2410c]" />, color: "linear-gradient(135deg, #d97706, #9a3412)" },
  inactive_clients: { icon: <LuUserX className="h-full w-full text-[#475569]" />, color: "linear-gradient(135deg, #475569, #1e293b)" },
  client_overview: { icon: <LuUserSearch className="h-full w-full text-[#1d4ed8]" />, color: "linear-gradient(135deg, #2563eb, #1e3a8a)" },
  client_search: { icon: <LuUserSearch className="h-full w-full text-[#1d4ed8]" />, color: "linear-gradient(135deg, #2563eb, #1e3a8a)" },
  process_status: { icon: <LuListChecks className="h-full w-full text-[#0e7490]" />, color: "linear-gradient(135deg, #0891b2, #155e75)" },
  whatsapp_conversation: { icon: <SiWhatsapp className="h-full w-full text-[#25d366]" />, color: "linear-gradient(135deg, #25d366, #128c7e)" },
  open_tasks: { icon: <LuClipboardList className="h-full w-full text-[#6d28d9]" />, color: "linear-gradient(135deg, #7c3aed, #4c1d95)" },
  create_client: { icon: <LuUserPlus className="h-full w-full text-[#0f766e]" />, color: "linear-gradient(135deg, #14b8a6, #0f5f59)" },
  analyze_client: { icon: <LuFileSpreadsheet className="h-full w-full text-[#15803d]" />, color: "linear-gradient(135deg, #16a34a, #14532d)" },
  policy_renewals: { icon: <LuCalendarClock className="h-full w-full text-[#b45309]" />, color: "linear-gradient(135deg, #b45309, #78350f)" },
};
const FALLBACK = { icon: <LuListChecks className="h-full w-full text-ink-700" />, color: "linear-gradient(135deg, #0b6b57, #063d33)" };

/**
 * מה הוא יודע לעשות — every skill Milo has, as the same 3D card as חיבורים.
 * A skill that needs a client (or a phone) asks for it in a window before it runs.
 */
export function Playbook({
  busy,
  onRun,
}: {
  busy: boolean;
  onRun: (prompt: string, request: TurnRequest) => void;
}) {
  const [open, setOpen] = useState<ScenarioMeta | null>(null);
  const big = useBigScreen();

  return (
    <div className="space-y-5">
      {/* A big screen has room for the full cards; a smaller one gets compact cards, so all fit one page. */}
      <div className={big ? "grid gap-6 sm:grid-cols-2 xl:grid-cols-3" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-4"}>
        {SCENARIOS.map((scenario) => {
          const look = LOOK[scenario.intent] ?? FALLBACK;
          return (
            <TiltCard
              key={scenario.intent}
              title={scenario.name}
              subtitle={subtitleOf(scenario)}
              description={scenario.what}
              logo={look.icon}
              color={look.color}
              compact={!big}
              actionText={
                scenario.monthInput
                  ? "בחירת חודש והרצה"
                  : scenario.filterInput
                    ? "בחירת סינון והרצה"
                    : scenario.needsClient
                    ? scenario.phoneInput
                      ? "הרץ עם טלפון"
                      : "בחירת לקוח והרצה"
                    : "הרץ עכשיו"
              }
              disabled={busy}
              onAction={() =>
                scenario.needsClient ? setOpen(scenario) : onRun(scenario.prompt, { intent: scenario.intent })
              }
            />
          );
        })}
      </div>

      {open?.monthInput && (
        <RenewalsWindow
          scenario={open}
          busy={busy}
          onClose={() => setOpen(null)}
          onRun={(prompt, request) => {
            setOpen(null);
            onRun(prompt, request);
          }}
        />
      )}
      {open?.filterInput && (
        <FilterWindow
          scenario={open}
          busy={busy}
          onClose={() => setOpen(null)}
          onRun={(prompt, request) => {
            setOpen(null);
            onRun(prompt, request);
          }}
        />
      )}
      {open && !open.monthInput && !open.filterInput && (
        <ClientWindow
          scenario={open}
          busy={busy}
          onClose={() => setOpen(null)}
          onRun={(prompt, request) => {
            setOpen(null);
            onRun(prompt, request);
          }}
        />
      )}
    </div>
  );
}

//: Tailwind's 2xl: from here the full cards look right.
const BIG_SCREEN = "(min-width: 96rem)";

function useBigScreen(): boolean {
  const [big, setBig] = useState(() => window.matchMedia(BIG_SCREEN).matches);
  useEffect(() => {
    const query = window.matchMedia(BIG_SCREEN);
    const onChange = () => setBig(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return big;
}

/** "#1 · שבועי · לפי בקשה", or who it is for when it has no scenario number. */
function subtitleOf(scenario: ScenarioMeta): string {
  const tag = scenario.scenario ? `#${scenario.scenario}` : scenario.audience === "client" ? "פונה ללקוח" : null;
  return [tag, scenario.cadence].filter(Boolean).join(" · ");
}

/** The client (or phone) a skill runs on, then run it. Remembers the last one per skill. */
function ClientWindow({
  scenario,
  busy,
  onClose,
  onRun,
}: {
  scenario: ScenarioMeta;
  busy: boolean;
  onClose: () => void;
  onRun: (prompt: string, request: TurnRequest) => void;
}) {
  const [client, setClient] = useCached(`playbook.client.${scenario.intent}`, "");
  //: Where a new client is opened: PolyWizz, or Surense ("בשורנס" added to the prompt).
  const [provider, setProvider] = useCached<"polywizz" | "surense">(
    `playbook.provider.${scenario.intent}`,
    "polywizz",
  );
  const look = LOOK[scenario.intent] ?? FALLBACK;
  const value = client.trim();
  const suffix = scenario.providerChoice && provider === "surense" ? " בשורנס" : "";

  function run() {
    if (!value) return;
    if (scenario.phoneInput) onRun(`${scenario.prompt} ${value}${suffix}`, { intent: scenario.intent });
    else onRun(scenario.prompt, { intent: scenario.intent, ...clientReference(client) });
  }

  return (
    <Window title={scenario.name} logo={<span className="h-9 w-9">{look.icon}</span>} onClose={onClose}>
      <p className="text-body">{scenario.what}</p>
      <div>
        <label htmlFor={`playbook-${scenario.intent}`} className="block text-sm font-semibold text-ink-900">
          {scenario.phoneInput ? "טלפון הלקוח" : "לקוח"}
        </label>
        <input
          id={`playbook-${scenario.intent}`}
          autoFocus
          value={client}
          dir={scenario.phoneInput ? "ltr" : undefined}
          onChange={(event) => setClient(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && run()}
          placeholder={scenario.phoneInput ? "050-0000000" : "שם, C-1003 או מספר זהות"}
          className="mt-1.5 w-full rounded-xl border border-line bg-paper px-3.5 py-2.5 text-base text-body outline-none placeholder:text-muted/60 focus:border-ink-500 focus:bg-white"
        />
      </div>
      {scenario.providerChoice && (
        <div>
          <p className="text-sm font-semibold text-ink-900">איפה לפתוח את הלקוח</p>
          <div className="mt-1.5 grid grid-cols-2 gap-2" role="group" aria-label="איפה לפתוח את הלקוח">
            {(
              [
                ["polywizz", "PolyWizz"],
                ["surense", "שורנס"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setProvider(id)}
                aria-pressed={provider === id}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 font-semibold transition-colors ${
                  provider === id
                    ? "border-ink-900 bg-ink-900 text-champagne"
                    : "border-line bg-paper text-ink-700 hover:bg-white"
                }`}
              >
                <img src={`/systems/${id}.png`} alt="" className="h-6 w-6 rounded-md bg-white object-contain p-0.5" />
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" onClick={onClose}>
          ביטול
        </Button>
        <Button disabled={busy || !value} onClick={run}>
          הרץ עכשיו
        </Button>
      </div>
    </Window>
  );
}

const KINDS: { key: string; label: string }[] = [
  { key: "life", label: "חיים / ריסק" },
  { key: "mortgage", label: "חיים משכנתא" },
  { key: "health", label: "בריאות" },
];

/** This month, 3 years ago — when a policy usually comes up for renewal. */
function renewalMonth(): string {
  const now = new Date();
  return `${now.getFullYear() - 3}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** The renewals search: the month the policies started (3 years ago by default) and their kinds. */
function RenewalsWindow({
  scenario,
  busy,
  onClose,
  onRun,
}: {
  scenario: ScenarioMeta;
  busy: boolean;
  onClose: () => void;
  onRun: (prompt: string, request: TurnRequest) => void;
}) {
  const [month, setMonth] = useState(renewalMonth);
  const [kinds, setKinds] = useState<string[]>(KINDS.map((k) => k.key));
  const look = LOOK[scenario.intent] ?? FALLBACK;

  function run() {
    if (!month || !kinds.length) return;
    const [year, number] = month.split("-");
    onRun(`${scenario.prompt} ${number}.${year}`, { intent: scenario.intent, parameters: { month, kinds } });
  }

  return (
    <Window title={scenario.name} logo={<span className="h-9 w-9">{look.icon}</span>} onClose={onClose}>
      <p className="text-body">{scenario.what}</p>
      <div>
        <span className="block text-sm font-semibold text-ink-900">חודש תחילת הפוליסה</span>
        <MonthField value={month} onChange={setMonth} max={new Date().toISOString().slice(0, 7)} className="mt-1.5" />
      </div>
      <div>
        <p className="text-sm font-semibold text-ink-900">סוג ביטוח</p>
        <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label="סוג ביטוח">
          {KINDS.map((kind) => {
            const on = kinds.includes(kind.key);
            return (
              <button
                key={kind.key}
                type="button"
                aria-pressed={on}
                onClick={() => setKinds(on ? kinds.filter((k) => k !== kind.key) : [...kinds, kind.key])}
                className={`rounded-xl border px-3.5 py-2 font-semibold transition-colors ${
                  on ? "border-ink-900 bg-ink-900 text-champagne" : "border-line bg-paper text-ink-700 hover:bg-white"
                }`}
              >
                {kind.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" onClick={onClose}>
          ביטול
        </Button>
        <Button disabled={busy || !month || !kinds.length} onClick={run}>
          הרץ עכשיו
        </Button>
      </div>
    </Window>
  );
}

/** The client report's fields: Surense's own codes (`employmentStatus`, `gender`,
 *  `maritalStatus`, `kupatHolim`), and the label the agent sees. */
const FILTERS: { key: string; title: string; options: [string, string][] }[] = [
  {
    key: "employment_status",
    title: "מצב תעסוקתי",
    options: [
      ["1", "שכיר/ה"],
      ["2", "עצמאי/ת"],
      ["3", "שכיר/ה ועצמאי/ת"],
      ["4", "שכיר/ה בעל/ת שליטה"],
      ["6", "שכיר/ה בעל/ת שליטה ועצמאי/ת"],
      ["5", "לא מועסק/ת"],
      ["7", "פנסיונר/ית"],
    ],
  },
  { key: "gender", title: "מין", options: [["2", "זכר"], ["3", "נקבה"]] },
  {
    key: "marital_status",
    title: "מצב משפחתי",
    options: [
      ["1", "רווק/ה"],
      ["2", "נשוי/אה"],
      ["3", "גרוש/ה"],
      ["4", "אלמן/ה"],
      ["5", "ידוע/ה בציבור"],
    ],
  },
  {
    key: "kupat_holim",
    title: "קופת חולים",
    options: [
      ["1", "כללית"],
      ["2", "מכבי"],
      ["3", "מאוחדת"],
      ["4", "לאומית"],
      ["5", 'צה"לית'],
    ],
  },
];

/** One toggle in a filter group, in the renewals window's style. */
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`rounded-xl border px-3.5 py-2 font-semibold transition-colors ${
        on ? "border-ink-900 bg-ink-900 text-champagne" : "border-line bg-paper text-ink-700 hover:bg-white"
      }`}
    >
      {children}
    </button>
  );
}

/** סקירת לקוח: the fields to filter on. Every field picked filters, and shows as a column. */
function FilterWindow({
  scenario,
  busy,
  onClose,
  onRun,
}: {
  scenario: ScenarioMeta;
  busy: boolean;
  onClose: () => void;
  onRun: (prompt: string, request: TurnRequest) => void;
}) {
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [ageFrom, setAgeFrom] = useState("");
  const [ageTo, setAgeTo] = useState("");
  const [minor, setMinor] = useState<boolean | null>(null);
  const look = LOOK[scenario.intent] ?? FALLBACK;

  //: "מגיל" must not be above "עד גיל" (equal is one age).
  const ageInvalid = ageFrom !== "" && ageTo !== "" && Number(ageFrom) > Number(ageTo);
  const age = ageFrom || ageTo ? { from: ageFrom ? Number(ageFrom) : null, to: ageTo ? Number(ageTo) : null } : null;
  const ageText = ageFrom && ageTo ? `גיל ${ageFrom}–${ageTo}` : ageFrom ? `גיל ${ageFrom} ומעלה` : ageTo ? `גיל עד ${ageTo}` : "";
  const labels = [
    ...FILTERS.flatMap((f) => f.options.filter(([code]) => picked[f.key]?.includes(code)).map(([, label]) => label)),
    ageText,
    minor === null ? "" : minor ? "קטינים" : "לא קטינים",
  ].filter(Boolean);

  function toggle(key: string, code: string) {
    const now = picked[key] ?? [];
    setPicked({ ...picked, [key]: now.includes(code) ? now.filter((c) => c !== code) : [...now, code] });
  }

  function run() {
    if (!labels.length || ageInvalid) return;
    const parameters: Record<string, unknown> = Object.fromEntries(
      Object.entries(picked).filter(([, codes]) => codes.length),
    );
    if (age) parameters.age = age;
    if (minor !== null) parameters.minor = minor;
    onRun(`${scenario.prompt} ${labels.join(", ")}`, { intent: scenario.intent, parameters });
  }

  return (
    <Window title={scenario.name} logo={<span className="h-9 w-9">{look.icon}</span>} onClose={onClose}>
      <p className="text-body">{scenario.what}</p>
      {FILTERS.map((filter) => (
        <div key={filter.key}>
          <p className="text-sm font-semibold text-ink-900">{filter.title}</p>
          <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label={filter.title}>
            {filter.options.map(([code, label]) => (
              <Chip key={code} on={!!picked[filter.key]?.includes(code)} onClick={() => toggle(filter.key, code)}>
                {label}
              </Chip>
            ))}
          </div>
        </div>
      ))}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-sm font-semibold text-ink-900">גיל</p>
          <div className="mt-1.5 flex items-center gap-2">
            {[
              ["מגיל", ageFrom, setAgeFrom],
              ["עד גיל", ageTo, setAgeTo],
            ].map(([label, value, set]) => (
              <input
                key={label as string}
                type="number"
                min={0}
                max={120}
                inputMode="numeric"
                aria-label={label as string}
                placeholder={label as string}
                value={value as string}
                onChange={(event) => (set as (v: string) => void)(event.target.value)}
                aria-invalid={ageInvalid}
                className={`w-full rounded-xl border ${ageInvalid ? "border-blocked" : "border-line"} bg-paper px-3 py-2 text-base text-body outline-none placeholder:text-muted/60 focus:border-ink-500 focus:bg-white`}
              />
            ))}
          </div>
          {ageInvalid && (
            <p role="alert" className="mt-1 text-sm text-blocked">
              "מגיל" צריך להיות קטן מ"עד גיל".
            </p>
          )}
        </div>
        <div>
          <p className="text-sm font-semibold text-ink-900">קטין/ה</p>
          <div className="mt-1.5 flex gap-2" role="group" aria-label="קטין/ה">
            <Chip on={minor === true} onClick={() => setMinor(minor === true ? null : true)}>
              כן
            </Chip>
            <Chip on={minor === false} onClick={() => setMinor(minor === false ? null : false)}>
              לא
            </Chip>
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" onClick={onClose}>
          ביטול
        </Button>
        <Button disabled={busy || !labels.length || ageInvalid} onClick={run}>
          הרץ עכשיו
        </Button>
      </div>
    </Window>
  );
}
