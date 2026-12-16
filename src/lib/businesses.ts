// Listings live in the Supabase "businesses" table (see supabase/setup.sql).
// Only the server talks to it; owner emails never leave this file except on insert.
import { randomUUID } from "crypto";
import { locate, milesBetween, parseNear, type Place } from "./geo";
import { supabase } from "./supabase";
import { DAYS, type Hours } from "./hours";
import { formatPhone } from "./phone";

export type SupportLink = { platform: string; url: string };

export type Business = {
  id: string;
  createdAt: string;
  name: string;
  category: string;
  tagline: string;
  description: string;
  city: string;
  state: string;
  zip: string;
  // Optional street address, only for places customers can visit.
  address?: string;
  onlineOnly: boolean;
  // Center of the ZIP or town (not the street address). Missing for online-only businesses.
  lat?: number;
  lng?: number;
  // Photo file names in Supabase Storage (see lib/images.ts). The first photo is the cover.
  logo?: string;
  photos: string[];
  links: {
    website?: string;
    etsy?: string;
    instagram?: string;
    facebook?: string;
    tiktok?: string;
    google?: string; // link to the business's Google reviews
    more?: string[]; // other links (YouTube, Pinterest, X…)
  };
  supportLinks: SupportLink[];
  investorContact: boolean;
  // US phone number as 10 digits (see lib/phone.ts).
  phone?: string;
  // Opening hours (see lib/hours.ts). Empty when the owner hasn't added any.
  hours: Hours;
  // Meet the owner (all optional). ownerPhoto is a photo file name like logo.
  ownerName?: string;
  ownerStory: string;
  ownerPhoto?: string;
  // Private: used to forward messages to the owner. Never shown on the site.
  // Empty for a listing Sweet Main added that nobody has claimed yet.
  ownerEmail: string;
  // false = added by Sweet Main from public information, not yet claimed by the owner.
  claimed: boolean;
  // Where an imported listing came from, e.g. "openstreetmap".
  source?: string;
};

export type PublicBusiness = Omit<Business, "ownerEmail">;
export type NewBusiness = Omit<Business, "id" | "createdAt" | "lat" | "lng" | "claimed" | "source">;
export type SearchResult = PublicBusiness & { distance?: number };

// Every column except owner_email. Public pages only ever select these.
const PUBLIC_COLUMNS =
  "id, created_at, name, category, tagline, description, city, state, zip, address, online_only, lat, lng, logo, photos, links, support_links, investor_contact, hours, phone, owner_name, owner_story, owner_photo, claimed, source";

type Row = {
  id: string;
  created_at: string;
  name: string;
  category: string;
  tagline: string;
  description: string;
  city: string;
  state: string;
  zip: string;
  address: string | null;
  online_only: boolean;
  lat: number | null;
  lng: number | null;
  logo: string | null;
  photos: string[];
  links: Business["links"];
  support_links: SupportLink[];
  investor_contact: boolean;
  hours: Hours | null;
  phone: string | null;
  owner_name: string | null;
  owner_story: string | null;
  owner_photo: string | null;
  claimed: boolean;
  source: string | null;
};

function fromRow(r: Row): PublicBusiness {
  return {
    id: r.id,
    createdAt: r.created_at,
    name: r.name,
    category: r.category,
    tagline: r.tagline,
    description: r.description,
    city: r.city,
    state: r.state,
    zip: r.zip,
    address: r.address ?? undefined,
    onlineOnly: r.online_only,
    lat: r.lat ?? undefined,
    lng: r.lng ?? undefined,
    logo: r.logo ?? undefined,
    photos: r.photos ?? [],
    links: r.links ?? {},
    supportLinks: r.support_links ?? [],
    investorContact: r.investor_contact,
    hours: r.hours ?? {},
    phone: r.phone ?? undefined,
    ownerName: r.owner_name ?? undefined,
    ownerStory: r.owner_story ?? "",
    ownerPhoto: r.owner_photo ?? undefined,
    claimed: r.claimed ?? true,
    source: r.source ?? undefined,
  };
}

async function readAll(): Promise<PublicBusiness[]> {
  const { data, error } = await supabase
    .from("businesses")
    .select(PUBLIC_COLUMNS)
    .eq("status", "live")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Couldn't load listings: ${error.message}`);
  return (data as Row[]).map(fromRow);
}

export async function addBusiness(input: NewBusiness): Promise<string> {
  const slug = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  const id = `${slug || "business"}-${randomUUID().slice(0, 6)}`;
  // Center of the ZIP or town, used for "within N miles" search.
  const point = input.onlineOnly ? null : locate(input);
  const { error } = await supabase.from("businesses").insert({
    id,
    name: input.name,
    category: input.category,
    tagline: input.tagline,
    description: input.description,
    city: input.city,
    state: input.state,
    zip: input.zip,
    address: input.address ?? null,
    online_only: input.onlineOnly,
    lat: point?.lat ?? null,
    lng: point?.lng ?? null,
    logo: input.logo ?? null,
    photos: input.photos,
    links: input.links,
    support_links: input.supportLinks,
    investor_contact: input.investorContact,
    hours: input.hours,
    phone: input.phone ?? null,
    owner_name: input.ownerName ?? null,
    owner_story: input.ownerStory,
    owner_photo: input.ownerPhoto ?? null,
    owner_email: input.ownerEmail,
  });
  if (error) throw new Error(`Couldn't save the listing: ${error.message}`);
  return id;
}

export async function getBusiness(id: string): Promise<PublicBusiness | null> {
  const { data, error } = await supabase
    .from("businesses")
    .select(PUBLIC_COLUMNS)
    .eq("id", id)
    .eq("status", "live")
    .maybeSingle();
  if (error) throw new Error(`Couldn't load the listing: ${error.message}`);
  return data ? fromRow(data as Row) : null;
}

export async function listBusinesses(): Promise<PublicBusiness[]> {
  return (await searchBusinesses({})).results;
}

export async function searchBusinesses(filters: {
  q?: string;
  category?: string;
  near?: string;
  radius?: number;
}): Promise<{ results: SearchResult[]; place: Place | null; placeNotFound: boolean }> {
  const q = filters.q?.trim().toLowerCase();
  const nearText = filters.near?.trim() ?? "";
  const place = nearText ? parseNear(nearText) : null;

  let list: SearchResult[] = (await readAll())
    .filter((b) => !filters.category || b.category === filters.category)
    .filter(
      (b) =>
        !q ||
        [b.name, b.tagline, b.description, b.category, b.city, `${b.city}, ${b.state}`].some((t) => t.toLowerCase().includes(q)),
    );

  if (place) {
    // Nearby businesses first, closest at the top; online shops after them.
    const radius = filters.radius ?? 25;
    const local = list
      .filter((b) => b.lat !== undefined && b.lng !== undefined)
      .map((b) => ({ ...b, distance: milesBetween(place, { lat: b.lat!, lng: b.lng! }) }))
      .filter((b) => b.distance <= radius)
      .sort((a, b) => a.distance - b.distance);
    list = [...local, ...list.filter((b) => b.onlineOnly)];
  } else if (nearText) {
    // We couldn't place it on the map, so fall back to matching the words.
    const t = nearText.toLowerCase();
    list = list.filter(
      (b) => b.onlineOnly || [b.city, b.state, b.zip].some((f) => f.toLowerCase().includes(t)),
    );
  }

  return { results: list, place, placeNotFound: !!nearText && !place };
}

// For the owner's edit page: the listing as form values, including the private email.
export async function getListingForEdit(id: string): Promise<Record<string, string> | null> {
  const { data, error } = await supabase
    .from("businesses")
    .select(`${PUBLIC_COLUMNS}, owner_email`)
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  const b = fromRow(data as Row);
  const values: Record<string, string> = {
    name: b.name,
    category: b.category,
    tagline: b.tagline,
    description: b.description,
    city: b.city,
    state: b.state,
    zip: b.zip,
    address: b.address ?? "",
    onlineOnly: b.onlineOnly ? "on" : "",
    logo: b.logo ?? "",
    photos: b.photos.join(","),
    investorContact: b.investorContact ? "on" : "",
    phone: b.phone ? formatPhone(b.phone) : "",
    ownerName: b.ownerName ?? "",
    ownerStory: b.ownerStory,
    ownerPhoto: b.ownerPhoto ?? "",
    ownerEmail: (data as { owner_email: string }).owner_email,
  };
  for (const [k, url] of Object.entries(b.links)) if (typeof url === "string" && url) values[k] = url;
  (b.links.more ?? []).forEach((url, i) => (values[`more${i}`] = url));
  for (const { key } of DAYS) {
    const day = b.hours[key];
    if (day) [values[`hours_${key}_open`], values[`hours_${key}_close`]] = day;
  }
  b.supportLinks.forEach((s, i) => {
    values[`support${i}_platform`] = s.platform;
    values[`support${i}_url`] = s.url;
  });
  return values;
}

export async function updateBusiness(id: string, input: NewBusiness): Promise<void> {
  const point = input.onlineOnly ? null : locate(input);
  const { error } = await supabase
    .from("businesses")
    .update({
      name: input.name,
      category: input.category,
      tagline: input.tagline,
      description: input.description,
      city: input.city,
      state: input.state,
      zip: input.zip,
      address: input.address ?? null,
      online_only: input.onlineOnly,
      lat: point?.lat ?? null,
      lng: point?.lng ?? null,
      logo: input.logo ?? null,
      photos: input.photos,
      links: input.links,
      support_links: input.supportLinks,
      investor_contact: input.investorContact,
      hours: input.hours,
      phone: input.phone ?? null,
      owner_name: input.ownerName ?? null,
      owner_story: input.ownerStory,
      owner_photo: input.ownerPhoto ?? null,
      owner_email: input.ownerEmail,
    })
    .eq("id", id);
  if (error) throw new Error(`Couldn't save your changes: ${error.message}`);
}

// How many listings this email created in the last 24 hours (to slow down spam).
export async function listingsTodayFor(email: string): Promise<number> {
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await supabase
    .from("businesses")
    .select("id", { count: "exact", head: true })
    .ilike("owner_email", email.replace(/[%_]/g, ""))
    .gte("created_at", since);
  return count ?? 0;
}
