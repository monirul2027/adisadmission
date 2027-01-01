import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import NewAdmissionForm from "@/pages/NewAdmissionForm";
import { Toaster } from "@/components/ui/toaster";
import { admissionDraftKey, emptyAdmissionDraft, loadAdmissionDraft, type AdmissionDraft } from "@/lib/admission-draft";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
URL.createObjectURL = () => "blob:photo";
URL.revokeObjectURL = () => undefined;

const backend = vi.hoisted(() => ({ userId: "parent-a", insert: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: backend.userId, user_metadata: { full_name: "Test Parent" } } } } }) },
    from: () => ({
      select: () => ({ eq: (_col: string, key: string) => ({ maybeSingle: async () => ({ data: { setting_value: key === "active_session" ? { session: "2028" } : {} }, error: null }) }) }),
      insert: (row: unknown) => ({ select: () => ({ single: () => backend.insert(row) }) }),
    }),
  },
}));
vi.mock("@/lib/supabase-helpers", async (original) => ({
  ...await original<typeof import("@/lib/supabase-helpers")>(),
  checkUserRole: async () => "student",
  uploadFile: async () => "photos/test.jpg",
  cleanupUploads: async () => undefined,
}));
vi.mock("@/components/ImageCropDialog", () => ({
  default: ({ file, onSave }: { file: File; onSave: (file: File) => void }) => <button type="button" onClick={() => onSave(file)}>Use image</button>,
}));

const completeDraft = (): AdmissionDraft => ({
  fields: { full_name: "Ayaan Sk", father_name: "Karim Sk", mother_name: "Salma Bibi", mobile_no: "9876543210", landmark: "Near the mosque", present_vill: "Malancha", present_po: "Corrected PO", permanent_vill: "Dhuliyan" },
  dob: { day: "15", month: "08", year: "2018" },
  desiredClass: "LKG",
  sex: "Male",
  religion: "Islam",
  sameAddress: false,
});
const store = (draft: AdmissionDraft, userId = "parent-a") => localStorage.setItem(admissionDraftKey(userId), JSON.stringify(draft));

async function openForm() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<QueryClientProvider client={client}><MemoryRouter><NewAdmissionForm /></MemoryRouter><Toaster /></QueryClientProvider>);
  await screen.findByLabelText("Full Name of the Student", { exact: false });
  return view;
}
const box = (label: string) => screen.getByLabelText(label, { exact: false });

async function addPhotoAndSubmit() {
  fireEvent.change(screen.getAllByLabelText("Select Photo", { selector: "input" })[0], { target: { files: [new File(["x"], "photo.jpg", { type: "image/jpeg" })] } });
  fireEvent.click(await screen.findByRole("button", { name: "Use image" }));
  fireEvent.click(screen.getByRole("button", { name: "Submit Application" }));
}

beforeEach(() => {
  localStorage.clear();
  backend.userId = "parent-a";
  backend.insert.mockReset().mockResolvedValue({ data: { id: "1", application_id: "ADIS-2028-01" }, error: null });
});
afterEach(cleanup);

describe("admission form draft", () => {
  it("restores typed details after the form is closed and reopened", async () => {
    const first = await openForm();
    fireEvent.change(box("Full Name of the Student"), { target: { value: "Ayaan Sk" } });
    fireEvent.change(screen.getByLabelText("Date of Birth Day"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Malancha" }));
    first.unmount();

    await openForm();
    expect(box("Full Name of the Student")).toHaveValue("Ayaan Sk");
    expect(screen.getByLabelText("Date of Birth Day")).toHaveValue("15");
    expect(document.getElementById("present_vill")).toHaveValue("Malancha");
    expect(document.getElementById("present_pin")).toHaveValue("742202");
    expect(screen.getByText(/Your saved details were restored/)).toBeInTheDocument();
  });

  it("does not overwrite a corrected Post Office when restoring the village", async () => {
    store(completeDraft());
    await openForm();
    expect(document.getElementById("present_po")).toHaveValue("Corrected PO");
  });

  it("saves at once when the page is being closed", async () => {
    await openForm();
    fireEvent.change(box("Landmark"), { target: { value: "Near the mosque" } });
    fireEvent(window, new Event("pagehide"));
    expect(loadAdmissionDraft("parent-a")?.fields.landmark).toBe("Near the mosque");
  });

  it("keeps the Permanent Address while 'same as Present' is ticked", async () => {
    store(completeDraft());
    await openForm();
    const same = screen.getByRole("checkbox", { name: /Permanent Address same/ });
    fireEvent.click(same);
    expect(document.getElementById("permanent_vill")).toBeNull();
    fireEvent.click(same);
    expect(document.getElementById("permanent_vill")).toHaveValue("Dhuliyan");
  });

  it("never shows one account's draft to another account", async () => {
    store(completeDraft(), "parent-a");
    backend.userId = "parent-b";
    await openForm();
    expect(box("Full Name of the Student")).toHaveValue("");
    expect(screen.queryByText(/Your saved details were restored/)).toBeNull();
  });

  it("ignores damaged data, unknown fields and options that no longer exist", () => {
    localStorage.setItem(admissionDraftKey("parent-a"), "{broken");
    expect(loadAdmissionDraft("parent-a")).toBeNull();
    localStorage.setItem(admissionDraftKey("parent-a"), JSON.stringify({ fields: { full_name: "A", form_filled_by: "Someone else", landmark: 5 }, desiredClass: "XX" }));
    expect(loadAdmissionDraft("parent-a")).toEqual({ ...emptyAdmissionDraft(), fields: { full_name: "A", landmark: "" } });
  });
});

describe("Clear Form", () => {
  it("changes nothing when cancelled and empties everything when confirmed", async () => {
    store(completeDraft());
    await openForm();
    fireEvent.click(screen.getByRole("button", { name: "Clear Form" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(box("Full Name of the Student")).toHaveValue("Ayaan Sk");
    expect(loadAdmissionDraft("parent-a")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Clear Form" }));
    fireEvent.click(await screen.findByRole("button", { name: "Yes, clear form" }));
    await waitFor(() => expect(box("Full Name of the Student")).toHaveValue(""));
    expect(document.getElementById("present_vill")).toHaveValue("");
    expect(screen.getByLabelText("Date of Birth Year")).toHaveValue("");
    expect(screen.getByText("Select Sex")).toBeInTheDocument();
    expect(document.getElementById("form_filled_by")).toHaveValue("Test Parent");
    fireEvent(window, new Event("pagehide"));
    expect(localStorage.getItem(admissionDraftKey("parent-a"))).toBeNull();
  });
});

describe("submitting", () => {
  it("removes the draft after a successful submission", async () => {
    store(completeDraft());
    const view = await openForm();
    await addPhotoAndSubmit();
    expect(await screen.findByText("ADIS-2028-01")).toBeInTheDocument();
    expect(backend.insert.mock.calls[0][0]).toMatchObject({ full_name: "Ayaan Sk", landmark: "Near the mosque", desired_class: "LKG" });
    view.unmount();
    expect(localStorage.getItem(admissionDraftKey("parent-a"))).toBeNull();
  });

  it("keeps the draft when the submission fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    backend.insert.mockResolvedValue({ data: null, error: { message: "network" } });
    store(completeDraft());
    await openForm();
    await addPhotoAndSubmit();
    expect(await screen.findByText("Submission Failed")).toBeInTheDocument();
    expect(loadAdmissionDraft("parent-a")?.fields.full_name).toBe("Ayaan Sk");
  });

  it.each([
    ["an empty Landmark", (d: AdmissionDraft) => { d.fields.landmark = ""; }, "Landmark is required"],
    ["a spaces-only Landmark", (d: AdmissionDraft) => { d.fields.landmark = "   "; }, "Landmark is required"],
    ["no Class", (d: AdmissionDraft) => { d.desiredClass = ""; }, "Class is required"],
    ["no Sex", (d: AdmissionDraft) => { d.sex = ""; }, "Sex is required"],
    ["no Religion", (d: AdmissionDraft) => { d.religion = ""; }, "Religion is required"],
  ])("blocks a submission with %s", async (_name, change, message) => {
    const draft = completeDraft();
    change(draft);
    store(draft);
    await openForm();
    await addPhotoAndSubmit();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(backend.insert).not.toHaveBeenCalled();
  });
});
