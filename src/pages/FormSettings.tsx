import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Save, Trash2, Home, Loader2, MessageSquare, Send } from "lucide-react";
import { checkAdminPermission, checkUserRole, uploadFile, SESSION_OPTIONS } from "@/lib/supabase-helpers";
import { compressImage } from "@/lib/image-compressor";
import { getSafeErrorMessage } from "@/lib/safe-error";
import { ADMISSION_FIELD_LABELS, readAdmissionVisibility } from "@/lib/admission-field-visibility";
import { useQueryClient } from "@tanstack/react-query";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ACTIVE_SESSION_QUERY_KEY, readActiveSession } from "@/lib/active-session";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  APPROVAL_SMS_TAGS,
  DEFAULT_APPROVAL_TEMPLATE,
  DEFAULT_REMINDER_TEMPLATE,
  REMINDER_SMS_TAGS,
  cleanPhoneNumber,
  dispatchSingleSms,
  fetchSmsSettings,
  isValidWebhookUrlInput,
  saveSmsSettings,
} from "@/lib/sms-dispatch";

const FormSettings = () => {
  const [fieldVisibility, setFieldVisibility] = useState<Record<string, boolean>>({});
  const [admitCardInstructions, setAdmitCardInstructions] = useState("");
  const [headMasterSignUrl, setHeadMasterSignUrl] = useState("");
  const [examControllerSignUrl, setExamControllerSignUrl] = useState("");
  const [defaultAdmissionFee, setDefaultAdmissionFee] = useState("0");
  const [defaultMonthlyFee, setDefaultMonthlyFee] = useState("0");
  const [activeSession, setActiveSession] = useState("2027");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingSignature, setUploadingSignature] = useState<"head_master" | "exam_controller" | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [smsWebhookUrl, setSmsWebhookUrl] = useState("");
  const [savedWebhookUrl, setSavedWebhookUrl] = useState("");
  const [reminderTemplate, setReminderTemplate] = useState(DEFAULT_REMINDER_TEMPLATE);
  const [approvalTemplate, setApprovalTemplate] = useState(DEFAULT_APPROVAL_TEMPLATE);
  const [enableApprovalSms, setEnableApprovalSms] = useState(false);
  const [enableReminderSms, setEnableReminderSms] = useState(false);
  const [smsLoadError, setSmsLoadError] = useState<string | null>(null);
  const [testDialogOpen, setTestDialogOpen] = useState(false);
  const [testPhone, setTestPhone] = useState("");
  const [testingSms, setTestingSms] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  useEffect(() => {
    const init = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { navigate("/admin/login"); return; }
      const role = await checkUserRole(session.user.id);
      if (role !== "admin") { navigate(role === "suspended" ? "/admin/login" : "/"); return; }
      if (!(await checkAdminPermission(session.user.id, "can_manage_settings"))) { navigate("/admin/dashboard"); return; }

      const superAdmin = await checkAdminPermission(session.user.id, "is_super_admin");
      setIsSuperAdmin(superAdmin);

      const [{ data }, smsResult] = await Promise.all([
        supabase.from("form_settings").select("*"),
        superAdmin ? fetchSmsSettings() : Promise.resolve({ data: null, error: null }),
      ]);
      if (data) {
        const fields = data.find(d => d.setting_key === "admission_form_fields");
        const instructions = data.find(d => d.setting_key === "admit_card_instructions");
        const signatures = data.find(d => d.setting_key === "signature_images");
        const feeDefaults = data.find(d => d.setting_key === "sync_fee_defaults");
        const active = readActiveSession(data.find(d => d.setting_key === "active_session")?.setting_value);
        if (active) setActiveSession(active);
        if (fields) setFieldVisibility(readAdmissionVisibility(fields.setting_value));
        if (instructions) setAdmitCardInstructions((instructions.setting_value as any)?.text || "");
        if (signatures) {
          const sigVal = signatures.setting_value as any;
          setHeadMasterSignUrl(sigVal?.head_master || "");
          setExamControllerSignUrl(sigVal?.exam_controller || "");
        }
        if (feeDefaults) {
          const value = feeDefaults.setting_value as { admission_fee?: unknown; monthly_fee?: unknown };
          setDefaultAdmissionFee(String(value?.admission_fee ?? "0"));
          setDefaultMonthlyFee(String(value?.monthly_fee ?? "0"));
        }
      }
      if (superAdmin) {
        if (smsResult.error) {
          setSmsLoadError(smsResult.error.message);
        } else if (smsResult.data) {
          setSmsWebhookUrl(smsResult.data.webhook_url);
          setSavedWebhookUrl(smsResult.data.webhook_url.trim());
          setReminderTemplate(smsResult.data.reminder_template);
          setApprovalTemplate(smsResult.data.approval_template);
          setEnableApprovalSms(smsResult.data.enable_approval_sms);
          setEnableReminderSms(smsResult.data.enable_reminder_sms);
        }
      }
      setLoading(false);
    };
    init();
  }, [navigate]);

  const sanitizeInstructions = (text: string): string => {
    return text.replace(/[<>"']/g, '').substring(0, 1000);
  };

  const appendTag = (slot: "reminder" | "approval", tag: string) => {
    const updater = (prev: string) => {
      if (!prev) return tag;
      return /\s$/.test(prev) ? `${prev}${tag}` : `${prev} ${tag}`;
    };
    if (slot === "reminder") setReminderTemplate(updater);
    else setApprovalTemplate(updater);
  };

  const handleSave = async () => {
    const admissionFee = Number(defaultAdmissionFee);
    const monthlyFee = Number(defaultMonthlyFee);
    if (!Number.isFinite(admissionFee) || admissionFee < 0 || !Number.isFinite(monthlyFee) || monthlyFee < 0) {
      toast({ title: "Check default fees", description: "Fee defaults must be zero or a positive number.", variant: "destructive" });
      return;
    }
    if (isSuperAdmin && !isValidWebhookUrlInput(smsWebhookUrl)) {
      toast({
        title: "Invalid webhook URL",
        description: "MacroDroid Webhook URL must start with https:// and contain no embedded credentials.",
        variant: "destructive",
      });
      return;
    }
    setSaving(true);
    try {
      const results = await Promise.all([
        supabase.from("form_settings").update({ setting_value: fieldVisibility }).eq("setting_key", "admission_form_fields").select("setting_value").single(),
        supabase.from("form_settings").update({ setting_value: { text: sanitizeInstructions(admitCardInstructions) } }).eq("setting_key", "admit_card_instructions"),
        supabase.from("form_settings").upsert({
          setting_key: "signature_images",
          setting_value: { head_master: headMasterSignUrl, exam_controller: examControllerSignUrl },
        }, { onConflict: "setting_key" }),
        supabase.from("form_settings").upsert({
          setting_key: "sync_fee_defaults",
          setting_value: { admission_fee: admissionFee, monthly_fee: monthlyFee },
        }, { onConflict: "setting_key" }),
        supabase.from("form_settings").upsert({
          setting_key: "active_session",
          setting_value: { session: activeSession },
        }, { onConflict: "setting_key" }),
      ]);
      const failed = results.find(result => result.error);
      if (failed?.error) throw failed.error;

      if (isSuperAdmin) {
        const smsSave = await saveSmsSettings({
          webhook_url: smsWebhookUrl,
          reminder_template: reminderTemplate,
          approval_template: approvalTemplate,
          enable_approval_sms: enableApprovalSms,
          enable_reminder_sms: enableReminderSms,
        });
        if (smsSave.error) throw smsSave.error;
        setSavedWebhookUrl(smsWebhookUrl.trim());
        setSmsLoadError(null);
      }

      await queryClient.invalidateQueries({ queryKey: ["admission-form-fields"], refetchType: "none" });
      await queryClient.invalidateQueries({ queryKey: ACTIVE_SESSION_QUERY_KEY, refetchType: "none" });
      toast({ title: "Settings saved!" });
    } catch (err: any) {
      toast({ title: "Error", description: getSafeErrorMessage(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const hasUnsavedWebhook = smsWebhookUrl.trim() !== savedWebhookUrl;
  const canTestWebhook = Boolean(savedWebhookUrl) && !hasUnsavedWebhook && !saving;

  const handleSendTestSms = async () => {
    const cleaned = cleanPhoneNumber(testPhone);
    if (!cleaned) {
      toast({
        title: "Enter a valid mobile number",
        description: "Please provide a 10-digit Indian mobile number for the test SMS.",
        variant: "destructive",
      });
      return;
    }
    setTestingSms(true);
    try {
      const result = await dispatchSingleSms(
        cleaned,
        "Test SMS from Alor Disha Admissions: MacroDroid webhook is connected successfully.",
        "Webhook Test",
      );
      if (result.ok) {
        toast({ title: "Test SMS dispatched", description: `Sent to ${cleaned} via saved MacroDroid webhook.` });
        setTestDialogOpen(false);
        setTestPhone("");
      } else {
        toast({
          title: "Test SMS did not complete",
          description: result.error || "Check that the MacroDroid phone is online and the saved URL is correct.",
          variant: "destructive",
        });
      }
    } finally {
      setTestingSms(false);
    }
  };

  const handleSignatureUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: "head_master" | "exam_controller") => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingSignature(type);
      const optimized = await compressImage(file, { maxSizeBytes: 50 * 1024, maxWidthOrHeight: 700 });
      const path = await uploadFile("signature-uploads", optimized, type);
      if (!path) throw new Error("Upload failed");
      if (type === "head_master") setHeadMasterSignUrl(path); else setExamControllerSignUrl(path);
      toast({ title: `${type === "head_master" ? "Head Master" : "Exam Controller"} signature optimized and uploaded` });
    } catch (error) { toast({ title: "Signature upload failed", description: error instanceof Error ? error.message : "Please choose another image.", variant: "destructive" }); }
    finally { setUploadingSignature(null); e.target.value = ""; }
  };

  const handleDeleteSignature = (type: "head_master" | "exam_controller") => {
    if (type === "head_master") setHeadMasterSignUrl("");
    else setExamControllerSignUrl("");
    toast({ title: `${type === "head_master" ? "Head Master" : "Exam Controller"} signature removed. Save to apply.` });
  };

  if (loading) return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Loading...</div>;

  return (
    <div className="min-h-screen bg-secondary">
      <header className="bg-primary text-primary-foreground py-4 px-4">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <Button variant="ghost" size="sm" className="text-primary-foreground hover:bg-white/10" onClick={() => navigate("/admin/dashboard")}>
            <ArrowLeft className="mr-1 h-4 w-4" /> Back
          </Button>
          <h1 className="text-lg font-bold">Form Settings</h1><Button variant="ghost" size="sm" className="ml-auto hover:bg-white/10" onClick={() => navigate("/")}><Home className="mr-1 h-4 w-4" /> View Website</Button>
        </div>
      </header>

      <div className="max-w-3xl mx-auto p-4 md:p-6 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-primary">Active Academic Session</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Label htmlFor="active-session">Session for all new applications</Label>
            <Select value={activeSession} onValueChange={setActiveSession}>
              <SelectTrigger id="active-session" className="w-full sm:max-w-xs"><SelectValue /></SelectTrigger>
              <SelectContent>{SESSION_OPTIONS.map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">Admission and Admission Test forms are locked to this session. Applicants cannot change it.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-primary">Admission Form Field Visibility</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {Object.entries(ADMISSION_FIELD_LABELS).map(([key, label]) => (
              <div key={key} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                <Label htmlFor={`visibility-${key}`} className="text-sm">{label}</Label>
                <Switch
                  id={`visibility-${key}`}
                  checked={fieldVisibility[key] !== false}
                  onCheckedChange={(v) => setFieldVisibility(prev => ({ ...prev, [key]: v }))}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-primary">Add to System Fee Defaults</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="default-admission-fee">Admission Fee (₹)</Label><Input id="default-admission-fee" type="number" min="0" step="0.01" value={defaultAdmissionFee} onChange={event => setDefaultAdmissionFee(event.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="default-monthly-fee">Monthly Fee (₹)</Label><Input id="default-monthly-fee" type="number" min="0" step="0.01" value={defaultMonthlyFee} onChange={event => setDefaultMonthlyFee(event.target.value)} /></div>
            <p className="text-sm text-muted-foreground sm:col-span-2">These values prefill the per-student EduNest/Fee Portal sync dialog. Editing a dialog value does not change these defaults.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-primary">Admit Card Instructions</CardTitle>
          </CardHeader>
          <CardContent>
            <Textarea
              value={admitCardInstructions}
              onChange={(e) => setAdmitCardInstructions(e.target.value)}
              rows={6}
              maxLength={1000}
              placeholder="Enter instructions that will appear on the admit card..."
            />
            <p className="text-xs text-muted-foreground mt-1">{admitCardInstructions.length}/1000 characters</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-primary">Signature Uploads</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Head Master Sign</Label>
              <div className="flex items-center gap-3">
                <Input type="file" accept="image/jpeg,image/png,image/webp,image/*" disabled={uploadingSignature !== null} onChange={(e) => handleSignatureUpload(e, "head_master")} className="max-w-xs" />
                {uploadingSignature === "head_master" && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> Optimizing…</span>}
                {headMasterSignUrl && (
                  <>
                    <span className="text-xs text-green-600">✓ Uploaded</span>
                    <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={() => handleDeleteSignature("head_master")}>
                      <Trash2 className="mr-1 h-3 w-3" /> Remove
                    </Button>
                  </>
                )}
              </div>
            </div>
            <div className="space-y-2">
              <Label>Exam Controller Sign</Label>
              <div className="flex items-center gap-3">
                <Input type="file" accept="image/jpeg,image/png,image/webp,image/*" disabled={uploadingSignature !== null} onChange={(e) => handleSignatureUpload(e, "exam_controller")} className="max-w-xs" />
                {uploadingSignature === "exam_controller" && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> Optimizing…</span>}
                {examControllerSignUrl && (
                  <>
                    <span className="text-xs text-green-600">✓ Uploaded</span>
                    <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={() => handleDeleteSignature("exam_controller")}>
                      <Trash2 className="mr-1 h-3 w-3" /> Remove
                    </Button>
                  </>
                )}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Images are automatically optimized before upload. Head Master sign appears on Admission Form & Admit Card. Exam Controller sign appears only on Admit Card.</p>
          </CardContent>
        </Card>

        {isSuperAdmin && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-primary">
                <MessageSquare className="h-5 w-5" />
                MacroDroid SMS Configuration
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                Super Admin only · Configure your MacroDroid webhook and message templates for Approval and Reminder SMS.
              </p>
            </CardHeader>
            <CardContent className="space-y-6">
              {smsLoadError && (
                <p className="text-sm text-destructive">
                  Could not load saved SMS settings ({smsLoadError}). Saving will attempt to update row 1.
                </p>
              )}

              <div className="space-y-2 pb-6 border-b border-border">
                <Label htmlFor="sms-webhook-url">MacroDroid Webhook URL</Label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    id="sms-webhook-url"
                    type="url"
                    placeholder="https://trigger.macrodroid.com/your-device-id/send-sms"
                    value={smsWebhookUrl}
                    onChange={(e) => setSmsWebhookUrl(e.target.value)}
                    className="flex-1 font-mono text-sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="whitespace-nowrap shrink-0"
                    disabled={!canTestWebhook}
                    onClick={() => setTestDialogOpen(true)}
                  >
                    <Send className="mr-2 h-4 w-4" />
                    Send Test SMS
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {hasUnsavedWebhook
                    ? "Save your Webhook URL before sending a test SMS."
                    : !savedWebhookUrl
                      ? "Enter and save an HTTPS MacroDroid Webhook URL to enable test SMS."
                      : "Test SMS dispatches using the saved Webhook URL on the server."}
                </p>
              </div>

              <div className="space-y-3 pb-6 border-b border-border">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label htmlFor="enable-reminder-sms" className="text-base font-semibold">
                      Slot 1 · Reminder SMS
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Used for single and bulk reminders to applicants from the Admin Dashboard.
                    </p>
                  </div>
                  <Switch
                    id="enable-reminder-sms"
                    checked={enableReminderSms}
                    onCheckedChange={setEnableReminderSms}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground mr-1">Insert tag:</span>
                  {REMINDER_SMS_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => appendTag("reminder", tag)}
                      className="rounded-md border border-border bg-secondary px-2 py-1 text-xs font-mono text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors whitespace-nowrap shrink-0"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
                <Textarea
                  id="reminder-template"
                  value={reminderTemplate}
                  onChange={(e) => setReminderTemplate(e.target.value)}
                  rows={4}
                  maxLength={1000}
                  placeholder="Enter reminder SMS template..."
                />
                <p className="text-xs text-muted-foreground tabular-nums">
                  {reminderTemplate.length}/1000 characters
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label htmlFor="enable-approval-sms" className="text-base font-semibold">
                      Slot 2 · Approval SMS
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Dispatched automatically when a Super Admin approves an application and a student code is generated.
                    </p>
                  </div>
                  <Switch
                    id="enable-approval-sms"
                    checked={enableApprovalSms}
                    onCheckedChange={setEnableApprovalSms}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground mr-1">Insert tag:</span>
                  {APPROVAL_SMS_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => appendTag("approval", tag)}
                      className="rounded-md border border-border bg-secondary px-2 py-1 text-xs font-mono text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors whitespace-nowrap shrink-0"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
                <Textarea
                  id="approval-template"
                  value={approvalTemplate}
                  onChange={(e) => setApprovalTemplate(e.target.value)}
                  rows={4}
                  maxLength={1000}
                  placeholder="Enter approval SMS template..."
                />
                <p className="text-xs text-muted-foreground tabular-nums">
                  {approvalTemplate.length}/1000 characters
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        <Button onClick={handleSave} className="w-full" disabled={saving}>
          <Save className="mr-2 h-4 w-4" />
          {saving ? "Saving..." : "Save Settings"}
        </Button>
      </div>

      <Dialog open={testDialogOpen} onOpenChange={(open) => { if (!testingSms) setTestDialogOpen(open); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-primary">Send Test SMS</DialogTitle>
            <DialogDescription>
              Sends a verification message through your saved MacroDroid Webhook URL.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="test-sms-phone">10-digit Mobile Number</Label>
            <Input
              id="test-sms-phone"
              type="tel"
              inputMode="numeric"
              placeholder="e.g. 9876543210"
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              className="font-mono tabular-nums"
              disabled={testingSms}
            />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setTestDialogOpen(false)} disabled={testingSms}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleSendTestSms()} disabled={testingSms || !cleanPhoneNumber(testPhone)}>
              {testingSms ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending...</> : <><Send className="mr-2 h-4 w-4" /> Send Test</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default FormSettings;
