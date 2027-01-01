import { CLASS_OPTIONS, RELIGION_OPTIONS, SEX_OPTIONS } from "@/lib/supabase-helpers";
import type { DateParts } from "@/lib/date-entry";

/** Typed fields kept in the draft. Files, session and the locked applicant name are deliberately absent. */
const DRAFT_FIELDS: ReadonlySet<string> = new Set([
  "full_name", "father_name", "mother_name",
  "present_vill", "present_po", "present_ps", "present_dist", "present_pin", "present_state",
  "permanent_vill", "permanent_po", "permanent_ps", "permanent_dist", "permanent_pin", "permanent_state",
  "mobile_no", "whatsapp_no", "landmark",
  "aadhar_no", "health_issue", "name_bengali",
  "mother_occupation", "mother_qualification", "father_occupation", "father_qualification",
  "guardian_name", "guardian_relation", "last_attended_class", "last_institution",
  "monthly_fees", "admission_fee",
]);

const MAX_TEXT_LENGTH = 500;

export type AdmissionDraft = {
  fields: Record<string, string>;
  dob: DateParts;
  desiredClass: string;
  sex: string;
  religion: string;
  sameAddress: boolean;
};

export const admissionDraftKey = (userId: string) => `admission_form_draft:${userId}`;

export const isDraftField = (name: string) => DRAFT_FIELDS.has(name);

export const emptyAdmissionDraft = (): AdmissionDraft => ({
  fields: {},
  dob: { day: "", month: "", year: "" },
  desiredClass: "",
  sex: "",
  religion: "",
  sameAddress: false,
});

const isEmptyDraft = (draft: AdmissionDraft) =>
  !Object.values(draft.fields).some(Boolean) &&
  !Object.values(draft.dob).some(Boolean) &&
  !draft.desiredClass && !draft.sex && !draft.religion && !draft.sameAddress;

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const asText = (value: unknown, maxLength = MAX_TEXT_LENGTH) =>
  typeof value === "string" ? value.slice(0, maxLength) : "";

const asOption = (value: unknown, options: string[]) =>
  typeof value === "string" && options.includes(value) ? value : "";

/** Returns this account's saved draft, or null when there is none or it is unreadable. */
export function loadAdmissionDraft(userId: string): AdmissionDraft | null {
  try {
    const raw = window.localStorage.getItem(admissionDraftKey(userId));
    if (!raw) return null;
    const stored = asRecord(JSON.parse(raw));
    const dob = asRecord(stored.dob);
    const draft: AdmissionDraft = {
      fields: Object.fromEntries(
        Object.entries(asRecord(stored.fields))
          .filter(([name]) => isDraftField(name))
          .map(([name, value]) => [name, asText(value)]),
      ),
      dob: { day: asText(dob.day, 2), month: asText(dob.month, 2), year: asText(dob.year, 4) },
      desiredClass: asOption(stored.desiredClass, CLASS_OPTIONS),
      sex: asOption(stored.sex, SEX_OPTIONS),
      religion: asOption(stored.religion, RELIGION_OPTIONS),
      sameAddress: stored.sameAddress === true,
    };
    return isEmptyDraft(draft) ? null : draft;
  } catch {
    return null; // blocked storage or damaged data: start with an empty form
  }
}

export function clearAdmissionDraft(userId: string) {
  try { window.localStorage.removeItem(admissionDraftKey(userId)); } catch { /* storage blocked: nothing was saved */ }
}

export function saveAdmissionDraft(userId: string, draft: AdmissionDraft) {
  if (isEmptyDraft(draft)) { clearAdmissionDraft(userId); return; }
  try {
    window.localStorage.setItem(admissionDraftKey(userId), JSON.stringify(draft));
  } catch { /* storage full or blocked: the form still works without a draft */ }
}
