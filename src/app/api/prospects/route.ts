import { mailHost, sendInvitation } from "@/features/prospects/mail.mjs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  session,
  setSession,
  sameOrigin,
  ServiceError,
} from "@/lib/supabase/server";
import { supabaseConfig, applicationOrigin } from "@/lib/env.mjs";
import { canManageProspects, canProspect } from "@/features/core/domain";
import {
  contact,
  employer,
  manualContact,
} from "@/features/prospects/domain.mjs";
import { MAX_RECIPIENTS } from "@/features/prospects/recipients.mjs";

export const maxDuration = 60;
function required(name: string) {
  const value = process.env[name];
  if (!value) throw new ServiceError(503, "Configure " + name + " first.");
  return value;
}
async function read(url: string, init: RequestInit = {}) {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(
      url.startsWith("https://www.arbeitnow.com/") ? 30000 : 8000,
    ),
  });
  if (!response.ok) throw new Error("Provider unavailable");
  return response.json();
}
function dailyCap() {
  const cap = Number(process.env.INVITE_DAILY_CAP || 400);
  return Number.isInteger(cap) && cap > 0 ? cap : 400;
}
async function serviceRpc(name: string, body: unknown) {
  const key = required("SUPABASE_SERVICE_ROLE_KEY");
  return read(supabaseConfig().url + "/rest/v1/rpc/nc_" + name, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}
// Takes one use of the sender's daily allowance, or returns it when undo is set.
function invitationUse(subject: string, undo?: string) {
  return serviceRpc("use_feature", {
    subject,
    feature_id: "invitations",
    undo: undo ?? null,
  });
}
async function rpc(
  action: string,
  target?: string,
  items?: unknown[],
  actor: string | null = null,
) {
  return serviceRpc("prospects", {
    action,
    target,
    items,
    actor,
    daily_cap: dailyCap(),
  });
}
function airtableReady() {
  return Boolean(
    process.env.AIRTABLE_BASE_ID &&
    process.env.AIRTABLE_TABLE_ID &&
    process.env.AIRTABLE_TOKEN,
  );
}
function airtable(path: string) {
  const base = encodeURIComponent(required("AIRTABLE_BASE_ID")),
    table = encodeURIComponent(required("AIRTABLE_TABLE_ID"));
  return read("https://api.airtable.com/v0/" + base + "/" + table + path, {
    headers: { Authorization: "Bearer " + required("AIRTABLE_TOKEN") },
  });
}
async function sync() {
  const results = await Promise.allSettled([
    (async () => {
      const jobs = await read("https://www.arbeitnow.com/api/job-board-api");
      return (
        (await rpc(
          "import",
          undefined,
          jobs.data.slice(0, 500).map(employer).filter(Boolean),
        )) + " new employers"
      );
    })(),
    (async () => {
      if (!airtableReady()) return "";
      const rows: unknown[] = [];
      let offset = "";
      do {
        const query = new URLSearchParams({
          pageSize: "100",
          filterByFormula: "{Invite}=1",
        });
        if (offset) query.set("offset", offset);
        const page = await airtable("?" + query);
        rows.push(...page.records);
        offset = page.offset;
      } while (offset && rows.length < 500);
      const valid = rows.slice(0, 500).map(contact).filter(Boolean);
      return (
        (await rpc("import", undefined, valid)) +
        " new contacts, " +
        (rows.length - valid.length) +
        " invalid"
      );
    })(),
  ]);
  const message = results
    .map((r, i) =>
      r.status === "fulfilled"
        ? r.value
        : (i ? "Airtable" : "Arbeitnow") + " import failed",
    )
    .filter(Boolean)
    .join(" · ");
  return { message, failed: results.some((r) => r.status === "rejected") };
}
async function invite(id: string, actor: string | null, sender: string) {
  const from = required("INVITE_FROM"),
    password = required("INVITE_PASSWORD"),
    origin = applicationOrigin(required("APP_BASE_URL"));
  if (!mailHost(from))
    throw new ServiceError(
      503,
      "INVITE_FROM must be a netcozyconnect.com or netcozy.com address.",
    );
  const use = await invitationUse(sender);
  if (use === "limit")
    throw new ServiceError(
      429,
      "You have reached your daily invitation limit. Use credits to send more, or try again tomorrow.",
    );
  const row = await rpc("claim", id, undefined, actor).catch(async (e) => {
    await invitationUse(sender, use);
    throw e;
  });
  if (!row || row === "limit") await invitationUse(sender, use);
  if (row === "limit")
    throw new ServiceError(
      429,
      "The company-wide daily invitation limit is reached. Try again tomorrow. No credits were used.",
    );
  if (!row) throw new ServiceError(409, "This contact is no longer eligible.");
  let attempted = false;
  try {
    const current =
      row.source === "Manual"
        ? row
        : row.source === "Airtable"
          ? contact(await airtable("/" + encodeURIComponent(row.external_id)))
          : null;
    if (!current || current.email !== row.email)
      throw new ServiceError(
        409,
        "Invitation permission or address has changed.",
      );
    attempted = true;
    await sendInvitation({ from, password, to: current.email, origin });
    await rpc("sent", id, undefined, actor);
    return "Invitation accepted by the mail server.";
  } catch (error) {
    await rpc(attempted ? "review" : "release", id, undefined, actor);
    if (!attempted) await invitationUse(sender, use);
    if (error instanceof ServiceError) throw error;
    throw new ServiceError(
      502,
      attempted
        ? "Check the mailbox before retrying. Sending is locked."
        : "Unable to verify invitation permission.",
    );
  }
}
function failure(e: unknown) {
  return NextResponse.json(
    {
      message:
        e instanceof ServiceError
          ? e.message
          : "Prospect service unavailable. Check the migration and server configuration.",
    },
    { status: e instanceof ServiceError ? e.status : 503 },
  );
}
export async function GET(req: NextRequest) {
  if (
    !process.env.CRON_SECRET ||
    req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return new NextResponse(null, { status: 401 });
  try {
    required("SUPABASE_SERVICE_ROLE_KEY");
    const result = await sync();
    return NextResponse.json(result, { status: result.failed ? 502 : 200 });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: NextRequest) {
  try {
    sameOrigin(req);
    const s = await session(req);
    const roles = await s.client.table<{ role: string }>(
      "roles",
      "user_id=eq." + s.user.id,
    );
    const assigned = roles.map((r) => r.role),
      manager = canManageProspects(assigned);
    if (!canProspect(assigned))
      throw new ServiceError(403, "Admins, managers and sales team only.");
    // Sales reps work only with their own contacts; admins and managers see all.
    const actor = manager ? null : s.user.id;
    const body = z
      .discriminatedUnion("action", [
        z.object({ action: z.literal("add"), contact: manualContact }),
        z.object({
          action: z.literal("add-many"),
          contacts: z.array(manualContact).min(1).max(MAX_RECIPIENTS),
        }),
        z.object({ action: z.literal("invite"), id: z.uuid() }),
        z.object({ action: z.enum(["list", "sync"]) }),
      ])
      .safeParse(await req.json());
    if (!body.success) throw new ServiceError(400, "Invalid action.");
    required("SUPABASE_SERVICE_ROLE_KEY");
    const action = body.data;
    if (action.action === "sync" && !manager)
      throw new ServiceError(403, "Only admins and managers can sync sources.");
    const message =
      action.action === "add"
        ? (await rpc("import", undefined, [action.contact], actor))
          ? "Contact saved. No email sent."
          : manager
            ? "Contact already exists, is registered or the 500 manual contact limit was reached."
            : "Contact already exists, is registered or your limit of 500 contacts per 7 days was reached."
        : action.action === "add-many"
          ? (await rpc("import", undefined, action.contacts, actor)) +
            " new contacts saved. No email sent."
          : action.action === "sync"
            ? (await sync()).message
            : action.action === "invite"
              ? await invite(action.id, actor, s.user.id)
              : "";
    const response = NextResponse.json({
      rows: await rpc("list", undefined, undefined, actor),
      message,
      mailReady: Boolean(
        process.env.INVITE_PASSWORD &&
        mailHost(process.env.INVITE_FROM) &&
        process.env.APP_BASE_URL,
      ),
      airtableReady: airtableReady(),
    });
    if (s.tokens) setSession(response, s.tokens);
    return response;
  } catch (e) {
    return failure(e);
  }
}
