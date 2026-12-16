// Owners claiming a listing Sweet Main added, or asking for it to be removed.
// Every request is checked by hand on the admin page. Table: supabase/007_claims.sql.
import "server-only";
import { supabase } from "./supabase";
import { deleteListing } from "./moderation";
import { sendEditLink } from "./editLinks";
import { emailConfigured, emailHtml, sendEmail } from "./email";

export type ClaimKind = "claim" | "remove";
export const CLAIM_ROLES = ["Owner", "Manager", "Someone else who works there"];

export type ClaimRequest = {
  id: number;
  createdAt: string;
  businessId: string;
  businessName: string;
  businessWebsite?: string;
  businessPhone?: string;
  kind: ClaimKind;
  name: string;
  email: string;
  role: string;
  message: string;
};

export async function addClaimRequest(r: {
  businessId: string;
  kind: ClaimKind;
  name: string;
  email: string;
  role: string;
  message: string;
}): Promise<"ok" | "too-many"> {
  // Limits: 3 requests a day from one email, 5 a day for any one listing.
  const dayAgo = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [fromEmail, forListing] = await Promise.all([
    supabase.from("claim_requests").select("id", { count: "exact", head: true }).ilike("email", r.email.replace(/[%_]/g, "")).gte("created_at", dayAgo),
    supabase.from("claim_requests").select("id", { count: "exact", head: true }).eq("business_id", r.businessId).gte("created_at", dayAgo),
  ]);
  if ((fromEmail.count ?? 0) >= 3 || (forListing.count ?? 0) >= 5) return "too-many";

  const { error } = await supabase.from("claim_requests").insert({
    business_id: r.businessId,
    kind: r.kind,
    name: r.name,
    email: r.email,
    role: r.role,
    message: r.message,
  });
  if (error) throw new Error(`Couldn't save the request: ${error.message}`);
  return "ok";
}

export async function listOpenClaims(): Promise<ClaimRequest[]> {
  const { data, error } = await supabase
    .from("claim_requests")
    .select("id, created_at, business_id, kind, name, email, role, message, businesses (name, links, phone)")
    .eq("status", "open")
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Couldn't load requests: ${error.message}`);
  type Row = {
    id: number;
    created_at: string;
    business_id: string;
    kind: ClaimKind;
    name: string;
    email: string;
    role: string;
    message: string;
    businesses: { name: string; links: { website?: string } | null; phone: string | null } | null;
  };
  return (data as unknown as Row[]).map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    businessId: r.business_id,
    businessName: r.businesses?.name ?? "(deleted listing)",
    businessWebsite: r.businesses?.links?.website,
    businessPhone: r.businesses?.phone ?? undefined,
    kind: r.kind,
    name: r.name,
    email: r.email,
    role: r.role,
    message: r.message,
  }));
}

async function getRequest(id: number) {
  const { data } = await supabase
    .from("claim_requests")
    .select("id, business_id, kind, name, email, status, businesses (name)")
    .eq("id", id)
    .maybeSingle();
  return data as unknown as
    | { id: number; business_id: string; kind: ClaimKind; name: string; email: string; status: string; businesses: { name: string } | null }
    | null;
}

// Claim: the listing becomes theirs and they get a private edit link.
// Remove: the listing is deleted and they get a short note saying so.
export async function approveClaim(id: number): Promise<void> {
  const r = await getRequest(id);
  if (!r || r.status !== "open") return;

  if (r.kind === "claim") {
    const { error } = await supabase
      .from("businesses")
      .update({ owner_email: r.email, claimed: true })
      .eq("id", r.business_id);
    if (error) throw new Error(`Couldn't hand over the listing: ${error.message}`);
    await supabase.from("claim_requests").update({ status: "approved" }).eq("id", id);
    // Anyone else asking about the same listing is now moot.
    await supabase.from("claim_requests").update({ status: "rejected" }).eq("business_id", r.business_id).eq("status", "open");
    await sendEditLink(r.business_id, "claimed");
    return;
  }

  const name = r.businesses?.name ?? "your business";
  await supabase.from("claim_requests").update({ status: "approved" }).eq("id", id);
  await deleteListing(r.business_id);
  if (emailConfigured()) {
    const paragraphs = [
      `Hi ${r.name},`,
      `As you asked, we've removed the listing for ${name} from Sweet Main. Sorry for any trouble.`,
      "If you ever change your mind, you can add your business yourself for free at sweetmain.com.",
    ];
    await sendEmail({
      to: r.email,
      subject: `${name} has been removed from Sweet Main`,
      text: paragraphs.join("\n\n"),
      html: emailHtml(paragraphs),
    }).catch((e) => console.error("removal email failed", e));
  }
}

export async function rejectClaim(id: number): Promise<void> {
  const { error } = await supabase.from("claim_requests").update({ status: "rejected" }).eq("id", id).eq("status", "open");
  if (error) throw new Error(`Couldn't update the request: ${error.message}`);
}
