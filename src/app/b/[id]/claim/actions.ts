"use server";

import { getBusiness } from "@/lib/businesses";
import { addClaimRequest, CLAIM_ROLES, type ClaimKind } from "@/lib/claims";
import { notifyAdmin, siteUrl } from "@/lib/email";

export type ClaimState = { sent?: ClaimKind; error?: string };

export async function sendClaim(_prev: ClaimState, formData: FormData): Promise<ClaimState> {
  // Bots fill in every field; people never see this one.
  if (String(formData.get("company") ?? "")) return { sent: "claim" };
  const get = (k: string) => String(formData.get(k) ?? "").trim();
  const id = get("id");
  const kind: ClaimKind = get("kind") === "remove" ? "remove" : "claim";
  const name = get("name");
  const email = get("email");
  const role = CLAIM_ROLES.includes(get("role")) ? get("role") : CLAIM_ROLES[0];
  const message = get("message");

  if (!name || name.length > 80) return { error: "Please enter your name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Please enter a valid email so we can reach you." };
  if (message.length > 1000) return { error: "Please keep your note under 1,000 characters." };
  const b = await getBusiness(id);
  if (!b) return { error: "That listing no longer exists." };
  if (b.claimed) return { error: "This listing is already managed by its owner." };

  const result = await addClaimRequest({ businessId: id, kind, name, email, role, message });
  if (result === "too-many") return { error: "We've had several requests about this already today. Please try again tomorrow." };

  await notifyAdmin(
    kind === "claim" ? `Claim request: ${b.name}` : `Removal request: ${b.name}`,
    [
      kind === "claim"
        ? `${name} (${role}) says ${b.name} is their business and wants to manage the listing.`
        : `${name} (${role}) wants the listing for ${b.name} removed.`,
      `Their email: ${email}`,
      ...(message ? [message] : []),
      "Approve or reject it on the admin page.",
    ],
    { label: "Open the admin page", url: `${await siteUrl()}/admin` },
  );
  return { sent: kind };
}
