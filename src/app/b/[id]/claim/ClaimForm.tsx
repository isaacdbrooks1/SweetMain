"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { sendClaim, type ClaimState } from "./actions";

export default function ClaimForm({ id, name, roles, startWithRemove }: {
  id: string;
  name: string;
  roles: string[];
  startWithRemove: boolean;
}) {
  const [state, action, pending] = useActionState<ClaimState, FormData>(sendClaim, {});
  const [kind, setKind] = useState(startWithRemove ? "remove" : "claim");

  if (state.sent) {
    return (
      <div role="status" className="flex items-start gap-3 rounded-md border border-brand/30 bg-brand-soft p-5">
        <CheckCircle2 className="mt-0.5 shrink-0 text-brand" size={22} />
        <div>
          <p className="font-bold">Thanks, we got your request.</p>
          <p className="mt-1 text-muted">
            {state.sent === "claim"
              ? "We check every claim by hand, usually within a day or two. Once it's approved, we'll email you a private link to edit your listing."
              : "We'll take the listing down within a day or two and email you when it's done."}
          </p>
          <Link href={`/b/${id}`} className="mt-3 inline-block font-bold text-brand hover:underline">
            Back to the listing
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="id" value={id} />
      {/* Hidden from people; catches bots that fill in every field. */}
      <div aria-hidden className="absolute left-[-9999px]">
        <label>Company <input name="company" tabIndex={-1} autoComplete="off" /></label>
      </div>

      <fieldset>
        <legend className="label">What would you like to do?</legend>
        <div className="mt-2 space-y-2">
          {[
            { value: "claim", label: `Claim ${name} so I can update it`, hint: "Free. Add your photos, hours, story and links." },
            { value: "remove", label: "Remove this listing from Sweet Main", hint: "We'll take it down and won't add it again." },
          ].map((o) => (
            <label key={o.value} className="flex cursor-pointer items-start gap-3 rounded-md border border-line px-4 py-3 hover:border-ink has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
              <input
                type="radio"
                name="kind"
                value={o.value}
                checked={kind === o.value}
                onChange={() => setKind(o.value)}
                className="mt-1 h-4 w-4 accent-brand"
              />
              <span>
                <span className="block font-bold">{o.label}</span>
                <span className="block text-[15px] text-muted">{o.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="name" className="label">Your name</label>
          <input id="name" name="name" autoComplete="name" required maxLength={80} className="field" />
        </div>
        <div>
          <label htmlFor="role" className="label">Your role</label>
          <select id="role" name="role" className="field">
            {roles.map((r) => <option key={r}>{r}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="email" className="label">Your email</label>
        <input id="email" name="email" type="email" autoComplete="email" required className="field" />
        <p className="hint">
          {kind === "claim"
            ? "We'll send your private edit link here. An email at your business's own web address helps us approve it faster."
            : "We'll let you know here when it's done."}
        </p>
      </div>
      <div>
        <label htmlFor="message" className="label">
          Anything that helps us check? <span className="font-normal text-muted">(optional)</span>
        </label>
        <textarea
          id="message"
          name="message"
          rows={3}
          maxLength={1000}
          placeholder={kind === "claim" ? "For example, a phone number we can call you back on at the business." : ""}
          className="field"
        />
      </div>

      {state.error && <p className="font-bold text-danger">{state.error}</p>}

      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? "Sending…" : kind === "claim" ? "Send claim request" : "Ask us to remove it"}
        </button>
        <Link href={`/b/${id}`} className="font-bold text-muted hover:text-ink">Cancel</Link>
      </div>
    </form>
  );
}
