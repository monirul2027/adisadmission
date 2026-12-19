import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertCircle, CheckCircle2, Clock3, Loader2, MessageSquare, Send, XCircle } from "lucide-react";
import { CLASS_OPTIONS, SESSION_OPTIONS, normalizeClass } from "@/lib/supabase-helpers";
import {
  DEFAULT_APPROVAL_TEMPLATE,
  DEFAULT_REMINDER_TEMPLATE,
  SMS_DELAY_MS,
  cleanPhoneNumber,
  dispatchBulkSms,
  filterBulkSmsCandidates,
  renderTemplate,
  toggleMultiClassFilter,
  type BulkSmsCandidate,
  type BulkSmsProgress,
  type SmsItem,
  type SmsSettings,
  type SmsSlot,
} from "@/lib/sms-dispatch";
import { useToast } from "@/hooks/use-toast";

export type { BulkSmsCandidate };

interface BulkSmsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  applications: BulkSmsCandidate[];
  smsSettings: SmsSettings | null;
  initialSession: string;
  initialClass: string;
  initialStatus: string;
  initialSlot?: SmsSlot;
  onComplete?: () => void;
}

const STATUS_OPTIONS = ["All", "Pending", "Approved", "Rejected"] as const;

const BulkSmsDialog = ({
  open,
  onOpenChange,
  applications,
  smsSettings,
  initialSession,
  initialClass,
  initialStatus,
  initialSlot,
  onComplete,
}: BulkSmsDialogProps) => {
  const [filterSession, setFilterSession] = useState(initialSession);
  const [filterStatus, setFilterStatus] = useState(initialStatus);
  const [selectedClasses, setSelectedClasses] = useState<string[]>(["All"]);
  const [slot, setSlot] = useState<SmsSlot>(initialSlot ?? "reminder");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<BulkSmsProgress | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (!open || isRunning) return;
    const normalizedClass =
      initialClass === "All" ? "All" : normalizeClass(initialClass) || "All";
    const initClasses = normalizedClass === "All" ? ["All"] : [normalizedClass];

    setFilterSession(initialSession);
    setFilterStatus(initialStatus);
    setSelectedClasses(initClasses);
    setSlot(initialSlot ?? (initialStatus === "Approved" ? "approval" : "reminder"));
    setProgress(null);

    const matching = filterBulkSmsCandidates(
      applications,
      initialSession,
      initialStatus,
      initClasses,
    );
    const validInitial = new Set<string>();
    for (const app of matching) {
      if (cleanPhoneNumber(app.mobile_no)) {
        validInitial.add(app.id);
      }
    }
    setSelectedIds(validInitial);
  }, [open, isRunning, initialSession, initialClass, initialStatus, initialSlot, applications]);

  useEffect(() => {
    if (!isRunning) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isRunning]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const filteredCandidates = useMemo(
    () => filterBulkSmsCandidates(applications, filterSession, filterStatus, selectedClasses),
    [applications, filterSession, filterStatus, selectedClasses],
  );

  const validFilteredCandidates = useMemo(
    () => filteredCandidates.filter((app) => Boolean(cleanPhoneNumber(app.mobile_no))),
    [filteredCandidates],
  );

  const selectedValidRecipients = useMemo(() => {
    return filteredCandidates.filter(
      (app) => selectedIds.has(app.id) && Boolean(cleanPhoneNumber(app.mobile_no)),
    );
  }, [filteredCandidates, selectedIds]);

  const invalidCount = filteredCandidates.length - validFilteredCandidates.length;
  const allValidSelected =
    validFilteredCandidates.length > 0 &&
    validFilteredCandidates.every((app) => selectedIds.has(app.id));

  const activeTemplate = useMemo(() => {
    if (slot === "approval") {
      return smsSettings?.approval_template || DEFAULT_APPROVAL_TEMPLATE;
    }
    return smsSettings?.reminder_template || DEFAULT_REMINDER_TEMPLATE;
  }, [slot, smsSettings]);

  const slotEnabled = slot === "approval"
    ? Boolean(smsSettings?.enable_approval_sms)
    : Boolean(smsSettings?.enable_reminder_sms);

  const webhookConfigured = Boolean(smsSettings?.webhook_url?.trim());

  const previewMessage = useMemo(() => {
    const sample = selectedValidRecipients[0] ?? validFilteredCandidates[0];
    if (!sample) return "";
    return renderTemplate(activeTemplate, {
      student_name: sample.full_name,
      class_name: normalizeClass(sample.desired_class) || sample.desired_class,
      session: sample.session || "",
      application_id: sample.application_id,
      student_code: sample.student_code || "",
    });
  }, [selectedValidRecipients, validFilteredCandidates, activeTemplate]);

  const estimatedSeconds =
    selectedValidRecipients.length > 1
      ? Math.round(((selectedValidRecipients.length - 1) * SMS_DELAY_MS) / 1000)
      : 0;

  const toggleOne = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleToggleClass = (target: string) => {
    setSelectedClasses((prev) => toggleMultiClassFilter(prev, target));
  };

  const selectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const app of validFilteredCandidates) next.add(app.id);
      return next;
    });
  };

  const deselectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const app of filteredCandidates) next.delete(app.id);
      return next;
    });
  };

  const handleStart = async () => {
    if (selectedValidRecipients.length === 0 || !activeTemplate.trim()) return;
    if (!webhookConfigured) {
      toast({
        title: "MacroDroid webhook not configured",
        description: "Save your Webhook URL in Form Settings before sending SMS.",
        variant: "destructive",
      });
      return;
    }

    const items: SmsItem[] = selectedValidRecipients.map((app) => ({
      id: app.id,
      phone: cleanPhoneNumber(app.mobile_no),
      label: `${app.full_name} (${app.application_id})`,
      message: renderTemplate(activeTemplate, {
        student_name: app.full_name,
        class_name: normalizeClass(app.desired_class) || app.desired_class,
        session: app.session || "",
        application_id: app.application_id,
        student_code: app.student_code || "",
      }),
    }));

    const controller = new AbortController();
    abortRef.current = controller;
    setIsRunning(true);
    setProgress({
      phase: "sending",
      current: 0,
      total: items.length,
      sent: 0,
      failed: 0,
      currentLabel: items[0].label,
      currentPhone: items[0].phone,
      countdownSeconds: 0,
    });

    const result = await dispatchBulkSms(items, {
      delayMs: SMS_DELAY_MS,
      signal: controller.signal,
      showToasts: false,
      onProgress: (next) => setProgress(next),
    });

    setIsRunning(false);
    abortRef.current = null;

    if (result.cancelled > 0) {
      toast({
        title: "Bulk SMS cancelled",
        description: `Sent ${result.sent}, failed ${result.failed}, cancelled ${result.cancelled}.`,
      });
    } else if (result.failed > 0) {
      toast({
        title: "Bulk SMS finished with warnings",
        description: `Sent ${result.sent} of ${result.total}. Failed: ${result.failed}.`,
        variant: "destructive",
      });
    } else {
      toast({
        title: "Bulk SMS completed",
        description: `Successfully sent ${result.sent} of ${result.total} message(s).`,
      });
    }
    onComplete?.();
  };

  const handleCancelRemaining = () => {
    abortRef.current?.abort();
  };

  const handleClose = () => {
    if (isRunning) return;
    setProgress(null);
    onOpenChange(false);
  };

  const processedCount = progress ? progress.sent + progress.failed : 0;
  const percent = progress && progress.total > 0 ? Math.round((processedCount / progress.total) * 100) : 0;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) handleClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90dvh] flex flex-col gap-4 overflow-hidden">
        {progress ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-primary">
                {progress.phase === "done" ? (
                  <CheckCircle2 className="h-5 w-5" />
                ) : progress.phase === "cancelled" ? (
                  <XCircle className="h-5 w-5 text-destructive" />
                ) : (
                  <Loader2 className="h-5 w-5 animate-spin" />
                )}
                {progress.phase === "done"
                  ? "Bulk SMS Completed"
                  : progress.phase === "cancelled"
                    ? "Bulk SMS Cancelled"
                    : "Sending Bulk SMS"}
              </DialogTitle>
              <DialogDescription>
                {isRunning
                  ? "Keep this tab open until sending completes. Messages are spaced 6 seconds apart to avoid carrier spam filters."
                  : `Finished processing ${processedCount} of ${progress.total} recipient(s).`}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium tabular-nums">
                    {isRunning
                      ? `Sending ${progress.current} of ${progress.total}`
                      : `Processed ${processedCount} of ${progress.total}`}
                  </span>
                  <span className="text-muted-foreground font-mono tabular-nums">{percent}%</span>
                </div>
                <Progress value={percent} className="h-2.5" />
              </div>

              <div className="grid grid-cols-3 gap-3 border-y border-border py-3 text-center">
                <div>
                  <p className="text-2xl font-bold tabular-nums text-foreground">{progress.sent}</p>
                  <p className="text-xs text-muted-foreground">Sent</p>
                </div>
                <div>
                  <p className="text-2xl font-bold tabular-nums text-destructive">{progress.failed}</p>
                  <p className="text-xs text-muted-foreground">Failed</p>
                </div>
                <div>
                  <p className="text-2xl font-bold tabular-nums text-muted-foreground">
                    {Math.max(0, progress.total - processedCount)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {progress.phase === "cancelled" ? "Cancelled" : "Remaining"}
                  </p>
                </div>
              </div>

              {isRunning && (
                <div className="rounded-lg border border-border bg-secondary/50 p-3 text-sm space-y-1">
                  <p className="font-medium text-foreground">
                    {progress.phase === "waiting" ? "Last recipient:" : "Current recipient:"}{" "}
                    {progress.currentLabel}
                  </p>
                  <p className="font-mono text-xs text-muted-foreground tabular-nums">
                    {progress.currentPhone}
                  </p>
                  {progress.phase === "waiting" && progress.countdownSeconds > 0 && (
                    <p className="flex items-center gap-1.5 text-xs text-primary pt-1 tabular-nums">
                      <Clock3 className="h-3.5 w-3.5" />
                      Waiting {progress.countdownSeconds}s before next SMS...
                    </p>
                  )}
                </div>
              )}

              {progress.lastError && (
                <p className="flex items-start gap-2 text-xs text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>Last error: {progress.lastError}</span>
                </p>
              )}
            </div>

            <DialogFooter className="gap-2">
              {isRunning ? (
                <Button type="button" variant="destructive" onClick={handleCancelRemaining}>
                  Cancel Remaining
                </Button>
              ) : (
                <Button type="button" onClick={handleClose}>
                  Close
                </Button>
              )}
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-primary">
                <MessageSquare className="h-5 w-5" />
                Send Bulk SMS
              </DialogTitle>
              <DialogDescription>
                Filter by session, status, and one or more classes, then review recipients before sending.
              </DialogDescription>
            </DialogHeader>

            {!webhookConfigured && (
              <p className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>MacroDroid Webhook URL is not saved yet. Save it in Form Settings before sending.</span>
              </p>
            )}

            {webhookConfigured && !slotEnabled && (
              <p className="flex items-start gap-2 rounded-lg border border-border bg-secondary/70 p-3 text-xs text-muted-foreground">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  This slot is currently switched off for automatic sending in Form Settings. You can still send a manual batch below.
                </span>
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="bulk-sms-session" className="text-xs">Session</Label>
                <Select value={filterSession} onValueChange={setFilterSession}>
                  <SelectTrigger id="bulk-sms-session">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All">All Sessions</SelectItem>
                    {SESSION_OPTIONS.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bulk-sms-status" className="text-xs">Status</Label>
                <Select value={filterStatus} onValueChange={setFilterStatus}>
                  <SelectTrigger id="bulk-sms-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUS_OPTIONS.map((st) => (
                      <SelectItem key={st} value={st}>{st === "All" ? "All Statuses" : st}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bulk-sms-slot" className="text-xs">Template Slot</Label>
                <Select value={slot} onValueChange={(v) => setSlot(v as SmsSlot)}>
                  <SelectTrigger id="bulk-sms-slot">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="reminder">Slot 1 · Reminder SMS</SelectItem>
                    <SelectItem value="approval">Slot 2 · Approval SMS</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">Class Filter</Label>
                <span className="text-xs text-muted-foreground">
                  {selectedClasses.includes("All")
                    ? "All classes"
                    : `${selectedClasses.length} class${selectedClasses.length === 1 ? "" : "es"} selected`}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter recipients by class">
                <button
                  type="button"
                  onClick={() => handleToggleClass("All")}
                  aria-pressed={selectedClasses.includes("All")}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    selectedClasses.includes("All")
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-muted"
                  }`}
                >
                  All Classes
                </button>
                {CLASS_OPTIONS.map((cls) => {
                  const isActive = !selectedClasses.includes("All") && selectedClasses.includes(cls);
                  return (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => handleToggleClass(cls)}
                      aria-pressed={isActive}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        isActive
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-foreground hover:bg-muted"
                      }`}
                    >
                      {cls}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground border-b border-border pb-2">
              <span className="tabular-nums">
                {selectedValidRecipients.length} selected · {filteredCandidates.length} matching
                {invalidCount > 0 ? ` · ${invalidCount} invalid phone skipped` : ""}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={selectAllVisible}
                  disabled={validFilteredCandidates.length === 0 || allValidSelected}
                >
                  Select All
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={deselectAllVisible}
                  disabled={selectedValidRecipients.length === 0}
                >
                  Deselect All
                </Button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border divide-y divide-border max-h-56">
              {filteredCandidates.length === 0 ? (
                <div className="p-6 text-center text-sm text-muted-foreground">
                  No applications match this Session, Class, and Status filter.
                </div>
              ) : (
                filteredCandidates.map((app) => {
                  const cleanedPhone = cleanPhoneNumber(app.mobile_no);
                  const isValid = Boolean(cleanedPhone);
                  const checked = isValid && selectedIds.has(app.id);
                  return (
                    <label
                      key={app.id}
                      className={`flex items-center gap-3 px-3 py-2.5 text-sm ${
                        isValid ? "cursor-pointer hover:bg-muted/50" : "opacity-60 cursor-not-allowed"
                      }`}
                    >
                      <Checkbox
                        checked={checked}
                        disabled={!isValid}
                        onCheckedChange={(value) => toggleOne(app.id, value === true)}
                        aria-label={`Select ${app.full_name}`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium truncate">{app.full_name}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          <span className="font-mono">{app.application_id}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{normalizeClass(app.desired_class) || app.desired_class}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{app.session || "—"}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{app.status}</span>
                        </p>
                      </div>
                      <span
                        className={`text-xs font-mono tabular-nums whitespace-nowrap shrink-0 ${
                          isValid ? "text-foreground" : "text-destructive"
                        }`}
                      >
                        {isValid ? cleanedPhone : "Invalid phone"}
                      </span>
                    </label>
                  );
                })
              )}
            </div>

            {previewMessage && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  Message preview {estimatedSeconds > 0 ? `· Est. wait: ~${estimatedSeconds}s (6s gap)` : "· Single message"}
                </p>
                <p className="rounded-lg bg-muted/60 p-2.5 text-xs text-foreground leading-relaxed whitespace-pre-wrap break-words">
                  {previewMessage}
                </p>
              </div>
            )}

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={selectedValidRecipients.length === 0 || !webhookConfigured || !activeTemplate.trim()}
                onClick={() => void handleStart()}
              >
                <Send className="mr-2 h-4 w-4" />
                Start Sending ({selectedValidRecipients.length})
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default BulkSmsDialog;
