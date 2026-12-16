import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, CheckCircle2, ChevronRight, Flag, Globe, MapPin, MessageSquare, Navigation, Pencil, Phone, Printer, ShoppingBag, Star } from "lucide-react";
import { getBusiness } from "@/lib/businesses";
import { imageUrl } from "@/lib/images";
import { PhotoPlaceholder, placeLabel } from "@/components/BusinessCard";
import ShareButtons from "@/components/ShareButtons";
import InvestorMessage from "@/components/InvestorMessage";
import { emailConfigured } from "@/lib/email";
import { hasTown, townSlug } from "@/lib/towns";
import { DAYS, formatRange, hasHours, openStatus } from "@/lib/hours";
import { formatPhone, telLink } from "@/lib/phone";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ new?: string; updated?: string }>;
};

const LINKS: { key: "website" | "etsy" | "instagram" | "facebook" | "tiktok" | "google"; label: string }[] = [
  { key: "website", label: "Website" },
  { key: "etsy", label: "Etsy shop" },
  { key: "instagram", label: "Instagram" },
  { key: "facebook", label: "Facebook" },
  { key: "tiktok", label: "TikTok" },
  { key: "google", label: "Reviews on Google" },
];

// Names a link by its site, e.g. "YouTube"; unknown sites show their address.
const SITE_NAMES: [RegExp, string][] = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"],
  [/(^|\.)pinterest\.[a-z.]+$/, "Pinterest"],
  [/(^|\.)(x\.com|twitter\.com)$/, "X"],
  [/(^|\.)linkedin\.com$/, "LinkedIn"],
  [/(^|\.)threads\.(net|com)$/, "Threads"],
  [/(^|\.)bsky\.app$/, "Bluesky"],
  [/(^|\.)snapchat\.com$/, "Snapchat"],
  [/(^|\.)linktr\.ee$/, "Linktree"],
  [/(^|\.)spotify\.com$/, "Spotify"],
  [/(^|\.)yelp\.com$/, "Yelp"],
];
function linkName(url: string): string {
  const host = new URL(url).hostname.replace(/^www\./, "");
  return SITE_NAMES.find(([re]) => re.test(host))?.[1] ?? host;
}

// Shows the link's address without "https://www." so people can see where it goes.
function shortUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

// Opens Google Maps (the app on phones) searching for the business at its address,
// which often lands on the business's own Google listing.
function directionsUrl(b: { name: string; address?: string; city: string; state: string; zip: string }): string {
  const query = `${b.name}, ${b.address}, ${b.city}, ${b.state} ${b.zip}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const b = await getBusiness((await params).id);
  if (!b) return { title: "Not found · Sweet Main" };
  const where = b.onlineOnly ? "online" : `in ${placeLabel(b)}`;
  return {
    title: `${b.name} · Sweet Main`,
    description: b.tagline,
    // Shared links show the business's cover photo when it has one.
    openGraph: {
      title: `${b.name}: ${b.category} ${where}`,
      description: b.tagline,
      url: `/b/${b.id}`,
      // No photo yet: fall back to the general Sweet Main card.
      images: [{ url: b.photos[0] ? imageUrl(b.photos[0]) : "/opengraph-image" }],
    },
  };
}

export default async function BusinessPage({ params, searchParams }: Props) {
  const [{ id }, { new: isNew, updated }] = await Promise.all([params, searchParams]);
  const b = await getBusiness(id);
  if (!b) notFound();

  const links = [
    ...LINKS.filter((l) => b.links[l.key]).map(({ key, label }) => ({
      key,
      label,
      url: b.links[key]!,
      Icon: key === "website" ? Globe : key === "etsy" ? ShoppingBag : key === "google" ? Star : ArrowUpRight,
    })),
    ...(b.links.more ?? []).map((url, i) => ({ key: `more${i}`, label: linkName(url), url, Icon: ArrowUpRight })),
  ];
  const [cover, ...rest] = b.photos;
  const ext = { target: "_blank", rel: "noopener noreferrer nofollow" } as const;
  const status = openStatus(b.hours, b.state);

  return (
    <main className="mx-auto max-w-6xl px-4 pt-6">
      {isNew && (
        <div role="status" className="mb-6 flex items-start gap-3 rounded-md border border-brand/30 bg-brand-soft p-4">
          <CheckCircle2 className="mt-0.5 shrink-0 text-brand" size={20} />
          <div>
            <p className="font-bold">Your listing is live.</p>
            <p className="text-[15px] text-muted">
              {emailConfigured()
                ? "We emailed you a private link to edit it later. Share this page with customers so they can find and support you."
                : "Share this page with customers so they can find and support you."}{" "}
              <Link href={`/b/${b.id}/sign`} className="font-bold text-brand hover:underline">Print a window sign</Link>
            </p>
          </div>
        </div>
      )}
      {updated && (
        <div role="status" className="mb-6 flex items-center gap-3 rounded-md border border-brand/30 bg-brand-soft p-4">
          <CheckCircle2 className="shrink-0 text-brand" size={20} />
          <p className="font-bold">Your changes are saved.</p>
        </div>
      )}

      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-[15px] text-muted">
        <Link href="/search" className="shrink-0 hover:text-ink hover:underline">Browse</Link>
        <ChevronRight size={14} className="shrink-0" />
        <Link href={`/search?category=${encodeURIComponent(b.category)}`} className="shrink-0 whitespace-nowrap hover:text-ink hover:underline">
          {b.category}
        </Link>
        <ChevronRight size={14} className="shrink-0" />
        <span className="truncate text-ink">{b.name}</span>
      </nav>

      {/* Photos: one big cover with up to three smaller ones beside it. */}
      <div
        className={`grid gap-2 overflow-hidden rounded-[10px] ${cover ? "h-64 sm:h-96" : "h-40 sm:h-56"} ${
          rest.length > 0 ? "sm:grid-cols-[2fr_1fr]" : ""
        }`}
      >
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl(cover)} alt={`${b.name}`} className="h-full w-full object-cover" />
        ) : (
          <PhotoPlaceholder category={b.category} />
        )}
        {rest.length > 0 && (
          <div className={`hidden gap-2 sm:grid ${rest.length > 1 ? "grid-rows-2" : ""} ${rest.length > 2 ? "grid-cols-2" : ""}`}>
            {rest.map((p, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={p}
                src={imageUrl(p)}
                alt=""
                className={`h-full min-h-0 w-full object-cover ${rest.length === 3 && i === 0 ? "col-span-2" : ""}`}
              />
            ))}
          </div>
        )}
      </div>

      <div className="mt-8 grid gap-10 md:grid-cols-[1fr_340px]">
        <div>
          <div className="flex items-center gap-4">
            {b.logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageUrl(b.logo)} alt="" className="h-16 w-16 shrink-0 rounded-full border border-line object-cover" />
            )}
            <div>
              <h1 className="text-[34px] font-extrabold leading-tight tracking-[-0.01em] sm:text-[44px]">{b.name}</h1>
              <p className="mt-1 text-muted">
                <Link href={`/search?category=${encodeURIComponent(b.category)}`} className="font-bold text-brand hover:underline">
                  {b.category}
                </Link>
                {hasTown(b) ? (
                  <>
                    {" in "}
                    <Link href={`/town/${townSlug(b.city, b.state)}`} className="hover:text-ink hover:underline">
                      {placeLabel(b)}
                    </Link>
                  </>
                ) : b.onlineOnly ? ", online" : ` in ${placeLabel(b)}`}
              </p>
            </div>
          </div>
          <p className="mt-6 text-lg">{b.tagline}</p>
          <div className="mt-5 flex flex-wrap items-start gap-2">
            {/* On phones the contact box is far down the page, so offer a call button up here. */}
            {b.phone && (
              <a href={telLink(b.phone)} className="btn-primary md:hidden">
                <Phone size={18} /> Call
              </a>
            )}
            <ShareButtons name={b.name} />
          </div>

          {!b.claimed && (
            <section className="mt-6 rounded-md border border-line bg-subtle p-5">
              <h2 className="font-bold">Not yet claimed by the owner</h2>
              <p className="mt-1 text-[15px] text-muted">
                Sweet Main added this listing from public information so neighbors can find it.
                Some details may be out of date.
                {b.source === "openstreetmap" && (
                  <>
                    {" "}Details from{" "}
                    <a href="https://www.openstreetmap.org/copyright" {...ext} className="underline hover:text-ink">OpenStreetMap</a>.
                  </>
                )}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
                <Link href={`/b/${b.id}/claim`} className="btn-primary">Is this your business? Claim it free</Link>
                <Link href={`/b/${b.id}/claim?remove=1`} className="text-[15px] font-bold text-muted hover:text-ink hover:underline">
                  Ask us to remove it
                </Link>
              </div>
            </section>
          )}

          {/* A name alone isn't enough for a section; it needs a story or a photo. */}
          {(b.ownerStory || b.ownerPhoto) && (
            <section className="mt-8 flex gap-4 border-t border-line pt-8">
              {b.ownerPhoto && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageUrl(b.ownerPhoto)} alt="" className="h-16 w-16 shrink-0 rounded-full border border-line object-cover" />
              )}
              <div>
                <h2 className="text-xl font-bold">{b.ownerName ? `Meet ${b.ownerName}` : "Meet the owner"}</h2>
                {b.ownerStory && <p className="mt-2 whitespace-pre-line leading-relaxed">{b.ownerStory}</p>}
              </div>
            </section>
          )}

          {b.description && (
            <section className="mt-8 border-t border-line pt-8">
              <h2 className="text-xl font-bold">About</h2>
              <p className="mt-3 whitespace-pre-line leading-relaxed">{b.description}</p>
            </section>
          )}

          {!b.onlineOnly && (
            <section className="mt-8 border-t border-line pt-8">
              <h2 className="text-xl font-bold">Location</h2>
              <div className="mt-3 flex gap-3">
                <MapPin size={20} className="mt-0.5 shrink-0 text-muted" />
                {b.address ? (
                  <address className="not-italic">
                    {b.address}
                    <br />
                    {b.city}, {b.state} {b.zip}
                  </address>
                ) : (
                  <p>
                    {placeLabel(b)} area
                    <span className="mt-1 block text-[15px] text-muted">
                      No street address listed. Check their links for where to find them.
                    </span>
                  </p>
                )}
              </div>
              {b.address && (
                <a href={directionsUrl(b)} {...ext} className="btn-secondary mt-4">
                  <Navigation size={18} /> Get directions
                </a>
              )}
            </section>
          )}
        </div>

        <aside className="space-y-4 md:sticky md:top-24 md:self-start">
          {hasHours(b.hours) && (
            <div className="rounded-md border border-line p-5">
              <h2 className="font-bold">Hours</h2>
              {status && (
                <p className={`mt-1 font-bold ${status.open ? "text-brand" : "text-muted"}`}>{status.text}</p>
              )}
              <dl className="mt-3 space-y-1.5 text-[15px]">
                {DAYS.map(({ key, label }, i) => {
                  const day = b.hours[key];
                  const today = status?.today === i;
                  return (
                    <div key={key} className={`flex justify-between gap-4 ${today ? "font-bold" : ""}`}>
                      <dt>{label}</dt>
                      <dd className={day || today ? "" : "text-muted"}>{day ? formatRange(day) : "Closed"}</dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          )}

          {(links.length > 0 || b.phone) && (
            <div className="rounded-md border border-line p-5">
              <h2 className="font-bold">{b.phone ? `Contact ${b.name}` : `Find ${b.name} online`}</h2>
              <ul className="mt-3 divide-y divide-line">
                {b.phone && (
                  <li>
                    <a href={telLink(b.phone)} className="group flex items-center gap-3 py-3">
                      <Phone size={18} className="shrink-0 text-muted" />
                      <span className="min-w-0">
                        <span className="block font-bold group-hover:underline">Call</span>
                        <span className="block text-[15px] text-muted">{formatPhone(b.phone)}</span>
                      </span>
                    </a>
                  </li>
                )}
                {links.map(({ key, label, url, Icon }) => {
                  return (
                    <li key={key}>
                      <a href={url} {...ext} className="group flex items-center gap-3 py-3">
                        <Icon size={18} className="shrink-0 text-muted" />
                        <span className="min-w-0">
                          <span className="block font-bold group-hover:underline">{label}</span>
                          <span className="block truncate text-[15px] text-muted">{shortUrl(url)}</span>
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {b.claimed && (b.supportLinks.length > 0 || b.investorContact) && (
            <div className="rounded-md border border-line p-5">
              <h2 className="font-bold">Support this business</h2>
              {b.supportLinks.length > 0 && (
                <div className="mt-3 space-y-2">
                  {b.supportLinks.map((s) => (
                    <a key={s.url} href={s.url} {...ext} className="btn-primary w-full justify-between">
                      {s.platform === "Other" ? "Support page" : `Back us on ${s.platform}`}
                      <ArrowUpRight size={18} />
                    </a>
                  ))}
                </div>
              )}
              {b.investorContact && (
                <div className="mt-4 border-t border-line pt-4">
                  <p className="font-bold">Thinking about a bigger investment?</p>
                  <p className="mt-1 text-[15px] text-muted">The owner is open to hearing from investors.</p>
                  {emailConfigured() ? (
                    <InvestorMessage businessId={b.id} />
                  ) : (
                    <button disabled className="btn-secondary mt-3 w-full cursor-not-allowed opacity-60">
                      <MessageSquare size={18} /> Message the owner (coming soon)
                    </button>
                  )}
                </div>
              )}
              <p className="mt-4 text-[15px] leading-relaxed text-muted">
                Sweet Main doesn&apos;t review or take part in investments. Do your own research
                before putting money in.
              </p>
            </div>
          )}
        </aside>
      </div>

      <p className="mt-12 flex flex-wrap gap-x-8 gap-y-2 border-t border-line pt-6">
        <Link href={`/b/${b.id}/report`} className="inline-flex items-center gap-2 text-[15px] text-muted hover:text-ink hover:underline">
          <Flag size={16} /> Report this listing
        </Link>
        {b.claimed ? (
          <>
            <Link href="/edit-link" className="inline-flex items-center gap-2 text-[15px] text-muted hover:text-ink hover:underline">
              <Pencil size={16} /> Own this business? Edit your listing
            </Link>
            <Link href={`/b/${b.id}/sign`} className="inline-flex items-center gap-2 text-[15px] text-muted hover:text-ink hover:underline">
              <Printer size={16} /> Print a window sign
            </Link>
          </>
        ) : (
          <Link href={`/b/${b.id}/claim`} className="inline-flex items-center gap-2 text-[15px] text-muted hover:text-ink hover:underline">
            <Pencil size={16} /> Own this business? Claim this listing
          </Link>
        )}
      </p>
    </main>
  );
}
