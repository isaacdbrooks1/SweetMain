import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBusiness } from "@/lib/businesses";
import { CLAIM_ROLES } from "@/lib/claims";
import ClaimForm from "./ClaimForm";

export const metadata: Metadata = { title: "Claim a listing · Sweet Main", robots: { index: false } };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ remove?: string }> };

export default async function ClaimPage({ params, searchParams }: Props) {
  const [{ id }, { remove }] = await Promise.all([params, searchParams]);
  const b = await getBusiness(id);
  if (!b) notFound();

  return (
    <main className="mx-auto max-w-xl px-4 pt-10">
      <h1 className="text-center text-[34px] font-extrabold leading-tight tracking-[-0.01em]">{b.name}</h1>
      {b.claimed ? (
        <p className="mt-3 text-center text-muted">
          This listing is already managed by its owner. If something on it is wrong,{" "}
          <Link href={`/b/${b.id}/report`} className="font-bold text-ink underline">report it</Link>.
        </p>
      ) : (
        <>
          <p className="mt-2 text-center text-muted">
            Sweet Main added this listing from public information. If it&apos;s your business, you
            can claim it for free, or ask us to take it down.
          </p>
          <div className="mt-8">
            <ClaimForm id={b.id} name={b.name} roles={CLAIM_ROLES} startWithRemove={remove === "1"} />
          </div>
        </>
      )}
    </main>
  );
}
