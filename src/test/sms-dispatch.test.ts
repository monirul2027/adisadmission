import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SMS_DELAY_MS,
  cleanPhoneNumber,
  dispatchBulkSms,
  filterBulkSmsCandidates,
  isValidWebhookUrlInput,
  renderTemplate,
  toggleMultiClassFilter,
  type BulkSmsCandidate,
} from "@/lib/sms-dispatch";
import { supabase } from "@/integrations/supabase/client";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: {
      invoke: vi.fn(),
    },
  },
}));

describe("SMS dispatch helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses a mandatory 6-second bulk dispatch interval", () => {
    expect(SMS_DELAY_MS).toBe(6000);
  });

  it("sanitizes Indian mobile numbers to 10 digits", () => {
    expect(cleanPhoneNumber("9876543210")).toBe("9876543210");
    expect(cleanPhoneNumber("+91 98765-43210")).toBe("9876543210");
    expect(cleanPhoneNumber("919876543210")).toBe("9876543210");
    expect(cleanPhoneNumber("09876543210")).toBe("9876543210");
    expect(cleanPhoneNumber("98765 43210")).toBe("9876543210");
    expect(cleanPhoneNumber("12345")).toBe("");
    expect(cleanPhoneNumber("9112345")).toBe("");
    expect(cleanPhoneNumber("999876543210")).toBe("");
    expect(cleanPhoneNumber(null)).toBe("");
    expect(cleanPhoneNumber("")).toBe("");
  });

  it("renders all dynamic SMS tags verbatim including special characters", () => {
    const rendered = renderTemplate(
      "Dear [student_name], Class [class_name] ([session]) ID [application_id] Code [student_code] / [student_name]",
      {
        student_name: "Ayan $& Khan",
        class_name: "V",
        session: "2027",
        application_id: "ADIS-2027-001",
        student_code: "AD-2027-010",
      },
    );
    expect(rendered).toBe(
      "Dear Ayan $& Khan, Class V (2027) ID ADIS-2027-001 Code AD-2027-010 / Ayan $& Khan",
    );
    expect(
      renderTemplate("Code: [student_code]", { student_code: null }),
    ).toBe("Code: ");
  });

  it("validates MacroDroid webhook URLs strictly", () => {
    expect(isValidWebhookUrlInput("")).toBe(true);
    expect(isValidWebhookUrlInput("https://trigger.macrodroid.com/abc/sms")).toBe(true);
    expect(isValidWebhookUrlInput("http://trigger.macrodroid.com/abc/sms")).toBe(false);
    expect(isValidWebhookUrlInput("https://user:pass@trigger.macrodroid.com/abc")).toBe(false);
    expect(isValidWebhookUrlInput("not-a-url")).toBe(false);
  });

  it("continues sequentially and enforces the interval when one SMS fails", async () => {
    vi.useFakeTimers();
    const invokeMock = vi.mocked(supabase.functions.invoke);
    invokeMock
      .mockResolvedValueOnce({ data: { ok: true, status: 200 }, error: null } as never)
      .mockResolvedValueOnce({ data: { ok: false, fallback: true, error: "Phone offline" }, error: null } as never)
      .mockResolvedValueOnce({ data: { ok: true, status: 200 }, error: null } as never);

    const progressStates: string[] = [];
    const promise = dispatchBulkSms(
      [
        { phone: "9876543210", message: "Msg 1", label: "Student 1" },
        { phone: "+91 9876543211", message: "Msg 2", label: "Student 2" },
        { phone: "09876543212", message: "Msg 3", label: "Student 3" },
      ],
      {
        showToasts: false,
        onProgress: (p) => progressStates.push(`${p.phase}:${p.current}:${p.sent}:${p.failed}`),
      },
    );

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toEqual({ sent: 2, failed: 1, cancelled: 0, total: 3 });
    expect(invokeMock).toHaveBeenCalledTimes(3);
    expect(invokeMock.mock.calls[0][0]).toBe("send-macrodroid-sms");
    expect(progressStates.some((s) => s.startsWith("waiting:"))).toBe(true);
    expect(progressStates[progressStates.length - 1]).toBe("done:3:2:1");
  });

  it("cancels remaining messages cleanly during the wait interval", async () => {
    vi.useFakeTimers();
    const invokeMock = vi.mocked(supabase.functions.invoke);
    invokeMock.mockResolvedValue({ data: { ok: true, status: 200 }, error: null } as never);

    const controller = new AbortController();
    const promise = dispatchBulkSms(
      [
        { phone: "9876543210", message: "Msg 1", label: "Student 1" },
        { phone: "9876543211", message: "Msg 2", label: "Student 2" },
        { phone: "9876543212", message: "Msg 3", label: "Student 3" },
      ],
      {
        showToasts: false,
        signal: controller.signal,
        onProgress: (p) => {
          if (p.phase === "waiting" && p.current === 1) {
            controller.abort();
          }
        },
      },
    );

    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toEqual({ sent: 1, failed: 0, cancelled: 2, total: 3 });
    expect(invokeMock).toHaveBeenCalledTimes(1);
  });
});

describe("Bulk SMS multi-class filtering", () => {
  const sampleCandidates: BulkSmsCandidate[] = [
    { id: "1", application_id: "AD-1", full_name: "Ayan", desired_class: "Class I", session: "2027", status: "Pending", mobile_no: "9876543210", student_code: null },
    { id: "2", application_id: "AD-2", full_name: "Bina", desired_class: "II", session: "2027", status: "Pending", mobile_no: "9876543211", student_code: null },
    { id: "3", application_id: "AD-3", full_name: "Kabir", desired_class: "III", session: "2026", status: "Approved", mobile_no: "9876543212", student_code: "SC-1" },
    { id: "4", application_id: "AD-4", full_name: "Rina", desired_class: "LKG", session: "2027", status: "Rejected", mobile_no: "9876543213", student_code: null },
  ];

  it("toggles between All Classes, single class, multiple classes, and fallback to All", () => {
    expect(toggleMultiClassFilter(["All"], "I")).toEqual(["I"]);
    expect(toggleMultiClassFilter(["I"], "II")).toEqual(["I", "II"]);
    expect(toggleMultiClassFilter(["I", "II"], "I")).toEqual(["II"]);
    expect(toggleMultiClassFilter(["II"], "II")).toEqual(["All"]);
    expect(toggleMultiClassFilter(["I", "II"], "All")).toEqual(["All"]);
  });

  it("filters candidates by session, status, and single or multiple normalized classes", () => {
    expect(filterBulkSmsCandidates(sampleCandidates, "All", "All", ["All"]).map((c) => c.id)).toEqual(["1", "2", "3", "4"]);
    expect(filterBulkSmsCandidates(sampleCandidates, "2027", "Pending", ["I"]).map((c) => c.id)).toEqual(["1"]);
    expect(filterBulkSmsCandidates(sampleCandidates, "2027", "Pending", ["I", "II"]).map((c) => c.id)).toEqual(["1", "2"]);
    expect(filterBulkSmsCandidates(sampleCandidates, "All", "All", ["I", "III"]).map((c) => c.id)).toEqual(["1", "3"]);
    expect(filterBulkSmsCandidates(sampleCandidates, "2026", "Approved", ["LKG"])).toEqual([]);
  });
});
