import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { normalizeClass } from "@/lib/supabase-helpers";

export type SmsSlot = "reminder" | "approval";

export interface BulkSmsCandidate {
  id: string;
  application_id: string;
  full_name: string;
  desired_class: string;
  session: string | null;
  status: string;
  mobile_no: string;
  student_code: string | null;
}

export function toggleMultiClassFilter(current: string[], target: string): string[] {
  if (target === "All") return ["All"];
  if (current.includes("All")) return [target];
  if (current.includes(target)) {
    const next = current.filter((cls) => cls !== target);
    return next.length === 0 ? ["All"] : next;
  }
  return [...current, target];
}

export function filterBulkSmsCandidates<T extends BulkSmsCandidate>(
  candidates: T[],
  filterSession: string,
  filterStatus: string,
  selectedClasses: string[],
): T[] {
  return candidates.filter((app) => {
    const classMatch =
      selectedClasses.includes("All") ||
      selectedClasses.includes(normalizeClass(app.desired_class));
    const sessionMatch = filterSession === "All" || app.session === filterSession;
    const statusMatch = filterStatus === "All" || app.status === filterStatus;
    return classMatch && sessionMatch && statusMatch;
  });
}

export interface SmsSettings {
  id: number;
  webhook_url: string;
  reminder_template: string;
  approval_template: string;
  enable_approval_sms: boolean;
  enable_reminder_sms: boolean;
  updated_at?: string;
}

export interface SmsItem {
  id?: string;
  phone: string;
  message: string;
  label: string;
}

export interface BulkSmsProgress {
  phase: "sending" | "waiting" | "done" | "cancelled";
  current: number;
  total: number;
  sent: number;
  failed: number;
  currentLabel: string;
  currentPhone: string;
  countdownSeconds: number;
  lastError?: string | null;
}

export interface BulkSmsResult {
  sent: number;
  failed: number;
  cancelled: number;
  total: number;
}

export const SMS_DELAY_MS = 6000;

export const REMINDER_SMS_TAGS = [
  "[student_name]",
  "[class_name]",
  "[session]",
  "[application_id]",
] as const;

export const APPROVAL_SMS_TAGS = [
  "[student_name]",
  "[class_name]",
  "[session]",
  "[student_code]",
  "[application_id]",
] as const;

export const DEFAULT_REMINDER_TEMPLATE =
  "Dear Parent, the admission application [application_id] for [student_name] (Class [class_name], Session [session]) at Alor Disha Islamic School is currently pending review. Please complete the required formalities at the earliest.";

export const DEFAULT_APPROVAL_TEMPLATE =
  "Congratulations! The admission application [application_id] for [student_name] (Class [class_name], Session [session]) at Alor Disha Islamic School has been approved. Student Code: [student_code].";

export const DEFAULT_SMS_SETTINGS: SmsSettings = {
  id: 1,
  webhook_url: "",
  reminder_template: DEFAULT_REMINDER_TEMPLATE,
  approval_template: DEFAULT_APPROVAL_TEMPLATE,
  enable_approval_sms: false,
  enable_reminder_sms: false,
};

/**
 * Normalizes Indian mobile numbers to a strict 10-digit string.
 * Strips spaces, hyphens, "+91" / leading "91" (12 digits), or leading "0" (11 digits).
 * Returns an empty string when the number cannot be sanitized to 10 digits.
 */
export function cleanPhoneNumber(phone: string | null | undefined): string {
  if (!phone) return "";
  const digits = String(phone).replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  return digits.length === 10 ? digits : "";
}

export function isValidPhoneNumber(phone: string | null | undefined): boolean {
  return cleanPhoneNumber(phone).length === 10;
}

/**
 * Renders supported dynamic tags inside an SMS template.
 * Uses callback replacement so special "$" characters inside names are preserved verbatim.
 */
export function renderTemplate(
  tpl: string,
  vars: Record<string, string | null | undefined>,
): string {
  const supported = [
    "student_name",
    "class_name",
    "session",
    "application_id",
    "student_code",
  ];
  let result = tpl;
  for (const key of supported) {
    const token = `[${key}]`;
    const value = vars[key] ?? "";
    result = result.split(token).join(value);
  }
  return result;
}

/**
 * Validates that a MacroDroid webhook URL is either blank or a safe public HTTPS URL.
 */
export function isValidWebhookUrlInput(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

/**
 * Reads singleton SMS settings (id = 1). Narrowly cast because generated Supabase
 * types have not yet been refreshed with public.sms_settings.
 */
export async function fetchSmsSettings(): Promise<{
  data: SmsSettings | null;
  error: Error | null;
}> {
  const { data, error } = await (supabase as unknown as {
    from: (table: string) => {
      select: (columns: string) => {
        eq: (column: string, value: number) => {
          maybeSingle: () => Promise<{ data: Partial<SmsSettings> | null; error: { message: string } | null }>;
        };
      };
    };
  })
    .from("sms_settings")
    .select("id, webhook_url, reminder_template, approval_template, enable_approval_sms, enable_reminder_sms, updated_at")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    return { data: null, error: new Error(error.message) };
  }
  if (!data) {
    return { data: null, error: null };
  }
  return {
    data: {
      id: 1,
      webhook_url: data.webhook_url ?? "",
      reminder_template: data.reminder_template ?? DEFAULT_REMINDER_TEMPLATE,
      approval_template: data.approval_template ?? DEFAULT_APPROVAL_TEMPLATE,
      enable_approval_sms: Boolean(data.enable_approval_sms),
      enable_reminder_sms: Boolean(data.enable_reminder_sms),
      updated_at: data.updated_at,
    },
    error: null,
  };
}

export async function saveSmsSettings(payload: Omit<SmsSettings, "id" | "updated_at">): Promise<{
  error: Error | null;
}> {
  const { error } = await (supabase as unknown as {
    from: (table: string) => {
      upsert: (
        values: Record<string, unknown>,
        options: { onConflict: string },
      ) => Promise<{ error: { message: string } | null }>;
    };
  })
    .from("sms_settings")
    .upsert(
      {
        id: 1,
        webhook_url: payload.webhook_url.trim(),
        reminder_template: payload.reminder_template,
        approval_template: payload.approval_template,
        enable_approval_sms: payload.enable_approval_sms,
        enable_reminder_sms: payload.enable_reminder_sms,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );

  return { error: error ? new Error(error.message) : null };
}

export async function dispatchSingleSms(
  phone: string,
  message: string,
  label: string,
): Promise<{ ok: boolean; error?: string }> {
  const cleanPhone = cleanPhoneNumber(phone);
  if (!cleanPhone) {
    return { ok: false, error: `Invalid mobile number for ${label}.` };
  }
  const trimmedMessage = message.trim();
  if (!trimmedMessage) {
    return { ok: false, error: `SMS template is empty for ${label}.` };
  }

  try {
    const { data, error } = await supabase.functions.invoke("send-macrodroid-sms", {
      body: { phone: cleanPhone, message: trimmedMessage },
    });

    if (error) {
      let msg = error.message || "SMS request failed.";
      try {
        const contextBody = await (error as { context?: { json?: () => Promise<{ error?: string }> } }).context?.json?.();
        if (typeof contextBody?.error === "string" && contextBody.error.trim()) {
          msg = contextBody.error;
        }
      } catch {
        // Keep fallback error message
      }
      return { ok: false, error: msg };
    }

    if (data?.ok === true) {
      return { ok: true };
    }

    return {
      ok: false,
      error: typeof data?.error === "string" && data.error.trim()
        ? data.error
        : "MacroDroid did not confirm SMS delivery.",
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error while sending SMS.",
    };
  }
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = globalThis.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      globalThis.clearTimeout(timer);
      resolve(false);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function dispatchBulkSms(
  items: SmsItem[],
  options?: {
    delayMs?: number;
    signal?: AbortSignal;
    onProgress?: (progress: BulkSmsProgress) => void;
    showToasts?: boolean;
  },
): Promise<BulkSmsResult> {
  const delayMs = options?.delayMs ?? SMS_DELAY_MS;
  const signal = options?.signal;
  const onProgress = options?.onProgress;
  const showToasts = options?.showToasts ?? true;

  const total = items.length;
  let sent = 0;
  let failed = 0;
  let lastError: string | null = null;

  for (let index = 0; index < total; index += 1) {
    if (signal?.aborted) {
      const cancelled = total - (sent + failed);
      onProgress?.({
        phase: "cancelled",
        current: sent + failed,
        total,
        sent,
        failed,
        currentLabel: "",
        currentPhone: "",
        countdownSeconds: 0,
        lastError,
      });
      return { sent, failed, cancelled, total };
    }

    const item = items[index];
    const cleanPhone = cleanPhoneNumber(item.phone);

    onProgress?.({
      phase: "sending",
      current: index + 1,
      total,
      sent,
      failed,
      currentLabel: item.label,
      currentPhone: cleanPhone || item.phone,
      countdownSeconds: 0,
      lastError,
    });

    if (showToasts) {
      toast({
        title: `Sending ${index + 1} of ${total}...`,
        description: `${item.label} · ${cleanPhone || "invalid number"}`,
      });
    }

    const result = await dispatchSingleSms(item.phone, item.message, item.label);
    if (result.ok) {
      sent += 1;
      lastError = null;
    } else {
      failed += 1;
      lastError = result.error ?? "Delivery failed";
    }

    const hasMore = index < total - 1;
    if (hasMore && !signal?.aborted) {
      if (delayMs >= 1000) {
        let remainingMs = delayMs;
        while (remainingMs > 0) {
          if (signal?.aborted) break;
          onProgress?.({
            phase: "waiting",
            current: index + 1,
            total,
            sent,
            failed,
            currentLabel: item.label,
            currentPhone: cleanPhone || item.phone,
            countdownSeconds: Math.ceil(remainingMs / 1000),
            lastError,
          });
          const step = Math.min(1000, remainingMs);
          const completed = await abortableSleep(step, signal);
          if (!completed) break;
          remainingMs -= step;
        }
      } else if (delayMs > 0) {
        await abortableSleep(delayMs, signal);
      }
    }
  }

  const cancelled = signal?.aborted ? total - (sent + failed) : 0;
  onProgress?.({
    phase: cancelled > 0 ? "cancelled" : "done",
    current: sent + failed,
    total,
    sent,
    failed,
    currentLabel: "",
    currentPhone: "",
    countdownSeconds: 0,
    lastError,
  });

  return { sent, failed, cancelled, total };
}
