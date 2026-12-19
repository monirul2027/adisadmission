import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const MACRODROID_TIMEOUT_MS = 10000;
const MAX_MESSAGE_LENGTH = 1000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const cleanPhoneNumber = (raw: unknown): string => {
  if (typeof raw !== "string") return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  return digits.length === 10 ? digits : "";
};

const isDisallowedHost = (hostname: string): boolean => {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "::" ||
    host === "::1"
  ) {
    return true;
  }

  // Block private, loopback, link-local, and metadata IPv4 literals
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }

  // Block unique-local, link-local, and mapped IPv6 addresses
  if (host.includes(":")) {
    if (
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("fe80") ||
      host.startsWith("::ffff:")
    ) {
      return true;
    }
  }

  return false;
};

const validateWebhookUrl = (rawUrl: string): URL | null => {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    if (isDisallowedHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return json({ ok: false, error: "Unauthorized" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey) {
      return json({ ok: false, fallback: true, error: "SMS service is not configured." }, 200);
    }

    const token = authHeader.slice("Bearer ".length).trim();
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    const callerId = userData?.user?.id;
    if (userError || !callerId) {
      return json({ ok: false, error: "Invalid or expired session." }, 401);
    }

    const adminClient = createClient(supabaseUrl, serviceKey);

    const { data: isAdmin, error: roleError } = await adminClient.rpc("has_role", {
      _user_id: callerId,
      _role: "admin",
    });
    if (roleError || !isAdmin) {
      return json({ ok: false, error: "Only an active Super Admin can send SMS." }, 403);
    }

    const { data: permission, error: permissionError } = await adminClient
      .from("admin_permissions")
      .select("is_active, is_super_admin")
      .eq("user_id", callerId)
      .maybeSingle();
    if (permissionError || !permission?.is_active || !permission.is_super_admin) {
      return json({ ok: false, error: "Only an active Super Admin can send SMS." }, 403);
    }

    const body = await req.json().catch(() => null);
    const cleanPhone = cleanPhoneNumber(body?.phone);
    if (!cleanPhone) {
      return json(
        { ok: false, fallback: true, error: "Invalid phone number. Expected a 10-digit mobile number." },
        200,
      );
    }

    const message = typeof body?.message === "string" ? body.message.trim() : "";
    if (!message) {
      return json({ ok: false, fallback: true, error: "SMS message cannot be empty." }, 200);
    }
    const safeMessage = message.slice(0, MAX_MESSAGE_LENGTH);

    const { data: settings, error: settingsError } = await adminClient
      .from("sms_settings")
      .select("webhook_url")
      .eq("id", 1)
      .maybeSingle();

    if (settingsError) {
      console.error("Failed to read sms_settings:", settingsError.message);
      return json(
        { ok: false, fallback: true, error: "Could not read SMS configuration from the database." },
        200,
      );
    }

    const rawWebhookUrl = typeof settings?.webhook_url === "string" ? settings.webhook_url.trim() : "";
    if (!rawWebhookUrl) {
      return json(
        { ok: false, fallback: true, error: "MacroDroid webhook URL is not configured yet." },
        200,
      );
    }

    const webhookUrl = validateWebhookUrl(rawWebhookUrl);
    if (!webhookUrl) {
      return json(
        { ok: false, fallback: true, error: "Saved webhook URL must be a valid public HTTPS URL." },
        200,
      );
    }

    webhookUrl.searchParams.set("phone", cleanPhone);
    webhookUrl.searchParams.set("msg", safeMessage);

    try {
      const response = await fetch(webhookUrl.toString(), {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(MACRODROID_TIMEOUT_MS),
      });

      if (response.ok) {
        return json({ ok: true, status: response.status }, 200);
      }

      return json(
        {
          ok: false,
          fallback: true,
          error: `MacroDroid responded with HTTP ${response.status}.`,
        },
        200,
      );
    } catch (fetchErr) {
      const isTimeout =
        fetchErr instanceof Error &&
        (fetchErr.name === "TimeoutError" || fetchErr.name === "AbortError");
      console.error("MacroDroid dispatch error:", fetchErr instanceof Error ? fetchErr.message : "unknown");
      return json(
        {
          ok: false,
          fallback: true,
          error: isTimeout
            ? "MacroDroid webhook timed out after 10 seconds."
            : "Could not reach MacroDroid webhook. Check if the SMS device is online.",
        },
        200,
      );
    }
  } catch (err) {
    console.error("send-macrodroid-sms unexpected error:", err instanceof Error ? err.message : "unknown");
    return json(
      { ok: false, fallback: true, error: "Unexpected error while sending SMS." },
      200,
    );
  }
});
