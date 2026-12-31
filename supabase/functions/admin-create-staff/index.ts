// admin-create-staff
// ---------------------------------------------------------------------------
// Creates a staff account. Only an active super_admin may call it.
//
// The caller authenticates with their normal user JWT (Authorization: Bearer
// <access_token>). We verify that JWT, confirm the caller is a super_admin in
// public.users, then use the service role key (server-side only) to:
//   1. create the Supabase auth user with a confirmed email + initial password
//   2. insert the public.users row (role, status)
//   3. attach branch assignments
//   4. write an audit log entry
//
// Body: { full_name, email, password, role: 'manager'|'cashier'|'super_admin',
//         branch_ids?: string[] }

import { createClient } from "npm:@supabase/supabase-js@2.47.10";
import { corsHeaders, env, json } from "../_shared/http.ts";

const ROLES = ["super_admin", "manager", "cashier"];

type Body = {
  full_name?: string;
  email?: string;
  password?: string;
  role?: string;
  branch_ids?: string[];
};

function validEmail(e: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "INVALID_JSON" }, 400);
  }

  const fullName = (body.full_name ?? "").trim();
  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  const role = body.role ?? "";
  const branchIds = Array.isArray(body.branch_ids) ? body.branch_ids : [];

  if (fullName.length < 2) return json({ error: "FULL_NAME_REQUIRED" }, 400);
  if (!validEmail(email)) return json({ error: "EMAIL_INVALID" }, 400);
  if (password.length < 10) return json({ error: "PASSWORD_TOO_SHORT" }, 400);
  if (!ROLES.includes(role)) return json({ error: "ROLE_INVALID" }, 400);

  const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "NOT_AUTHENTICATED" }, 401);

  const admin = createClient(env("SUPABASE_URL"), serviceKey, {
    auth: { persistSession: false },
  });

  // 1. Verify caller identity from the JWT
  const { data: caller, error: callerErr } = await admin.auth.getUser(token);
  if (callerErr || !caller.user) return json({ error: "NOT_AUTHENTICATED" }, 401);

  const { data: staffRow } = await admin
    .from("users")
    .select("id, role, status, full_name")
    .eq("auth_user_id", caller.user.id)
    .maybeSingle();

  if (!staffRow || staffRow.status !== "ACTIVE" || staffRow.role !== "super_admin") {
    return json({ error: "ROLE_NOT_ALLOWED" }, 403);
  }

  // 2. Validate branch ids exist and are active
  if (branchIds.length > 0) {
    const { data: branches, error: branchErr } = await admin
      .from("branches")
      .select("id")
      .in("id", branchIds)
      .eq("status", "ACTIVE");
    if (branchErr) return json({ error: "BRANCH_LOOKUP_FAILED", detail: branchErr.message }, 500);
    if ((branches ?? []).length !== branchIds.length) {
      return json({ error: "BRANCH_NOT_FOUND" }, 400);
    }
  }

  // 3. Create the auth user
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, staff: true },
  });
  if (createErr || !created.user) {
    const msg = createErr?.message ?? "AUTH_CREATE_FAILED";
    const code = /already/i.test(msg) ? "EMAIL_ALREADY_IN_USE" : "AUTH_CREATE_FAILED";
    return json({ error: code, detail: msg }, 400);
  }

  // 4. Insert staff profile
  const { data: inserted, error: insertErr } = await admin
    .from("users")
    .insert({
      auth_user_id: created.user.id,
      full_name: fullName,
      email,
      role,
      status: "ACTIVE",
    })
    .select("id")
    .single();

  if (insertErr || !inserted) {
    // Roll back the auth user so the email is not left orphaned
    await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
    const code = /duplicate|unique/i.test(insertErr?.message ?? "")
      ? "EMAIL_ALREADY_IN_USE"
      : "STAFF_CREATE_FAILED";
    return json({ error: code, detail: insertErr?.message }, 400);
  }

  // 5. Branch assignments
  if (branchIds.length > 0) {
    const rows = branchIds.map((branch_id) => ({ user_id: inserted.id, branch_id }));
    const { error: ubErr } = await admin.from("user_branches").insert(rows);
    if (ubErr) {
      await admin.from("users").delete().eq("id", inserted.id);
      await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
      return json({ error: "BRANCH_ASSIGN_FAILED", detail: ubErr.message }, 500);
    }
  }

  // 6. Audit
  await admin.from("audit_logs").insert({
    actor_type: "staff",
    actor_user_id: staffRow.id,
    action: "STAFF_CREATED",
    entity_type: "user",
    entity_id: inserted.id,
    details: { email, role, full_name: fullName, branch_ids: branchIds },
  });

  return json({
    ok: true,
    staff: { id: inserted.id, full_name: fullName, email, role, branch_ids: branchIds },
  });
});
