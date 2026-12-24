import type {
  AgencyPeriod,
  AgencySummary,
  AllowedUser,
  ApiKeyExpiry,
  AuthConfig,
  CallTranscription,
  Campaign,
  CampaignInput,
  ConsoleActivity,
  Conversation,
  ConversationDetail,
  MiloNotification,
  SaleRow,
  SalesSheet,
  SheetColumn,
  SheetStat,
  SalesSheetRows,
  ServiceRow,
  SystemsState,
  Health,
  Identity,
  Person,
  Task,
  TaskDraft,
  TaskChatMessage,
  TaskPriority,
  TurnRequest,
  TurnResponse,
  UsageMonth,
  WhatsAppCode,
} from "../types";

const ENV_BASE = (import.meta.env.VITE_MILO_API_URL as string | undefined) ?? "";

/**
 * The console is the agency's own screen — Sigal's team, not the public. Every
 * call to /agent and /crm carries the session cookie the server set at sign-in;
 * nothing here reads or stores it, because it is httpOnly and script cannot.
 * That is the point: an XSS bug in this console cannot steal a session.
 *
 * `baseUrl` stays empty in development so the Vite proxy forwards a relative
 * path; a deployed build sets `VITE_MILO_API_URL` to the API origin instead,
 * and the deployment keeps the paths same-origin — which is also what makes
 * the browser send the cookie at all.
 */
export const session = {
  /** Empty is meaningful: it means same origin, i.e. the Vite dev proxy. */
  get baseUrl(): string {
    return ENV_BASE;
  },
};

/** What to do when the server says the session is gone. Set once, by App, so
 *  a 401 from any screen means the same thing: back to the sign-in page. */
let onUnauthorized: () => void = () => {};

export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly httpStatus?: number,
  ) {
    super(message);
  }
}

function url(path: string): string {
  return `${session.baseUrl}${path}`;
}

/* --- what is on its way ---------------------------------------------------
   How many calls to Milo are waiting for an answer, for the loading bar at the
   top of the console (ui.tsx LoadingBar). */
let pending = 0;
const listeners = new Set<() => void>();
export const loading = {
  get: () => pending,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};
function track(change: number) {
  pending += change;
  listeners.forEach((listener) => listener());
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  track(1);
  try {
    return await send<T>(path, init);
  } finally {
    track(-1);
  }
}

async function send<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url(path), {
      ...init,
      headers: {
        // FormData sets its own (multipart, with the boundary).
        ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError("לא הצלחתי להגיע למילו.");
  }

  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    // 401 is the session ending, not this particular call failing. Expected on
    // first load too, before anyone has signed in.
    if (response.status === 401) onUnauthorized();
    throw new ApiError(
      // A refused request (422) explains itself as a list, in English: a plain line instead.
      typeof detail?.detail === "string" ? detail.detail : response.status === 422 ? "הבקשה לא התקבלה." : `מילו החזיר ${response.status}.`,
      response.status,
    );
  }

  return (await response.json()) as T;
}

export async function sendTurn(body: TurnRequest): Promise<TurnResponse> {
  return request<TurnResponse>("/agent/turn", { method: "POST", body: JSON.stringify(body) });
}

/* --- "שאל את מילו" history (30 days) ------------------------------------- */

const CONVERSATIONS = "/agent/conversations";

export async function listConversations(): Promise<Conversation[]> {
  return request<Conversation[]>(CONVERSATIONS);
}

export async function getConversation(id: string): Promise<ConversationDetail> {
  return request<ConversationDetail>(`${CONVERSATIONS}/${encodeURIComponent(id)}`);
}

export async function deleteConversation(id: string): Promise<void> {
  await request(`${CONVERSATIONS}/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function health(): Promise<Health> {
  const response = await fetch(url("/health")).catch(() => null);
  if (!response?.ok) throw new ApiError("בדיקת הבריאות נכשלה.");
  return (await response.json()) as Health;
}

/* --- Signing in ----------------------------------------------------------- */

export async function authConfig(): Promise<AuthConfig> {
  return request<AuthConfig>("/auth/config");
}

/** Hand Google's ID token to Milo, who verifies it and sets the session cookie. */
export async function loginWithGoogle(credential: string): Promise<Identity> {
  return request<Identity>("/auth/google", {
    method: "POST",
    body: JSON.stringify({ credential }),
  });
}

/** Email a 6-digit code for choosing a password (first sign-in, or forgotten).
 *  Refused (403) for an address that is not on the list — no email is sent. */
export async function requestPasswordCode(email: string): Promise<void> {
  await request("/auth/password/code", { method: "POST", body: JSON.stringify({ email }) });
}

/** Check the emailed code, save the new password, and sign in. */
export async function setPassword(email: string, code: string, password: string): Promise<Identity> {
  return request<Identity>("/auth/password/set", {
    method: "POST",
    body: JSON.stringify({ email, code, password }),
  });
}

export async function loginWithPassword(email: string, password: string): Promise<Identity> {
  return request<Identity>("/auth/password/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function me(): Promise<Identity> {
  return request<Identity>("/auth/me");
}

export async function logout(): Promise<void> {
  await request("/auth/logout", { method: "POST" });
}

/* --- ניהול משתמשים -------------------------------------------------------- */

export async function listUsers(): Promise<AllowedUser[]> {
  return request<AllowedUser[]>("/auth/users");
}

export async function addUser(email: string, isAdmin: boolean, displayName: string): Promise<AllowedUser> {
  return request<AllowedUser>("/auth/users", {
    method: "POST",
    body: JSON.stringify({ email, is_admin: isAdmin, display_name: displayName || null }),
  });
}

export async function renameUser(email: string, displayName: string, isAdmin?: boolean): Promise<AllowedUser> {
  return request<AllowedUser>(`/auth/users/${encodeURIComponent(email)}`, {
    method: "PATCH",
    body: JSON.stringify({ display_name: displayName || null, is_admin: isAdmin }),
  });
}

export async function removeUser(email: string): Promise<void> {
  await request(`/auth/users/${encodeURIComponent(email)}`, { method: "DELETE" });
}

/* --- חיבורים של הסוכנות -------------------------------------------------- */

/** A code for `email`'s phone (that user's tasks and rights on WhatsApp); none: the admin's own. */
export async function whatsappCode(email?: string): Promise<WhatsAppCode> {
  return request<WhatsAppCode>("/auth/users/whatsapp-code", {
    method: "POST",
    ...(email ? { body: JSON.stringify({ email }) } : {}),
  });
}

/* --- חיבורים: the agency's systems and Google -------------------------------- */

export async function getSystems(): Promise<SystemsState> {
  return request<SystemsState>("/agent/systems");
}

export async function chooseSystems(systems: string[]): Promise<void> {
  await request("/agent/systems", { method: "PUT", body: JSON.stringify({ systems }) });
}

/** The server tries the keys first and saves them only if they work. */
export async function connectSystem(
  system: string,
  values: Record<string, string>,
  createdOn?: string,
): Promise<{ connected: boolean; expires_at: string | null }> {
  return request(`/agent/systems/${encodeURIComponent(system)}`, {
    method: "PUT",
    body: JSON.stringify({ values, created_on: createdOn || null }),
  });
}

/** The signing secret of the agency's Surense webhook endpoint. */
export async function saveSurenseWebhookSecret(secret: string): Promise<void> {
  await request("/agent/systems/surense/webhook", { method: "PUT", body: JSON.stringify({ secret }) });
}

/** Google's consent page (Drive, Calendar, Gmail send); Google sends the browser back to /systems. */
export async function googleConnectUrl(): Promise<string> {
  return (await request<{ url: string }>("/agent/google/connect")).url;
}

export async function googleMailConnectUrl(): Promise<string> {
  return (await request<{ url: string }>("/agent/google/mail/connect")).url;
}

export async function googleTest(): Promise<{
  calendar: boolean;
  gmail: boolean;
  busy_today?: number;
  sent_to?: string;
}> {
  return request("/agent/google/test", { method: "POST" });
}

/* --- עלויות ומפתחות (בעלים בלבד) ------------------------------------------- */

export async function ownerUsage(month: string): Promise<UsageMonth> {
  return request<UsageMonth>(`/agent/owner/usage?month=${encodeURIComponent(month)}`);
}

/** The day the connected key was made (Surense), without typing the keys again. */
export async function setKeyCreatedOn(system: string, createdOn: string): Promise<{ expires_at: string }> {
  return request<{ expires_at: string }>(`/agent/systems/${encodeURIComponent(system)}/created-on`, {
    method: "PUT",
    body: JSON.stringify({ created_on: createdOn }),
  });
}

export async function ownerKeys(): Promise<ApiKeyExpiry[]> {
  return request<ApiKeyExpiry[]>("/agent/owner/keys");
}

export async function setKeyExpiry(agencyId: number, keyName: string, expiresAt: string): Promise<void> {
  await request("/agent/owner/keys", {
    method: "PUT",
    body: JSON.stringify({ agency_id: agencyId, key_name: keyName, expires_at: expiresAt }),
  });
}

/* --- משימות פתוחות -------------------------------------------------------- */

export async function listTasks(): Promise<Task[]> {
  return request<Task[]>("/agent/tasks");
}

/** Every done task, not only the board's recent ones. */
export async function listDoneTasks(): Promise<Task[]> {
  return request<Task[]>("/agent/tasks/done");
}

export async function createTask(task: {
  title: string;
  description?: string;
  name?: string;
  phone?: string;
  assignee?: string;
  team?: "claims";
  /** A follow-up Milo suggested from a call, approved by the user: Milo opened it. */
  by_milo?: boolean;
  /** "YYYY-MM-DD". A later day than today: a future task, emailed to its assignee that morning. */
  due_date?: string;
  priority?: TaskPriority;
}): Promise<Task> {
  return request<Task>("/agent/tasks", { method: "POST", body: JSON.stringify(task) });
}

/** `assignee: ""` unassigns. */
/** The task, its history and its files — for good. An admin's, or whoever opened it. */
export async function deleteTask(id: string): Promise<void> {
  await request(`/agent/tasks/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function updateTask(
  id: string,
  changes: Partial<Pick<Task, "title" | "description" | "status">> & {
    assignee?: string;
    /** "" clears the date. */
    due_date?: string;
    priority?: TaskPriority;
  },
): Promise<Task> {
  return request<Task>(`/agent/tasks/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(changes),
  });
}

export async function uploadTaskFile(id: string, file: File): Promise<Task> {
  const form = new FormData();
  form.append("file", file);
  return request<Task>(`/agent/tasks/${encodeURIComponent(id)}/files`, { method: "POST", body: form });
}

/** A file's name on the task: `key` is the attached file's key, or the WhatsApp file's media_url. */
export async function renameTaskFile(id: string, key: string, name: string): Promise<Task> {
  return request<Task>(`/agent/tasks/${encodeURIComponent(id)}/files`, {
    method: "PATCH",
    body: JSON.stringify({ key, name }),
  });
}

/** A file a user attached, removed from the task. */
export async function deleteTaskFile(id: string, key: string): Promise<Task> {
  return request<Task>(`/agent/tasks/${encodeURIComponent(id)}/files?${new URLSearchParams({ key })}`, {
    method: "DELETE",
  });
}

/** Note in the task's history a mail or a meeting opened in the user's Gmail / Google Calendar. */
export async function addTaskEvent(id: string, type: "email" | "meeting", text: string): Promise<Task> {
  return request<Task>(`/agent/tasks/${encodeURIComponent(id)}/events`, {
    method: "POST",
    body: JSON.stringify({ type, text }),
  });
}

/** Email the task's assignee what changed ("לשלוח ל… לעדכון?"); the task comes back with it noted. */
export async function notifyAssignee(id: string, changes: string[]): Promise<Task> {
  return request<Task>(`/agent/tasks/${encodeURIComponent(id)}/notify`, {
    method: "POST",
    body: JSON.stringify({ changes }),
  });
}

/** "טיוטות": the signed-in user's own drafts. */
export async function listDrafts(): Promise<Task[]> {
  return request<Task[]>("/agent/tasks/drafts");
}

/** A new-task form saved as a draft: a new one, or `id`'s replaced. */
export async function saveDraft(draft: TaskDraft, id?: string): Promise<Task> {
  return request<Task>(id ? `/agent/tasks/drafts/${encodeURIComponent(id)}` : "/agent/tasks/drafts", {
    method: id ? "PUT" : "POST",
    body: JSON.stringify(draft),
  });
}

/** A draft deleted — or created as a task. */
export async function deleteDraft(id: string): Promise<void> {
  await request(`/agent/tasks/drafts/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** What "עדכן בשורנס" would change in the client's Surense file (a client-details task). */
export async function surenseUpdatePreview(id: string): Promise<{ changes: { label: string; surense: string; client: string }[] }> {
  return request(`/agent/tasks/${encodeURIComponent(id)}/surense-update`);
}

/** Writes the client's answers into their Surense file; the task comes back with it noted. */
export async function surenseUpdate(id: string): Promise<Task> {
  return request<Task>(`/agent/tasks/${encodeURIComponent(id)}/surense-update`, { method: "POST" });
}

export async function listPeople(): Promise<Person[]> {
  return request<Person[]>("/agent/tasks/people");
}

export async function taskConversation(id: string): Promise<TaskChatMessage[]> {
  return request<TaskChatMessage[]>(`/agent/tasks/${encodeURIComponent(id)}/conversation`);
}

/** A file sent with a task, or attached to it. Same-origin, so the session cookie goes with it. */
export function taskMediaUrl(mediaUrl: string): string {
  return url(`/agent/tasks/media?url=${encodeURIComponent(mediaUrl)}`);
}

/* --- תמלול שיחות -------------------------------------------------------- */

const CALLS = "/agent/calls";

export async function listCalls(): Promise<CallTranscription[]> {
  return request<CallTranscription[]>(CALLS);
}

export async function getCall(id: string): Promise<CallTranscription> {
  return request<CallTranscription>(`${CALLS}/${encodeURIComponent(id)}`);
}

/** The recording, and who the call was with. The server keeps the recording in a folder per client,
    then transcribes and summarises it in the background. */
export async function uploadCall(
  audio: Blob,
  filename: string,
  client: { client_name: string; phone?: string; id_number?: string },
  keepAudio = true,
): Promise<CallTranscription> {
  const form = new FormData();
  form.append("audio", audio, filename);
  for (const [key, value] of Object.entries(client)) if (value) form.append(key, value);
  // Without it, the server transcribes from memory and keeps only the text.
  form.append("keep_audio", String(keepAudio));
  return request<CallTranscription>(CALLS, { method: "POST", body: form });
}

/** Start a failed call over, from its saved recording. */
/** Who the call was with — the name, phone and ID, fixed after it was sent. */
export async function editCall(
  id: string,
  details: { client_name: string; phone: string; id_number: string },
): Promise<CallTranscription> {
  return request<CallTranscription>(`${CALLS}/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(details),
  });
}

export async function retryCall(id: string): Promise<CallTranscription> {
  return request<CallTranscription>(`${CALLS}/${encodeURIComponent(id)}/retry`, { method: "POST" });
}

/** The recording, as a blob — so the player can seek in it. Same-origin, so the cookie goes with it. */
export async function callAudio(id: string): Promise<Blob> {
  const response = await fetch(url(`${CALLS}/${encodeURIComponent(id)}/audio`));
  if (!response.ok) throw new ApiError("ההקלטה לא זמינה.", response.status);
  return response.blob();
}

/** The call and its recording. */
export async function deleteCall(id: string): Promise<void> {
  await request(`${CALLS}/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** The same file as a PDF — a picture becomes a one-page PDF (see the API's files_pdf). */
export function taskMediaPdfUrl(mediaUrl: string): string {
  return url(`/agent/tasks/media/pdf?url=${encodeURIComponent(mediaUrl)}`);
}

/* --- מעקב משתמשים -------------------------------------------------------- */

/** `since` / `until` are ISO timestamps; `action` is comma-separated, any of them. All optional. Admins only. */
export async function listActivity(filter: { email?: string; since?: string; until?: string; action?: string }): Promise<ConsoleActivity[]> {
  const query = new URLSearchParams(
    Object.entries(filter).filter((entry): entry is [string, string] => !!entry[1]),
  );
  return request<ConsoleActivity[]>(`/agent/activity?${query}`);
}

/** "ניהול הסוכנות": the period holding `at` (YYYY-MM-DD; today when omitted), or for
    "custom" the days `range` spans, and the period before. */
export async function agencySummary(period: AgencyPeriod, at?: string, range?: { start: string; end: string }): Promise<AgencySummary> {
  const query = new URLSearchParams({ period, ...(at && { at }), ...(period === "custom" && range) });
  return request<AgencySummary>(`/agent/agency/summary?${query}`);
}

/* --- מכירות (admins only) -------------------------------------------------- */

/** The status column's choices, in order. Adding or removing one returns the new list. */
export async function listSaleStatuses(): Promise<string[]> {
  return request<string[]>("/agent/sales/statuses");
}

export async function addSaleStatus(name: string): Promise<string[]> {
  return request<string[]>("/agent/sales/statuses", { method: "POST", body: JSON.stringify({ name }) });
}

export async function removeSaleStatus(name: string): Promise<string[]> {
  return request<string[]>(`/agent/sales/statuses/${encodeURIComponent(name)}`, { method: "DELETE" });
}

const SALES = "/agent/sales";
const id = encodeURIComponent;

export async function listSalesSheets(): Promise<SalesSheet[]> {
  return request<SalesSheet[]>(`${SALES}/sheets`);
}

export async function getSalesSheet(sheetId: string): Promise<SalesSheetRows> {
  return request<SalesSheetRows>(`${SALES}/sheets/${id(sheetId)}`);
}

/** `month` is "YYYY-MM-DD" (any day of it), or omitted for a tab that is not a month. */
export async function createSalesSheet(title: string, month?: string): Promise<SalesSheet> {
  return request<SalesSheet>(`${SALES}/sheets`, {
    method: "POST",
    body: JSON.stringify({ title, month: month || null }),
  });
}

export async function renameSalesSheet(sheetId: string, title: string): Promise<SalesSheet> {
  return request<SalesSheet>(`${SALES}/sheets/${id(sheetId)}`, { method: "PATCH", body: JSON.stringify({ title }) });
}

/** A tab's columns or summary — each replaces the tab's whole list. */
export async function updateSalesSheet(
  sheetId: string,
  changes: { columns?: SheetColumn[]; summary?: SheetStat[] },
): Promise<SalesSheet> {
  return request<SalesSheet>(`${SALES}/sheets/${id(sheetId)}`, { method: "PATCH", body: JSON.stringify(changes) });
}

export async function deleteSalesSheet(sheetId: string): Promise<void> {
  await request(`${SALES}/sheets/${id(sheetId)}`, { method: "DELETE" });
}

/** Amount fields (`premium`, `pension`, `gemel`, `salary`) are sent as typed — "177K ₪" is fine. */
export type SaleFields = Partial<Record<string, string | null | Record<string, string>>>;

export async function addSale(sheetId: string, fields: SaleFields = {}): Promise<SaleRow> {
  return request<SaleRow>(`${SALES}/sheets/${id(sheetId)}/rows`, { method: "POST", body: JSON.stringify(fields) });
}

export async function updateSale(rowId: string, fields: SaleFields): Promise<SaleRow> {
  return request<SaleRow>(`${SALES}/rows/${id(rowId)}`, { method: "PATCH", body: JSON.stringify(fields) });
}

export async function deleteSale(rowId: string): Promise<void> {
  await request(`${SALES}/rows/${id(rowId)}`, { method: "DELETE" });
}

export async function addService(sheetId: string, fields: SaleFields = {}): Promise<ServiceRow> {
  return request<ServiceRow>(`${SALES}/sheets/${id(sheetId)}/service`, { method: "POST", body: JSON.stringify(fields) });
}

export async function updateService(rowId: string, fields: SaleFields): Promise<ServiceRow> {
  return request<ServiceRow>(`${SALES}/service/${id(rowId)}`, { method: "PATCH", body: JSON.stringify(fields) });
}

export async function deleteService(rowId: string): Promise<void> {
  await request(`${SALES}/service/${id(rowId)}`, { method: "DELETE" });
}

export async function listCampaigns(): Promise<Campaign[]> {
  return request<Campaign[]>(`${SALES}/campaigns`);
}

export async function createCampaign(body: CampaignInput): Promise<Campaign> {
  return request<Campaign>(`${SALES}/campaigns`, { method: "POST", body: JSON.stringify(body) });
}

/** An edit of the campaign, or `archived: true` — "הושלם", off the console. */
export async function updateCampaign(
  campaignId: string,
  changes: Partial<Omit<CampaignInput, "title">> & { title?: string | null; archived?: boolean },
): Promise<Campaign> {
  return request<Campaign>(`${SALES}/campaigns/${id(campaignId)}`, { method: "PATCH", body: JSON.stringify(changes) });
}

export async function listNotifications(): Promise<MiloNotification[]> {
  return request<MiloNotification[]>(`${SALES}/notifications`);
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  await request(`${SALES}/notifications/${id(notificationId)}/read`, { method: "POST" });
}

export async function markAllNotificationsRead(): Promise<void> {
  await request(`${SALES}/notifications/read`, { method: "POST" });
}
