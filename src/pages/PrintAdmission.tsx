import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Loader2, ArrowLeft } from "lucide-react";
import { getSignedUrl, checkUserRole, normalizeClass } from "@/lib/supabase-helpers";
import { toast } from "@/hooks/use-toast";
import { formatISODate } from "@/lib/date-entry";

const waitForImages = (container: HTMLElement): Promise<void> => {
  const imgs = Array.from(container.querySelectorAll("img"));
  const promises = imgs.map(img => {
    if (img.complete) return Promise.resolve();
    return new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve();
    });
  });
  return Promise.all(promises).then(() => {});
};

const PrintAdmission = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const viewOnly = searchParams.get("view") === "true";
  const [app, setApp] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [signedUrls, setSignedUrls] = useState<Record<string, string | null>>({});
  const [signatures, setSignatures] = useState<{ head_master: string | null }>({ head_master: null });
  const navigate = useNavigate();

  useEffect(() => {
    const fetchData = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { navigate("/student/login"); return; }

      const [appRes, settingsRes] = await Promise.all([
        supabase.from("applications").select("*").eq("id", id).single(),
        supabase.from("form_settings").select("*").eq("setting_key", "signature_images").single(),
      ]);

      // Authorization: only owner or admin can view
      if (appRes.data) {
        const role = await checkUserRole(session.user.id);
        if (role !== "admin" && appRes.data.user_id !== session.user.id) {
          toast({ title: "Access Denied", description: "You don't have permission to view this application.", variant: "destructive" });
          navigate("/student/dashboard");
          return;
        }
      }

      setApp(appRes.data);
      if (appRes.data) {
        const [photoUrl, aadharUrl, birthUrl, sigUrl] = await Promise.all([
          getSignedUrl("student-photos", appRes.data.photo_url),
          getSignedUrl("student-documents", appRes.data.aadhar_doc_url),
          getSignedUrl("student-documents", appRes.data.birth_cert_url),
          getSignedUrl("student-documents", appRes.data.guardian_signature_url),
        ]);
        setSignedUrls({ photo: photoUrl, aadhar: aadharUrl, birth: birthUrl, signature: sigUrl });

        // Only Head Teacher sign on Admission Form (NOT Exam Controller)
        if (appRes.data.status === "Approved" && settingsRes.data) {
          const sigVal = settingsRes.data.setting_value as any;
          const hmUrl = await getSignedUrl("signature-uploads", sigVal?.head_master);
          setSignatures({ head_master: hmUrl });
        }
      }
      setLoading(false);
    };
    fetchData();
  }, [id]);

  // Print after images load
  useEffect(() => {
    if (!loading && app && !viewOnly) {
      const container = document.getElementById("print-content");
      if (container) {
        waitForImages(container).then(() => {
          setTimeout(() => window.print(), 200);
        });
      }
    }
  }, [loading, app, viewOnly]);

  if (loading) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (!app) return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Application not found.</div>;

  const addr = (prefix: string) =>
    [app[`${prefix}_vill`], app[`${prefix}_po`], app[`${prefix}_ps`], app[`${prefix}_dist`], app[`${prefix}_pin`], app[`${prefix}_state`]].filter(Boolean).join(", ");

  return (
    <>
      <div className="print:hidden p-4">
        <Button variant="outline" size="sm" onClick={() => navigate(-1)}>
          <ArrowLeft className="mr-1 h-4 w-4" /> Back
        </Button>
      </div>

      <div id="print-content">
        <div className="print-page w-[210mm] min-h-[297mm] mx-auto p-[10mm] text-[11px] leading-tight font-sans box-border">
          <div className="text-center border-b-2 border-black pb-2 mb-3">
            <div className="flex items-center justify-center gap-3">
              <img src="/lovable-uploads/b3369ca5-553a-4c65-961b-27d4deb3ca86.jpg" alt="Logo" className="h-14 w-14 rounded-full" />
              <div>
                <h1 className="text-2xl font-bold">Alor Disha Islamic School</h1>
                <p className="text-[9px]">Dakshin Krishnanagar, Malancha-Antardwipa Road, Dhuliyan, Murshidabad, 742202</p>
                <p className="text-[9px]">Mob: 9933624600 / 8016238853 / 78725 96349 / 7586985349</p>
              </div>
            </div>
            <p className="font-bold mt-1 text-sm">APPLICATION FORM FOR ADMISSION</p>
            <p className="text-[9px]">Application ID: {app.application_id} | Session: {app.session || "—"} | Admission Date: {formatISODate(app.admission_date)}</p>
          </div>

          <div className="flex gap-3 mb-3">
            <div className="flex-1">
              <PrintTable rows={[
                ["Full Name", app.full_name],
                ["Father's Name", app.father_name],
            ["Class Applied", normalizeClass(app.desired_class) || app.desired_class],
                ["Date of Birth", app.date_of_birth],
                ["Sex", app.sex],
                ["Religion", app.religion],
                ["Nationality", "INDIAN"],
                ["Admission Date", formatISODate(app.admission_date)],
              ]} />
            </div>
            <div className="w-[25mm] h-[30mm] border border-black flex-shrink-0">
              {signedUrls.photo && <img src={signedUrls.photo} alt="Photo" className="w-full h-full object-cover" />}
            </div>
          </div>

          <PrintTable rows={[
            ["Aadhar No", app.aadhar_no || "—"],
            ["Health Issue", app.health_issue || "None"],
            ["Name in Bengali", app.name_bengali || "—"],
            ["Form Filled in by", app.form_filled_by || "—"],
          ]} />

          <h3 className="font-bold mt-3 mb-1 text-xs border-b border-black">PARENTS / GUARDIAN INFORMATION</h3>
          <PrintTable rows={[
            ["Father's Occupation", app.father_occupation || "—"],
            ["Father's Qualification", app.father_qualification || "—"],
            ["Mother's Name", app.mother_name],
            ["Mother's Occupation", app.mother_occupation || "—"],
            ["Mother's Qualification", app.mother_qualification || "—"],
            ["Guardian Name", app.guardian_name || "—"],
            ["Relation", app.guardian_relation || "—"],
          ]} />

          <h3 className="font-bold mt-3 mb-1 text-xs border-b border-black">CONTACT & ADDRESS</h3>
          <PrintTable rows={[
            ["Present Address", addr("present") || "—"],
            ["Permanent Address", addr("permanent") || "—"],
            ["Landmark", app.landmark || "—"],
            ["Phone No", app.mobile_no],
            ["WhatsApp No", app.whatsapp_no || "—"],
          ]} />

          <h3 className="font-bold mt-3 mb-1 text-xs border-b border-black">FEES</h3>
          <PrintTable rows={[
            ["Last Attended Class", app.last_attended_class || "—"],
            ["Last Institution", app.last_institution || "—"],
            ["Monthly Fees", app.monthly_fees ? `₹${app.monthly_fees}` : "—"],
            ["Admission Fee", app.admission_fee ? `₹${app.admission_fee}` : "—"],
          ]} />

          <div className="flex justify-between mt-8 pt-4">
            <div className="text-center">
              {signedUrls.signature && <img src={signedUrls.signature} alt="Guardian Signature" className="h-10 mx-auto mb-1 object-contain" />}
              <div className="border-t border-black w-32 mx-auto mb-1"></div>
              <p className="text-[9px]">Guardian's Signature</p>
            </div>
            <div className="text-center">
              {signatures.head_master && <img src={signatures.head_master} alt="Head Master Sign" className="h-10 mx-auto mb-1 object-contain" />}
              <div className="border-t border-black w-32 mx-auto mb-1"></div>
              <p className="text-[9px]">Sign of Head Teacher (with seal)</p>
            </div>
          </div>
        </div>

        {signedUrls.aadhar && <DocumentAppendix title={`Aadhar Card — ${app.full_name}`} url={signedUrls.aadhar} />}
        {signedUrls.birth && <DocumentAppendix title={`Birth Certificate — ${app.full_name}`} url={signedUrls.birth} />}
        {signedUrls.signature && (
          <div className="print-page w-[210mm] min-h-[297mm] mx-auto p-[10mm] flex flex-col box-border" style={{ pageBreakBefore: "always" }}>
            <h2 className="text-sm font-bold text-center border-b pb-2 mb-3">Guardian Signature — {app.full_name}</h2>
            <div className="flex-1 w-full flex items-center justify-center"><img src={signedUrls.signature} alt="Guardian Signature" className="print-document-img w-full h-auto max-h-[260mm] object-contain mx-auto block" /></div>
          </div>
        )}
      </div>
    </>
  );
};

const PrintTable = ({ rows }: { rows: [string, string][] }) => (
  <table className="w-full border-collapse">
    <tbody>
      {rows.map(([label, value], i) => (
        <tr key={i} className="border border-black">
          <td className="border border-black px-2 py-1 font-semibold w-[35%] bg-gray-100 print:bg-gray-100">{label}</td>
          <td className="border border-black px-2 py-1">{value}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

const DocumentAppendix = ({ title, url }: { title: string; url: string }) => {
  const isPdf = url.split("?")[0].toLowerCase().endsWith(".pdf");
  return <div className="print-page w-[210mm] min-h-[297mm] mx-auto p-[10mm] flex flex-col box-border" style={{ pageBreakBefore: "always" }}><h2 className="text-sm font-bold text-center border-b pb-2 mb-3">{title}</h2><div className="flex-1 w-full flex items-center justify-center">{isPdf ? <object data={url} type="application/pdf" className="h-[260mm] w-full"><div className="text-center text-sm"><p>This PDF cannot be previewed in this browser.</p><a className="mt-3 inline-block underline print:hidden" href={url} target="_blank" rel="noreferrer">Open or download the document</a><p className="mt-3 hidden print:block">Attached PDF: open the original document from the application record if it is not included by the browser print dialog.</p></div></object> : <img src={url} alt={title} className="print-document-img w-full h-auto max-h-[260mm] object-contain mx-auto block" />}</div></div>;
};

export default PrintAdmission;
