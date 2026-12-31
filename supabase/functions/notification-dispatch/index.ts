// notification-dispatch
// ---------------------------------------------------------------------------
// Processes the notification_events outbox and performs scheduled voucher
// maintenance. Called by Supabase Cron (pg_cron + pg_net) or any scheduler
// that can POST with the service role key or x-dispatch-secret header.
//
// It is idempotent and safe to run as often as every minute:
//   1. expire vouchers past expires_at
//   2. enqueue "expiring soon" reminders (default 3 days ahead)
//   3. claim PENDING notification events (max 3 attempts)
//   4. deliver each one to every ACTIVE web-push subscription of the customer
//   5. mark SENT / FAILED, drop subscriptions the push service reports gone
//
// Delivery is asynchronous with respect to stamp issuance: issue_stamp only
// inserts an outbox row inside its transaction, so a push failure here can
// never roll back or delay a customer's stamp.

import { createClient } from "npm:@supabase/supabase-js@2.47.10";
import webpush from "npm:web-push@3.6.7";
import { corsHeaders, env, json, safeEqual } from "../_shared/http.ts";

const MAX_ATTEMPTS = 3;
const BATCH_SIZE = 100;

type NotificationEvent = {
  id: string;
  customer_id: string;
  event_type: string;
  title: string;
  body: string;
  url: string | null;
  attempts: number;
};

type PushSubscriptionRow = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST" && req.method !== "GET") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");
  const authHeader = req.headers.get("authorization") ?? "";
  const cronSecret = Deno.env.get("DISPATCH_CRON_SECRET");
  const providedSecret = req.headers.get("x-dispatch-secret") ?? "";

  // Accept either the service role bearer token (Supabase Cron) or the
  // optional shared secret.
  const authorized =
    safeEqual(authHeader.replace(/^Bearer\s+/i, ""), serviceKey) ||
    (!!cronSecret && safeEqual(providedSecret, cronSecret));
  if (!authorized) return json({ error: "UNAUTHORIZED" }, 401);

  const supabase = createClient(env("SUPABASE_URL"), serviceKey, {
    auth: { persistSession: false },
  });

  webpush.setVapidDetails(
    env("VAPID_SUBJECT"),
    env("VAPID_PUBLIC_KEY"),
    env("VAPID_PRIVATE_KEY"),
  );

  const summary = {
    expired: 0,
    reminders: 0,
    processed: 0,
    sent: 0,
    failed: 0,
    skipped: 0,
    subscriptions_removed: 0,
  };

  try {
    const { data: expired, error: expireErr } = await supabase.rpc("expire_vouchers");
    if (expireErr) throw new Error(`expire_vouchers: ${expireErr.message}`);
    summary.expired = Number(expired ?? 0);

    const { data: reminders, error: reminderErr } = await supabase.rpc(
      "enqueue_voucher_expiry_reminders",
      { p_days: 3 },
    );
    if (reminderErr) throw new Error(`enqueue_voucher_expiry_reminders: ${reminderErr.message}`);
    summary.reminders = Number(reminders ?? 0);
  } catch (err) {
    return json({ error: "MAINTENANCE_FAILED", detail: String(err) }, 500);
  }

  // Claim a batch of PENDING events. We read then update-by-id so a racing
  // dispatcher cannot double-send: the update filters on status = 'PENDING'.
  const { data: events, error: eventsErr } = await supabase
    .from("notification_events")
    .select("id, customer_id, event_type, title, body, url, attempts")
    .eq("status", "PENDING")
    .lt("attempts", MAX_ATTEMPTS)
    .order("created_at", { ascending: true })
    .limit(BATCH_SIZE);

  if (eventsErr) return json({ error: "EVENTS_READ_FAILED", detail: eventsErr.message }, 500);

  for (const event of (events ?? []) as NotificationEvent[]) {
    const claim = await supabase
      .from("notification_events")
      .update({ attempts: event.attempts + 1 })
      .eq("id", event.id)
      .eq("status", "PENDING")
      .eq("attempts", event.attempts)
      .select("id")
      .maybeSingle();

    if (!claim.data) continue; // another worker claimed it
    summary.processed += 1;

    const { data: subs } = await supabase
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("customer_id", event.customer_id)
      .eq("status", "ACTIVE");

    const subscriptions = (subs ?? []) as PushSubscriptionRow[];
    if (subscriptions.length === 0) {
      await supabase
        .from("notification_events")
        .update({ status: "SKIPPED", processed_at: new Date().toISOString(), last_error: "NO_SUBSCRIPTION" })
        .eq("id", event.id);
      summary.skipped += 1;
      continue;
    }

    const payload = JSON.stringify({
      title: event.title,
      body: event.body,
      url: event.url ?? "/customer/dashboard",
      event_type: event.event_type,
      event_id: event.id,
    });

    let delivered = 0;
    let lastError: string | null = null;

    for (const sub of subscriptions) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { TTL: 86400, urgency: "normal" },
        );
        delivered += 1;
        await supabase
          .from("push_subscriptions")
          .update({ last_used_at: new Date().toISOString() })
          .eq("id", sub.id);
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await supabase.from("push_subscriptions").update({ status: "EXPIRED" }).eq("id", sub.id);
          summary.subscriptions_removed += 1;
        } else {
          lastError = `${status ?? "ERR"}: ${(err as Error).message}`.slice(0, 500);
        }
      }
    }

    if (delivered > 0) {
      await supabase
        .from("notification_events")
        .update({ status: "SENT", processed_at: new Date().toISOString(), last_error: null })
        .eq("id", event.id);
      summary.sent += 1;
    } else if (event.attempts + 1 >= MAX_ATTEMPTS) {
      await supabase
        .from("notification_events")
        .update({ status: "FAILED", processed_at: new Date().toISOString(), last_error: lastError })
        .eq("id", event.id);
      summary.failed += 1;
    } else {
      // Leave PENDING so the next run retries; attempts already incremented.
      await supabase.from("notification_events").update({ last_error: lastError }).eq("id", event.id);
      summary.failed += 1;
    }
  }

  return json({ ok: true, summary });
});
