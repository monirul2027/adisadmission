import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { CheckCircle2, Upload, ArrowLeft, FileCheck2, Loader2, ImagePlus, LockKeyhole, Camera, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { uploadFile, cleanupUploads, CLASS_OPTIONS, SEX_OPTIONS, RELIGION_OPTIONS, checkUserRole, normalizeClass } from "@/lib/supabase-helpers";
import { getAccountFullName } from "@/lib/auth-flow";
import ImageCropDialog from "@/components/ImageCropDialog";
import CameraCaptureDialog from "@/components/CameraCaptureDialog";
import { useNavigate } from "react-router-dom";
import { getSafeErrorMessage } from "@/lib/safe-error";
import { admissionFormSchema } from "@/lib/form-validation";
import { useQuery } from "@tanstack/react-query";
import { useActiveSession } from "@/lib/active-session";
import LockedSession from "@/components/LockedSession";
import DateOfBirthInput from "@/components/DateOfBirthInput";
import { datePartsToISO, type DateParts } from "@/lib/date-entry";
import { clearAdmissionDraft, emptyAdmissionDraft, isDraftField, loadAdmissionDraft, saveAdmissionDraft } from "@/lib/admission-draft";
import { isAdmissionFieldVisible, readAdmissionVisibility } from "@/lib/admission-field-visibility";

const NewAdmissionForm = () => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
  const lastSubmitAttemptRef = useRef(0);
  const [submitted, setSubmitted] = useState(false);
  const [appId, setAppId] = useState("");
  const [dob, setDob] = useState<DateParts>({ day: "", month: "", year: "" });
  const [sameAddress, setSameAddress] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [aadharDoc, setAadharDoc] = useState<File | null>(null);
  const [birthCert, setBirthCert] = useState<File | null>(null);
  const [guardianSig, setGuardianSig] = useState<File | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [desiredClass, setDesiredClass] = useState("");
  const [sex, setSex] = useState("");
  const [religion, setReligion] = useState("");
  const [optimizing, setOptimizing] = useState<string | null>(null);
  const [formFilledBy, setFormFilledBy] = useState("");
  const [cropTarget, setCropTarget] = useState<{ file: File; kind: "photo" | "document"; label?: string } | null>(null);
  const [cameraTarget, setCameraTarget] = useState<
    | { kind: "photo" }
    | { kind: "document"; label: "Aadhar Card" | "Birth Certificate" | "Guardian Signature"; mode: "document" | "signature" }
    | null
  >(null);

  // The draft lives in a ref so typing never re-renders the form (keeps the phone keyboard open).
  const draftRef = useRef(emptyAdmissionDraft());
  const draftOwnerRef = useRef<string | null>(null);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearButtonRef = useRef<HTMLButtonElement>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);

  const cancelDraftSave = () => {
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    draftTimerRef.current = null;
  };
  const flushDraft = () => {
    if (!draftTimerRef.current) return; // nothing changed since the last write
    cancelDraftSave();
    if (draftOwnerRef.current) saveAdmissionDraft(draftOwnerRef.current, draftRef.current);
  };
  const scheduleDraftSave = () => {
    if (!draftOwnerRef.current) return;
    cancelDraftSave();
    draftTimerRef.current = setTimeout(flushDraft, 400);
  };
  const recordField = (name: string, value: string) => {
    if (!isDraftField(name)) return;
    draftRef.current.fields[name] = value;
    scheduleDraftSave();
  };
  const savedValue = (name: string) => draftRef.current.fields[name] ?? "";

  useEffect(() => {
    const flushWhenHidden = () => { if (document.visibilityState === "hidden") flushDraft(); };
    window.addEventListener("pagehide", flushDraft);
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      window.removeEventListener("pagehide", flushDraft);
      document.removeEventListener("visibilitychange", flushWhenHidden);
      flushDraft();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const draft = draftRef.current;
    if (draft.dob === dob && draft.desiredClass === desiredClass && draft.sex === sex && draft.religion === religion && draft.sameAddress === sameAddress) return;
    draftRef.current = { ...draft, dob, desiredClass, sex, religion, sameAddress };
    scheduleDraftSave();
  }, [dob, desiredClass, sex, religion, sameAddress]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearForm = () => {
    if (loading) return;
    cancelDraftSave();
    if (userId) clearAdmissionDraft(userId);
    const empty = emptyAdmissionDraft();
    draftRef.current = empty;
    setDob(empty.dob);
    setDesiredClass(empty.desiredClass);
    setSex(empty.sex);
    setReligion(empty.religion);
    setSameAddress(empty.sameAddress);
    setPhoto(null);
    setPhotoPreview((previous) => { if (previous) URL.revokeObjectURL(previous); return ""; });
    setAadharDoc(null);
    setBirthCert(null);
    setGuardianSig(null);
    setDraftRestored(false);
    setFormKey((key) => key + 1); // rebuild the typing boxes empty
    toast({ title: "Form cleared", description: "You can start filling in the form again." });
  };

  useEffect(() => {
    let active = true;
    const checkAuth = async () => {
      const { data: { session: authSession } } = await supabase.auth.getSession();
      if (!active) return;
      if (!authSession) { navigate("/student/login"); return; }
      const draft = loadAdmissionDraft(authSession.user.id);
      draftOwnerRef.current = authSession.user.id;
      if (draft) {
        draftRef.current = draft;
        setDob(draft.dob);
        setDesiredClass(draft.desiredClass);
        setSex(draft.sex);
        setReligion(draft.religion);
        setSameAddress(draft.sameAddress);
        setDraftRestored(true);
      }
      setUserId(authSession.user.id);
      setFormFilledBy(getAccountFullName(authSession.user));
      const role = await checkUserRole(authSession.user.id);
      if (!active) return;
      if (role === "suspended") {
        toast({ title: "Admin account suspended", description: "Contact the Super Admin to restore access.", variant: "destructive" });
        await supabase.auth.signOut(); navigate("/admin/login"); return;
      }
      setIsAdmin(role === "admin");
    };
    void checkAuth();
    return () => { active = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const visibilityQuery = useQuery({
    queryKey: ["admission-form-fields"],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase.from("form_settings")
        .select("setting_value").eq("setting_key", "admission_form_fields").maybeSingle();
      if (error) throw error;
      return readAdmissionVisibility(data?.setting_value);
    },
    retry: 1,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const activeSessionQuery = useActiveSession(Boolean(userId));
  const session = activeSessionQuery.data ?? "";
  const fieldVisible = (key: string) => isAdmissionFieldVisible(visibilityQuery.data ?? {}, key);

  const supportedImage = (file: File) => /image\/(jpeg|png)/i.test(file.type) || /\.(jpe?g|png)$/i.test(file.name);
  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) {
      if (!supportedImage(file)) { toast({ title: "Unsupported image format", description: "Choose a JPG, JPEG, or PNG image.", variant: "destructive" }); return; }
      setCropTarget({ file, kind: "photo" });
    }
  };

  const handleDocChange = (label: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) {
      if ((label === "Aadhar Card" && birthCert) || (label === "Birth Certificate" && aadharDoc)) {
        toast({ title: "Only one document allowed", description: "Please upload either Aadhar Card or Birth Certificate, not both.", variant: "destructive" });
        return;
      }
      if (!supportedImage(file)) { toast({ title: "Unsupported image format", description: "Choose a JPG, JPEG, or PNG image.", variant: "destructive" }); return; }
      setCropTarget({ file, kind: "document", label });
    }
  };

  const openDocCamera = (
    label: "Aadhar Card" | "Birth Certificate" | "Guardian Signature",
    mode: "document" | "signature",
  ) => {
    if ((label === "Aadhar Card" && birthCert) || (label === "Birth Certificate" && aadharDoc)) {
      toast({ title: "Only one document allowed", description: "Please upload either Aadhar Card or Birth Certificate, not both.", variant: "destructive" });
      return;
    }
    setCameraTarget({ kind: "document", label, mode });
  };

  const saveCroppedFile = (file: File) => {
    if (!cropTarget) return;
    if (cropTarget.kind === "photo") {
      setPhoto(file);
      setPhotoPreview((previous) => { if (previous) URL.revokeObjectURL(previous); return URL.createObjectURL(file); });
    } else if (cropTarget.label === "Aadhar Card") {
      setAadharDoc(file);
      setBirthCert(null);
    } else if (cropTarget.label === "Birth Certificate") {
      setBirthCert(file);
      setAadharDoc(null);
    } else setGuardianSig(file);
    setCropTarget(null);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const now = Date.now();
    if (loading || submittingRef.current || now - lastSubmitAttemptRef.current < 800) {
      return;
    }
    if (!visibilityQuery.isSuccess) {
      toast({ title: "Settings unavailable", description: "Please reload the admission settings before submitting.", variant: "destructive" });
      return;
    }
    const dateOfBirth = datePartsToISO(dob);
    if (!dateOfBirth) {
      toast({ title: "Invalid Date of Birth", description: "Enter a valid date in DD/MM/YYYY format, not later than today.", variant: "destructive" });
      return;
    }
    if (!photo) { toast({ title: "Error", description: "Student photograph is mandatory.", variant: "destructive" }); return; }
    if (photo.size > 70 * 1024) { toast({ title: "Error", description: "Student photograph must be 70 KB or smaller.", variant: "destructive" }); return; }
    if (aadharDoc && birthCert) { toast({ title: "Error", description: "Upload either Aadhar Card or Birth Certificate, not both.", variant: "destructive" }); return; }
    if (aadharDoc && aadharDoc.size > 100 * 1024) { toast({ title: "Error", description: "Aadhar Card must be 100 KB or smaller.", variant: "destructive" }); return; }
    if (birthCert && birthCert.size > 100 * 1024) { toast({ title: "Error", description: "Birth Certificate must be 100 KB or smaller.", variant: "destructive" }); return; }
    if (guardianSig && guardianSig.size > 30 * 1024) { toast({ title: "Error", description: "Guardian's Signature must be 30 KB or smaller.", variant: "destructive" }); return; }
    if (!session) { toast({ title: "Error", description: "Session is required.", variant: "destructive" }); return; }
    if (!userId) return;

    submittingRef.current = true;
    lastSubmitAttemptRef.current = now;
    setLoading(true);
    const fd = new FormData(e.currentTarget);
    const get = (name: string) => fieldVisible(name) ? (fd.get(name) as string) || "" : "";
    const uploaded: { bucket: string; path: string | null }[] = [];

    try {
      // Validate form inputs before uploading files or inserting row
      const validationResult = admissionFormSchema.safeParse({
        full_name: get("full_name"),
        father_name: get("father_name"),
        mother_name: get("mother_name"),
        mobile_no: get("mobile_no"),
        whatsapp_no: get("whatsapp_no"),
        present_pin: get("present_pin"),
        permanent_pin: sameAddress ? get("present_pin") : get("permanent_pin"),
        aadhar_no: get("aadhar_no"),
        present_vill: get("present_vill"),
        present_po: get("present_po"),
        present_ps: get("present_ps"),
        present_dist: get("present_dist"),
        present_state: get("present_state"),
        permanent_vill: sameAddress ? get("present_vill") : get("permanent_vill"),
        permanent_po: sameAddress ? get("present_po") : get("permanent_po"),
        permanent_ps: sameAddress ? get("present_ps") : get("permanent_ps"),
        permanent_dist: sameAddress ? get("present_dist") : get("permanent_dist"),
        permanent_state: sameAddress ? get("present_state") : get("permanent_state"),
        health_issue: get("health_issue"),
        name_bengali: get("name_bengali"),
        mother_occupation: get("mother_occupation"),
        mother_qualification: get("mother_qualification"),
        father_occupation: get("father_occupation"),
        father_qualification: get("father_qualification"),
        guardian_name: get("guardian_name"),
        guardian_relation: get("guardian_relation"),
        last_attended_class: get("last_attended_class"),
        last_institution: get("last_institution"),
        form_filled_by: get("form_filled_by"),
        landmark: get("landmark"),
        desired_class: desiredClass,
        sex,
        religion,
      });

      if (!validationResult.success) {
        const firstError = validationResult.error.errors[0];
        toast({ title: "Validation Error", description: firstError.message.endsWith("is required") ? firstError.message : `${firstError.path.join(".")}: ${firstError.message}`, variant: "destructive" });
        await cleanupUploads(uploaded);
        return;
      }

      const photoUrl = await uploadFile("student-photos", photo, "photos");
      uploaded.push({ bucket: "student-photos", path: photoUrl });
      if (!photoUrl) throw new Error("Photo upload failed");

      let aadharUrl = null, birthUrl = null, sigUrl = null;
      if (aadharDoc && !birthCert) aadharUrl = await uploadFile("student-documents", aadharDoc, "aadhar");
      else if (birthCert && !aadharDoc) birthUrl = await uploadFile("student-documents", birthCert, "birth-cert");
      if (guardianSig) sigUrl = await uploadFile("student-documents", guardianSig, "signatures");
      uploaded.push(
        { bucket: "student-documents", path: aadharUrl },
        { bucket: "student-documents", path: birthUrl },
        { bucket: "student-documents", path: sigUrl },
      );

      const cleaned = validationResult.data;

      const insertData: Database["public"]["Tables"]["applications"]["Insert"] = {
        user_id: userId,
        session,
        photo_url: photoUrl,
        full_name: cleaned.full_name,
        father_name: cleaned.father_name,
        desired_class: normalizeClass(desiredClass),
        present_vill: cleaned.present_vill || "",
        present_po: cleaned.present_po || "",
        present_ps: cleaned.present_ps || "",
        present_dist: cleaned.present_dist || "",
        present_pin: cleaned.present_pin || "",
        present_state: cleaned.present_state || "",
        mobile_no: cleaned.mobile_no,
        whatsapp_no: cleaned.whatsapp_no || "",
        permanent_vill: cleaned.permanent_vill || "",
        permanent_po: cleaned.permanent_po || "",
        permanent_ps: cleaned.permanent_ps || "",
        permanent_dist: cleaned.permanent_dist || "",
        permanent_pin: cleaned.permanent_pin || "",
        permanent_state: cleaned.permanent_state || "",
        date_of_birth: dateOfBirth,
        sex,
        religion,
        nationality: "INDIAN",
        aadhar_no: cleaned.aadhar_no || "",
        health_issue: cleaned.health_issue || "",
        name_bengali: cleaned.name_bengali || "",
        mother_name: cleaned.mother_name,
        mother_occupation: cleaned.mother_occupation || "",
        mother_qualification: cleaned.mother_qualification || "",
        father_occupation: cleaned.father_occupation || "",
        father_qualification: cleaned.father_qualification || "",
        guardian_name: cleaned.guardian_name || "",
        guardian_relation: cleaned.guardian_relation || "",
        last_attended_class: cleaned.last_attended_class || "",
        last_institution: cleaned.last_institution || "",
        aadhar_doc_url: aadharUrl,
        birth_cert_url: birthUrl,
        guardian_signature_url: sigUrl,
      };

      // Admin-entered fee details are retained on the application, but every
      // submission remains pending until an admin explicitly approves it.
      if (isAdmin) {
        insertData.monthly_fees = get("monthly_fees").trim();
        insertData.admission_fee = get("admission_fee").trim();
      }

      insertData.status = "Pending";
      insertData.form_filled_by = cleaned.form_filled_by;
      insertData.landmark = cleaned.landmark || "";

      // Re-confirm the session so the row is inserted as the signed-in user (RLS: auth.uid() = user_id)
      const { data: { session: authSession } } = await supabase.auth.getSession();
      if (!authSession) throw new Error("Your session expired. Please sign in again and resubmit.");
      insertData.user_id = authSession.user.id;

      const { data: inserted, error } = await supabase
        .from("applications")
        .insert(insertData)
        .select()
        .single();
      if (error) throw error;
      if (!inserted?.id || !inserted?.application_id) throw new Error("The application could not be saved. Please try again.");
      cancelDraftSave();
      draftOwnerRef.current = null; // submitted: nothing may write this draft again
      clearAdmissionDraft(userId);
      setAppId(inserted.application_id);
      setSubmitted(true);
    } catch (err: unknown) {
      await cleanupUploads(uploaded);
      console.error("Application submission failed:", err);
      toast({ title: "Submission Failed", description: getSafeErrorMessage(err), variant: "destructive" });
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const handleFormChange = (e: React.FormEvent<HTMLFormElement>) => {
    const { name, value } = e.target as HTMLInputElement;
    if (name) recordField(name, value);
  };

  const backPath = isAdmin ? "/admin/dashboard" : "/student/dashboard";

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-secondary p-4">
        <Card className="max-w-md w-full text-center p-8">
          <CardContent className="space-y-4">
            <CheckCircle2 className="mx-auto h-16 w-16 text-success" />
            <h2 className="text-2xl font-bold text-primary">Application Submitted!</h2>
            <p className="text-muted-foreground">Your application has been securely submitted for review.</p>
            <div className="bg-secondary rounded-lg p-4">
              <p className="text-sm text-muted-foreground">Application ID</p>
              <p className="text-2xl font-bold text-primary tracking-wider">{appId}</p>
            </div>
            <div className="rounded-lg border bg-background p-3 text-left text-sm"><p className="flex items-center gap-2 font-medium text-primary"><FileCheck2 className="h-4 w-4" /> What happens next</p><p className="mt-1 text-muted-foreground">The school will review your details. You can check the application timeline and print your form from your dashboard.</p></div>
            <p className="text-sm text-muted-foreground">Please save this ID for future reference.</p>
            <Button className="w-full" onClick={() => navigate(backPath)}>Go to Dashboard</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!userId || visibilityQuery.isPending || activeSessionQuery.isPending) {
    return <div className="flex min-h-screen items-center justify-center bg-secondary text-muted-foreground">Loading admission form...</div>;
  }
  if (visibilityQuery.isError || activeSessionQuery.isError) {
    return <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-secondary p-4"><p className="text-destructive">Unable to load admission form settings.</p><Button onClick={() => { void visibilityQuery.refetch(); void activeSessionQuery.refetch(); }}>Retry</Button></div>;
  }

  return (
    <div className="relative min-h-screen w-full max-w-full overflow-x-hidden overflow-x-clip bg-secondary">
      {/* Header */}
      <div className="relative overflow-hidden bg-primary text-primary-foreground pb-6 pt-14 sm:pt-6">
        <div className="mx-auto w-full max-w-3xl px-4 text-center break-words md:px-6">
          <Button variant="ghost" size="sm" className="absolute left-4 top-4 text-primary-foreground hover:bg-primary-foreground/10" onClick={() => navigate(backPath)}>
            <ArrowLeft className="mr-1 h-4 w-4" /> Back
          </Button>
          <img alt="School Logo" className="mx-auto h-20 w-20 rounded-full bg-primary-foreground p-1 mb-3" src="/lovable-uploads/b3369ca5-553a-4c65-961b-27d4deb3ca86.jpg" />
          <h1 className="text-2xl md:text-3xl font-bold">Alor Disha Islamic School</h1>
          <p className="text-sm opacity-90 mt-1">Dakshin Krishnanagar, Malancha-Antardwipa Road, Dhuliyan, Murshidabad, 742202</p>
          <div className="mt-3 inline-block bg-accent text-accent-foreground px-4 py-1.5 rounded-full text-sm font-semibold">
            Application Form for Admission
          </div>
        </div>
      </div>

      <form key={formKey} onSubmit={handleSubmit} onChange={handleFormChange} autoComplete="off" noValidate className="mx-auto w-full min-w-0 max-w-3xl space-y-6 px-0 py-8 sm:px-4 md:px-6">
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-primary">Application progress</p>
            <Button ref={clearButtonRef} type="button" variant="outline" className="min-h-11 shrink-0 gap-2" disabled={loading} onClick={() => setClearOpen(true)}>
              <RotateCcw className="h-4 w-4" /> Clear Form
            </Button>
          </div>
          {draftRestored && <p role="status" className="mt-3 rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">Your saved details were restored. Please add the photo, documents and signature again.</p>}
          <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
            {["Choose session", "Your details", "Documents", "Submit"].map((step, index) => <div key={step} className="space-y-1"><span className={`mx-auto flex h-6 w-6 items-center justify-center rounded-full font-bold ${index === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{index + 1}</span><span className={index === 0 ? "font-medium text-primary" : "text-muted-foreground"}>{step}</span></div>)}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Fields marked with * are required. Your documents are stored in the existing private school storage.</p>
        </div>
        {/* Session Selection */}
        <SectionCard title="Session" required>
          <LockedSession session={session} />
        </SectionCard>

        {/* Student Photograph */}
        <SectionCard title="Student Photograph" required>
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <div className="flex h-32 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-primary/30 bg-card">
              {photoPreview ? <img src={photoPreview} alt="Preview" className="h-full w-full object-cover" /> : <Upload className="h-8 w-8 text-muted-foreground" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Label className="relative inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm font-medium hover:bg-muted"><ImagePlus className="h-4 w-4" /> Select Photo<Input type="file" accept="image/jpeg,image/png,image/jpg" onChange={handlePhotoChange} className="sr-only" /></Label>
                <Button type="button" variant="outline" className="min-h-11 gap-2 whitespace-nowrap" onClick={() => setCameraTarget({ kind: "photo" })}>
                  <Camera className="h-4 w-4" /> Take Photo
                </Button>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Supported: JPG, JPEG, PNG • Max size: 70 KB</p>
              {optimizing === "photo" && <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary"><Loader2 className="h-3 w-3 animate-spin" /> Compressing...</p>}
            </div>
          </div>
        </SectionCard>

        {/* Basic Info */}
        <SectionCard title="Basic Information">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Full Name of the Student" name="full_name" defaultValue={savedValue("full_name")} required className="md:col-span-2" />
            <FormField label="Father's Name" name="father_name" defaultValue={savedValue("father_name")} required className="md:col-span-2" />
          </div>
        </SectionCard>

        {/* Class Selection */}
        <SectionCard title="Class Selection">
          <SelectField label="Desiring Admission in Class" value={desiredClass} onValueChange={setDesiredClass} options={CLASS_OPTIONS} required />
        </SectionCard>

        {/* Contact Details */}
        <SectionCard title="Contact Details">
          <h4 className="font-medium text-sm text-primary mb-2">Present Address</h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <VillageCombobox
              name="present_vill"
              initialValue={savedValue("present_vill")}
              onValueChange={(value) => recordField("present_vill", value)}
              onAutoFill={(fields) => {
                const form = document.querySelector("form");
                if (!form) return;
                const setField = (fieldName: string, val: string) => {
                  const el = form.querySelector(`[name="${fieldName}"]`) as HTMLInputElement | null;
                  if (el && document.activeElement !== el) { el.value = val; recordField(fieldName, val); }
                };
                setField("present_po", fields.po);
                setField("present_ps", fields.ps);
                setField("present_dist", fields.dist);
                setField("present_pin", fields.pin);
                setField("present_state", fields.state);
              }}
            />
            <FormField label="Post Office" name="present_po" defaultValue={savedValue("present_po")} />
            <FormField label="Police Station" name="present_ps" defaultValue={savedValue("present_ps")} />
            <FormField label="District" name="present_dist" defaultValue={savedValue("present_dist")} />
            <FormField label="PIN Code" name="present_pin" defaultValue={savedValue("present_pin")} />
            <FormField label="State" name="present_state" defaultValue={savedValue("present_state")} />
          </div>
          <div className="flex items-center gap-2 mb-3">
            <Checkbox id="same_addr" checked={sameAddress} onCheckedChange={(v) => setSameAddress(!!v)} />
            <Label htmlFor="same_addr" className="text-sm cursor-pointer">Permanent Address same as Present Address</Label>
          </div>
          {!sameAddress && (
            <>
              <h4 className="font-medium text-sm text-primary mb-2">Permanent Address</h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                <FormField label="Village" name="permanent_vill" defaultValue={savedValue("permanent_vill")} />
                <FormField label="Post Office" name="permanent_po" defaultValue={savedValue("permanent_po")} />
                <FormField label="Police Station" name="permanent_ps" defaultValue={savedValue("permanent_ps")} />
                <FormField label="District" name="permanent_dist" defaultValue={savedValue("permanent_dist")} />
                <FormField label="PIN Code" name="permanent_pin" defaultValue={savedValue("permanent_pin")} />
                <FormField label="State" name="permanent_state" defaultValue={savedValue("permanent_state")} />
              </div>
            </>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Phone Number" name="mobile_no" defaultValue={savedValue("mobile_no")} required type="tel" />
            <FormField label="WhatsApp Number" name="whatsapp_no" defaultValue={savedValue("whatsapp_no")} type="tel" />
            <FormField label="Landmark" name="landmark" defaultValue={savedValue("landmark")} required className="md:col-span-2" />
          </div>
        </SectionCard>

        {/* Other Details */}
        <SectionCard title="Other Details">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <DateOfBirthInput value={dob} onChange={setDob} />
            <SelectField label="Sex" value={sex} onValueChange={setSex} options={SEX_OPTIONS} required />
            <SelectField label="Religion" value={religion} onValueChange={setReligion} options={RELIGION_OPTIONS} required />
            <div className="space-y-2">
              <Label>Nationality</Label>
              <Input value="INDIAN" readOnly className="bg-muted" />
            </div>
            {fieldVisible("aadhar_no") && <FormField label="Student Aadhar Card No" name="aadhar_no" defaultValue={savedValue("aadhar_no")} />}
            {fieldVisible("health_issue") && <FormField label="Health Issue (if any)" name="health_issue" defaultValue={savedValue("health_issue")} />}
            {fieldVisible("name_bengali") && <FormField label="Name in Bengali" name="name_bengali" defaultValue={savedValue("name_bengali")} />}
            <FormField label="Mother's Name" name="mother_name" defaultValue={savedValue("mother_name")} required />
            {fieldVisible("mother_occupation") && <FormField label="Mother's Occupation" name="mother_occupation" defaultValue={savedValue("mother_occupation")} />}
            {fieldVisible("mother_qualification") && <FormField label="Mother's Qualification" name="mother_qualification" defaultValue={savedValue("mother_qualification")} />}
            {fieldVisible("father_occupation") && <FormField label="Father's Occupation" name="father_occupation" defaultValue={savedValue("father_occupation")} />}
            {fieldVisible("father_qualification") && <FormField label="Father's Qualification" name="father_qualification" defaultValue={savedValue("father_qualification")} />}
            {fieldVisible("guardian_name") && <FormField label="Guardian Name" name="guardian_name" defaultValue={savedValue("guardian_name")} />}
            {fieldVisible("guardian_relation") && <FormField label="Relation with Student" name="guardian_relation" defaultValue={savedValue("guardian_relation")} />}
            {fieldVisible("last_attended_class") && <FormField label="Last Attended Class" name="last_attended_class" defaultValue={savedValue("last_attended_class")} />}
            {fieldVisible("last_institution") && <FormField label="Last Attended Institution" name="last_institution" defaultValue={savedValue("last_institution")} className="md:col-span-2" />}
          </div>
        </SectionCard>

        {/* Form Filled in by */}
        <SectionCard title="Form Details">
          <div className="space-y-2"><Label htmlFor="form_filled_by">Form Filled in by <span className="text-destructive">*</span></Label><Input id="form_filled_by" name="form_filled_by" value={formFilledBy} readOnly required className="cursor-not-allowed border-dashed bg-muted text-muted-foreground" /><p className="inline-flex items-center gap-1 text-xs text-muted-foreground"><LockKeyhole className="h-3 w-3" /> Locked to your registered account name</p></div>
        </SectionCard>

        {/* Fees */}
        <SectionCard title="Fees">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Monthly Fees (₹)</Label>
              <Input name="monthly_fees" defaultValue={savedValue("monthly_fees")} readOnly={!isAdmin} className={!isAdmin ? "bg-muted" : ""} placeholder={!isAdmin ? "Set by admin" : "Enter amount"} />
            </div>
            <div className="space-y-2">
              <Label>Admission Fee (₹)</Label>
              <Input name="admission_fee" defaultValue={savedValue("admission_fee")} readOnly={!isAdmin} className={!isAdmin ? "bg-muted" : ""} placeholder={!isAdmin ? "Set by admin" : "Enter amount"} />
            </div>
          </div>
          {!isAdmin && <p className="text-xs text-muted-foreground mt-2">Fee fields are managed by the administration.</p>}
        </SectionCard>

        {/* Document Uploads */}
        <SectionCard title="Supporting Documents">
          <p className="mb-4 text-sm text-muted-foreground">Upload clear, readable copies where available (upload either Aadhar Card or Birth Certificate, not both). Files remain private and are only used for your admission review.</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Aadhar Card <span className="text-xs font-normal text-muted-foreground">(or Birth Certificate)</span></Label>
              <GalleryInput busy={optimizing === "Aadhar Card"} file={aadharDoc} maxSizeKB={100} disabled={Boolean(birthCert)} disabledReason="Birth Certificate selected. Remove it to upload Aadhar Card instead." onRemove={() => setAadharDoc(null)} onChange={handleDocChange("Aadhar Card")} onTakePhoto={() => openDocCamera("Aadhar Card", "document")} />
            </div>
            <div className="space-y-2">
              <Label>Birth Certificate <span className="text-xs font-normal text-muted-foreground">(or Aadhar Card)</span></Label>
              <GalleryInput busy={optimizing === "Birth Certificate"} file={birthCert} maxSizeKB={100} disabled={Boolean(aadharDoc)} disabledReason="Aadhar Card selected. Remove it to upload Birth Certificate instead." onRemove={() => setBirthCert(null)} onChange={handleDocChange("Birth Certificate")} onTakePhoto={() => openDocCamera("Birth Certificate", "document")} />
            </div>
            <div className="space-y-2">
              <Label>Guardian's Signature</Label>
              <GalleryInput busy={optimizing === "Guardian Signature"} file={guardianSig} maxSizeKB={30} onRemove={() => setGuardianSig(null)} onChange={handleDocChange("Guardian Signature")} onTakePhoto={() => openDocCamera("Guardian Signature", "signature")} imagesOnly />
            </div>
          </div>
        </SectionCard>

        {/* Declaration */}
        <SectionCard title="Declaration">
          <p className="text-sm text-muted-foreground leading-relaxed">
            I hereby declare that all the information provided above is true and correct to the best of my knowledge. I understand that any false information may lead to the cancellation of admission. I agree to abide by the rules and regulations of Alor Disha Islamic School.
          </p>
        </SectionCard>

        <Button type="submit" size="lg" className="w-full text-lg py-6" disabled={loading}>
          {loading ? "Submitting..." : "Submit Application"}
        </Button>
      </form>
      <AlertDialog open={clearOpen} onOpenChange={setClearOpen}>
        <AlertDialogContent
          className="w-[calc(100vw-2rem)] rounded-lg"
          onCloseAutoFocus={(event) => { event.preventDefault(); clearButtonRef.current?.focus({ preventScroll: true }); }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Clear Form</AlertDialogTitle>
            <AlertDialogDescription>Are you sure you want to clear the form? All entered draft details will be reset.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={clearForm}>Yes, clear form</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {cameraTarget && (
        <CameraCaptureDialog
          mode={cameraTarget.kind === "photo" ? "photo" : cameraTarget.mode}
          title={
            cameraTarget.kind === "photo"
              ? "Take Student Photo"
              : cameraTarget.label === "Guardian Signature"
                ? "Capture Guardian's Signature"
                : `Capture ${cameraTarget.label}`
          }
          description={
            cameraTarget.kind === "photo"
              ? undefined
              : cameraTarget.mode === "signature"
                ? "Align the guardian's signature inside the strip box using the rear camera, then tap Capture."
                : `Align the ${cameraTarget.label} inside the rectangular frame using the rear camera, then tap Capture.`
          }
          onCancel={() => setCameraTarget(null)}
          onCapture={(file) => {
            const target = cameraTarget;
            setCameraTarget(null);
            if (target.kind === "photo") {
              setCropTarget({ file, kind: "photo" });
            } else {
              setCropTarget({ file, kind: "document", label: target.label });
            }
          }}
        />
      )}
      {cropTarget && (
        <ImageCropDialog
          file={cropTarget.file}
          aspectRatio={cropTarget.kind === "photo" ? 3.5 / 4.5 : null}
          maxSizeBytes={cropTarget.kind === "photo" ? 70 * 1024 : cropTarget.label === "Guardian Signature" ? 30 * 1024 : 100 * 1024}
          onCancel={() => setCropTarget(null)}
          onSave={saveCroppedFile}
          onProcessingChange={(busy) => setOptimizing(busy ? (cropTarget.kind === "photo" ? "photo" : cropTarget.label || "document") : null)}
        />
      )}
    </div>
  );
};

// Helper components
const SectionCard = ({ title, required, children }: { title: string; required?: boolean; children: React.ReactNode }) => (
  <Card className="w-full min-w-0 rounded-none border-x-0 shadow-none sm:rounded-xl sm:border-x sm:shadow-sm">
    <CardContent className="px-4 pt-6 sm:p-6">
      <h3 className="text-lg font-semibold text-primary mb-4 border-b border-border pb-2">
        {title} {required && <span className="text-destructive text-sm">*</span>}
      </h3>
      {children}
    </CardContent>
  </Card>
);

const FormField = ({ label, name, required, type = "text", className = "", defaultValue = "" }: { label: string; name: string; required?: boolean; type?: string; className?: string; defaultValue?: string }) => {
  const [initialValue] = useState(defaultValue); // fixed per mount, so a re-render never touches the box being typed in
  return (
    <div className={cn("min-w-0 space-y-2", className)}>
      <Label htmlFor={name}>{label} {required && <span className="text-destructive">*</span>}</Label>
      <Input
        id={name}
        name={name}
        type={type}
        defaultValue={initialValue}
        inputMode={type === "tel" ? "tel" : undefined}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        required={required}
      />
    </div>
  );
};

const SelectField = ({ label, value, onValueChange, options, required }: { label: string; value: string; onValueChange: (v: string) => void; options: string[]; required?: boolean }) => (
  <div className="space-y-2">
    <Label>{label} {required && <span className="text-destructive">*</span>}</Label>
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className="w-full min-w-0"><SelectValue placeholder={`Select ${label}`} /></SelectTrigger>
      <SelectContent>
        {options.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
      </SelectContent>
    </Select>
  </div>
);

const VILLAGE_OPTIONS = ["Dakshin Krishnanagar", "Uttar Krishnanagar", "Antardwipa", "Malancha"];

const ADDRESS_MAP: Record<string, { po: string; ps: string; dist: string; pin: string; state: string }> = {
  "Dakshin Krishnanagar": { po: "Malancha", ps: "Samserganj", dist: "Murshidabad", pin: "742202", state: "West Bengal" },
  "Uttar Krishnanagar": { po: "Malancha", ps: "Samserganj", dist: "Murshidabad", pin: "742202", state: "West Bengal" },
  "Malancha": { po: "Malancha", ps: "Samserganj", dist: "Murshidabad", pin: "742202", state: "West Bengal" },
  "Antardwipa": { po: "Bhasaipaikar", ps: "Samserganj", dist: "Murshidabad", pin: "742202", state: "West Bengal" },
};

const VillageCombobox = ({ name, initialValue, onValueChange, onAutoFill }: { name: string; initialValue: string; onValueChange: (value: string) => void; onAutoFill: (fields: { po: string; ps: string; dist: string; pin: string; state: string }) => void }) => {
  const [value, setValue] = useState(initialValue);
  const handleChange = (val: string) => {
    // Store 100% raw input value during typing; never trim or mutate on keystroke.
    setValue(val);
    onValueChange(val);
    const match = ADDRESS_MAP[val];
    if (match) onAutoFill(match);
  };
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={name}>Village</Label>
      <Input
        id={name}
        name={name}
        value={value}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        onChange={(e) => handleChange(e.target.value)}
        placeholder="Select or type village"
      />
      <div className="flex flex-wrap gap-1 pt-0.5">
        {VILLAGE_OPTIONS.map((v) => (
          <button
            key={v}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleChange(v)}
            className={cn(
              "rounded border px-2 py-0.5 text-[11px] transition-colors",
              value === v ? "border-primary bg-primary/10 font-medium text-primary" : "border-border bg-background text-muted-foreground hover:bg-muted",
            )}
          >
            {v}
          </button>
        ))}
      </div>
    </div>
  );
};

const GalleryInput = ({ busy, file, onChange, onRemove, onTakePhoto, imagesOnly = false, maxSizeKB = 100, disabled = false, disabledReason }: { busy: boolean; file: File | null; onChange: (event: React.ChangeEvent<HTMLInputElement>) => void; onRemove: () => void; onTakePhoto?: () => void; imagesOnly?: boolean; maxSizeKB?: number; disabled?: boolean; disabledReason?: string }) => (
  <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <Label className={cn("relative inline-flex min-h-11 items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm font-medium", disabled ? "cursor-not-allowed opacity-60 bg-muted text-muted-foreground" : "cursor-pointer hover:bg-muted")}>
        <ImagePlus className="h-4 w-4" /> {file ? "Change file" : imagesOnly ? "Select Photo" : "Select Document"}
        <Input type="file" accept="image/jpeg,image/png,image/jpg" disabled={disabled} onChange={onChange} className="sr-only" />
      </Label>
      {onTakePhoto && (
        <Button type="button" variant="outline" disabled={disabled} onClick={onTakePhoto} className="min-h-11 gap-2 whitespace-nowrap">
          <Camera className="h-4 w-4" /> Take Photo
        </Button>
      )}
    </div>
    <p className="text-xs text-muted-foreground">Supported: JPG, JPEG, PNG • Max size: {maxSizeKB} KB</p>
    {disabled && disabledReason && <p className="text-xs text-muted-foreground">{disabledReason}</p>}
    {busy && <p className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary"><Loader2 className="h-3 w-3 animate-spin" /> Compressing...</p>}
    {file && (
      <div className="flex items-center gap-2 text-xs">
        <span className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full bg-primary/10 px-2 py-1 font-medium text-primary">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span className="max-w-40 truncate">{file.name}</span> · Selected
        </span>
        <button type="button" className="text-muted-foreground underline hover:text-destructive" onClick={onRemove}>Remove</button>
      </div>
    )}
  </div>
);

export default NewAdmissionForm;
