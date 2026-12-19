import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SMS_DELAY_MS,
  cleanPhoneNumber,
  dispatchBulkSms,
  isValidWebhookUrlInput,
  renderTemplate,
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
