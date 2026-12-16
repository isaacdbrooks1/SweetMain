// Adds a town's independent businesses from OpenStreetMap as unclaimed listings.
// Two steps, so a person looks at every row before anything goes live:
//
//   1. node scripts/import-osm.mjs review "Madison" AL 34.6993 -86.7483
//      Fetches places inside the town limits around that point (saved in imports/.cache,
//      so later runs reuse it; add --fresh to download again) and writes
//      imports/madison-al.csv. Each row's "include" is yes, no or check, with a note.
//      Open it in Excel, change "include" where you disagree, and save it as CSV.
//
//   2. node scripts/import-osm.mjs apply imports/madison-al.csv
//      Adds every row marked "yes" that isn't on Sweet Main already.
//
// OpenStreetMap data is © OpenStreetMap contributors (ODbL); listing pages credit it.
// Only basic public facts are used: name, kind of business, address, phone, website, hours.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import zipcodes from "zipcodes";
import { createClient } from "@supabase/supabase-js";

const ROOT = path.resolve(import.meta.dirname, "..");

// ---------- Fetching ----------

const SERVERS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];

async function fetchTown(town, lat, lng) {
  const query = `[out:json][timeout:90];
is_in(${lat},${lng})->.a;
area.a["admin_level"="8"]["name"="${town}"]->.t;
( nwr["shop"]["name"](area.t);
  nwr["amenity"~"^(restaurant|cafe|fast_food|bar|pub|ice_cream|veterinary|dentist|clinic|car_repair)$"]["name"](area.t);
  nwr["craft"]["name"](area.t);
  nwr["leisure"~"^(fitness_centre|sports_centre|dance)$"]["name"](area.t);
  nwr["office"]["name"](area.t); );
out center tags;`;
  for (const url of SERVERS) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "User-Agent": "SweetMain/1.0 (hello@sweetmain.com)", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ data: query }),
    }).catch(() => null);
    if (res?.ok) return (await res.json()).elements;
    console.log(`  ${url} didn't answer (${res?.status ?? "no connection"}), trying the next server…`);
  }
  throw new Error("No OpenStreetMap server answered. Try again in a few minutes.");
}

// ---------- Sorting: yes, no or check ----------

// Chains and franchises OpenStreetMap doesn't tag as brands. Add to this as you find more.
const CHAINS = [
  "pj's coffee", "teriyaki madness", "moe's", "taco mama", "peach cobbler factory", "pita mediterranean", "allstate",
  "alfa insurance", "ntb", "national tire", "quick lane", "huntsville hospital", "fresenius", "2nd & charles",
  "rumble boxing", "stretchlab", "sweat440", "nautical bowls", "big bad breakfast", "walk-on's", "paul mitchell",
  "exit realty", "american family care", "super chix", "lost pizza", "just love coffee", "champy", "big whiskey",
  "acme brick", "cash advance", "twice dailey", "iga ", "approxie", "mattress king", "kobe sushi", "teriyaki",
  "the goph club", "golffice", "mailpro", "tenders", "las trojas", "red-x-fitness", "blitz45", "jeremiah's italian ice",
];

// Companies that don't serve walk-in customers (manufacturers, wholesale suppliers).
const NOT_PUBLIC = ["matsumoto", "ohm international", "wittichen supply"];

const NOT_LOCAL_OFFICES = new Set([
  "government", "water_utility", "educational_institution", "company", "yes", "ngo", "association", "political_party",
  "research", "telecommunication", "military", "union", "energy_supplier", "foundation", "newspaper", "charity",
  "employment_agency", "property_management", "apartment_complex_office", "forestry", "transportation", "it",
]);
const NOT_LISTABLE_SHOPS = new Set(["convenience", "storage_rental", "mall", "department_store", "supermarket", "gas", "lottery"]);
const YOUR_CALL_SHOPS = new Set(["weapons", "e-cigarette", "cannabis", "erotic", "tobacco", "pawnbroker", "money_lender"]);

function sortPlace(t) {
  const name = t.name.trim();
  const lower = name.toLowerCase();
  if (t.brand || t["brand:wikidata"]) return ["no", "chain"];
  if (/\bclosed\b/i.test(name) || t.disused || t["disused:shop"]) return ["no", "looks closed"];
  if (CHAINS.some((c) => lower.includes(c))) return ["no", "chain or franchise"];
  if (/\b(city of|county|board of education|city schools|utilities|annex)\b/i.test(name) || /^abc\b/i.test(name)) return ["no", "government or school"];
  if (NOT_PUBLIC.some((c) => lower.includes(c))) return ["check", "may not serve the public"];
  if (/wellness center/i.test(name)) return ["no", "medical office (your call)"];
  if (/club ?house|\bpool\b|pool house|\bhoa\b|leasing office|community/i.test(name) && !t.shop) return ["no", "neighborhood amenity, not a business"];
  if (t.office && NOT_LOCAL_OFFICES.has(t.office)) return ["no", `office (${t.office.replace(/_/g, " ")})`];
  if (t.shop && NOT_LISTABLE_SHOPS.has(t.shop)) return ["no", `${t.shop.replace(/_/g, " ")}`];
  if (t.amenity === "clinic" || t.amenity === "dentist" || /hospital|urgent care|surgery center|dialysis/i.test(name))
    return ["no", "medical office (your call)"];
  if (t.shop && YOUR_CALL_SHOPS.has(t.shop)) return ["check", `${t.shop.replace(/_/g, " ")} (your call)`];
  if (t.office) return ["check", `office (${t.office.replace(/_/g, " ")})`];
  if (!t["addr:street"] && !phoneOf(t) && !websiteOf(t)) return ["check", "no address, phone or website"];
  return ["yes", ""];
}

// ---------- Turning tags into a listing ----------

function categoryOf(t) {
  const v = t.shop || t.amenity || t.craft || t.leisure || t.office || "";
  const name = t.name.toLowerCase();
  if (/martial arts|karate|taekwondo|jiu.?jitsu|yoga|pilates|dance|cheer|gymnastics|boxing|batting cage|golf center/.test(name) || t.leisure)
    return "Classes & Fitness";
  if (["restaurant", "cafe", "fast_food", "bar", "pub", "ice_cream", "bakery", "coffee", "tea", "alcohol", "wine", "beverages",
    "deli", "confectionery", "chocolate", "butcher", "seafood", "greengrocer", "health_food", "pastry", "cheese", "spices",
    "food", "farm", "brewery", "distillery", "caterer"].includes(v)) return "Food & Drink";
  if (["hairdresser", "beauty", "massage", "cosmetics", "tattoo", "piercing", "perfumery", "nutrition_supplements", "therapist"].includes(v))
    return "Beauty & Wellness";
  if (["veterinary", "pet", "pet_grooming"].includes(v) || /\bpet\b|animal/.test(name)) return "Pets";
  if (["pottery", "handicraft", "furniture_maker", "craft", "fabric", "wool", "sewing", "art", "frame"].includes(v)) return "Crafts & Handmade";
  if (t.craft || ["hvac", "swimming_pool", "kitchen", "paint", "moving_company", "locksmith"].includes(v)) return "Home Services";
  if (v === "funeral_directors") return "Other";
  if (t.shop && !["car_repair", "tyres", "dry_cleaning", "laundry", "tailor", "printing", "copyshop", "courier", "repair"].includes(v)) return "Shops";
  return "Other";
}

const LABELS = {
  restaurant: "Restaurant", cafe: "Café", fast_food: "Quick-service restaurant", bar: "Bar", pub: "Pub", ice_cream: "Ice cream and treats",
  bakery: "Bakery", coffee: "Coffee shop", tea: "Tea shop", alcohol: "Beer, wine and spirits", wine: "Wine shop", brewery: "Brewery",
  hairdresser: "Hair salon", beauty: "Beauty salon", massage: "Massage", nutrition_supplements: "Nutrition shop", therapist: "Therapy practice",
  fitness_centre: "Gym", sports_centre: "Sports center", dance: "Dance studio", veterinary: "Veterinary clinic", car_repair: "Auto repair shop",
  tyres: "Tire shop", dry_cleaning: "Dry cleaner", laundry: "Laundromat", tailor: "Tailor and alterations", bed: "Mattress store",
  books: "Bookstore", gift: "Gift shop", second_hand: "Secondhand store", jewelry: "Jeweler", optician: "Eye care and glasses",
  clothes: "Clothing store", furniture: "Furniture store", paint: "Paint store", printing: "Print shop", courier: "Shipping and mailing",
  antiques: "Antique shop", kitchen: "Kitchen design", swimming_pool: "Pool supplies", hvac: "Heating and air",
  electronics_repair: "Phone and electronics repair", health_food: "Health food store", bicycle: "Bike shop", music: "Music store",
  musical_instrument: "Music store", video_games: "Video game store", collector: "Collectibles shop", funeral_directors: "Funeral home",
  insurance: "Insurance agency", estate_agent: "Real estate agency", accountant: "Accounting and tax services", builder: "Builder",
  foundation: "Foundation repair", metal_construction: "Metal fabrication",
};
const CUISINES = {
  mexican: "Mexican", chinese: "Chinese", pizza: "Pizza", barbecue: "Barbecue", sushi: "Sushi", japanese: "Japanese", italian: "Italian",
  indian: "Indian", thai: "Thai", vietnamese: "Vietnamese", mediterranean: "Mediterranean", greek: "Greek", american: "American",
  burger: "Burger", chicken: "Chicken", seafood: "Seafood", breakfast: "Breakfast", korean: "Korean", asian: "Asian", cajun: "Cajun",
  steak_house: "Steakhouse", middle_eastern: "Middle Eastern", lebanese: "Lebanese", southern: "Southern",
};

function taglineOf(t, city, state) {
  const v = t.shop || t.amenity || t.craft || t.leisure || t.office || "";
  let label = LABELS[v] ?? v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  if (v === "beauty" && /nail/i.test(t.name)) label = "Nail salon";
  if (v === "hairdresser" && /barber/i.test(t.name)) label = "Barbershop";
  if (["restaurant", "fast_food"].includes(v) && t.cuisine) {
    const c = CUISINES[t.cuisine.split(";")[0].trim()];
    if (c) label = c === "Steakhouse" ? c : `${c} restaurant`;
  }
  if (/martial arts|karate/i.test(t.name)) label = "Martial arts school";
  else if (/brewing|brewery/i.test(t.name)) label = "Brewery";
  else if (/bakery|beignet/i.test(t.name)) label = "Bakery";
  else if (/coffee|brew lait|espresso/i.test(t.name) && ["restaurant", "cafe", "fast_food"].includes(v)) label = "Coffee shop";
  else if (/resort|boarding|daycare/i.test(t.name) && v === "veterinary") label = "Pet boarding and spa";
  return `${label} in ${city}, ${state}`;
}

function phoneOf(t) {
  const raw = t.phone || t["contact:phone"] || "";
  let d = raw.split(";")[0].replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(d) ? d : "";
}

function websiteOf(t) {
  const raw = (t.website || t["contact:website"] || "").split(";")[0].trim();
  if (!raw) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return u.hostname.includes(".") ? u.toString() : "";
  } catch {
    return "";
  }
}

// OpenStreetMap hours like "Mo-Fr 07:00-15:00; Sa 08:00-13:00; Su off". Anything fancier
// (holidays, lunch breaks, seasons) is left out rather than guessed.
const DAY_KEYS = { Mo: "mon", Tu: "tue", We: "wed", Th: "thu", Fr: "fri", Sa: "sat", Su: "sun" };
const ORDER = Object.keys(DAY_KEYS);
function hoursOf(raw) {
  if (!raw) return {};
  const s = raw.trim();
  if (s === "24/7") return Object.fromEntries(Object.values(DAY_KEYS).map((k) => [k, ["00:00", "23:59"]]));
  const rule = /((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*[-,]\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))*)\s+(\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}|off|closed)/g;
  if (s.replace(rule, "").replace(/[;,\s]/g, "") !== "") return {};
  const hours = {};
  for (const [, days, time] of s.matchAll(rule)) {
    const list = [];
    for (const part of days.split(",").map((p) => p.trim())) {
      const [a, b] = part.split("-").map((p) => p.trim());
      const i = ORDER.indexOf(a);
      const j = b ? ORDER.indexOf(b) : i;
      for (let k = i; ; k = (k + 1) % 7) { list.push(ORDER[k]); if (k === j) break; }
    }
    for (const d of list) {
      if (/off|closed/.test(time)) { delete hours[DAY_KEYS[d]]; continue; }
      const pad = (x) => x.trim().padStart(5, "0").replace(/^24:00$/, "00:00");
      const [o, c] = time.split("-").map(pad);
      hours[DAY_KEYS[d]] = [o, c];
    }
  }
  return hours;
}

// ---------- CSV (opens in Excel) ----------

const COLUMNS = ["include", "note", "name", "category", "tagline", "address", "city", "state", "zip", "phone", "website", "hours", "source_ref"];
const cell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f !== "")) rows.push(row);
  const [header, ...body] = rows;
  const keys = header.map((h) => h.replace(/^﻿/, "").trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

// ---------- Commands ----------

async function review(town, state, lat, lng, fresh) {
  const base = `${town.toLowerCase().replace(/\W+/g, "-")}-${state.toLowerCase()}`;
  const cache = path.join(ROOT, "imports", ".cache", `${base}.json`);
  let elements;
  if (!fresh && fs.existsSync(cache)) {
    console.log(`Using the saved copy of ${town}, ${state} (add --fresh to download again).`);
    elements = JSON.parse(fs.readFileSync(cache, "utf8"));
  } else {
    console.log(`Fetching ${town}, ${state} from OpenStreetMap…`);
    elements = await fetchTown(town, lat, lng);
    fs.mkdirSync(path.dirname(cache), { recursive: true });
    fs.writeFileSync(cache, JSON.stringify(elements));
  }
  const seen = new Map();
  const rows = elements
    .filter((e) => e.tags?.name)
    .map((e) => {
      const t = e.tags;
      const zip = (t["addr:postcode"] ?? "").slice(0, 5);
      const address = t["addr:housenumber"] && t["addr:street"]
        ? `${t["addr:housenumber"]} ${t["addr:street"]}${t["addr:unit"] ? ` #${t["addr:unit"]}` : ""}`
        : "";
      let [include, note] = sortPlace(t);
      const key = t.name.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (include === "yes" && seen.has(key)) [include, note] = ["check", `same name as another row (${seen.get(key)})`];
      if (include === "yes") seen.set(key, address || "no address");
      return {
        include, note,
        name: t.name.trim(),
        category: categoryOf(t),
        tagline: taglineOf(t, town, state),
        address,
        city: town, state,
        zip: zipcodes.lookup(zip) ? zip : "",
        phone: phoneOf(t),
        website: websiteOf(t),
        hours: JSON.stringify(hoursOf(t.opening_hours)),
        source_ref: `${e.type}/${e.id}`,
      };
    })
    .sort((a, b) => ["yes", "check", "no"].indexOf(a.include) - ["yes", "check", "no"].indexOf(b.include) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

  fs.mkdirSync(path.join(ROOT, "imports"), { recursive: true });
  const file = path.join(ROOT, "imports", `${base}.csv`);
  const csv = [COLUMNS.join(","), ...rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(","))].join("\r\n");
  fs.writeFileSync(file, "﻿" + csv);
  const count = (v) => rows.filter((r) => r.include === v).length;
  console.log(`Wrote ${path.relative(ROOT, file)}: ${count("yes")} yes, ${count("check")} check, ${count("no")} no.`);
}

async function apply(file) {
  for (const line of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) process.env[m[1]] ??= m[2].trim();
  }
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const rows = parseCsv(fs.readFileSync(path.resolve(file), "utf8")).filter((r) => r.include.toLowerCase() === "yes");
  const { data: existing } = await db.from("businesses").select("source_ref").not("source_ref", "is", null);
  const have = new Set((existing ?? []).map((r) => r.source_ref));

  let added = 0;
  for (const r of rows) {
    if (have.has(r.source_ref)) continue;
    // Like listings people add: the map point is the middle of the ZIP or town, not the street address.
    const z = r.zip ? zipcodes.lookup(r.zip) : null;
    const town = z ? null : zipcodes.lookupByName(r.city, r.state);
    const lat = z ? z.latitude : town?.length ? town.reduce((s, x) => s + x.latitude, 0) / town.length : null;
    const lng = z ? z.longitude : town?.length ? town.reduce((s, x) => s + x.longitude, 0) / town.length : null;
    const slug = r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    const { error } = await db.from("businesses").insert({
      id: `${slug || "business"}-${randomUUID().slice(0, 6)}`,
      name: r.name.slice(0, 80),
      category: r.category,
      tagline: r.tagline.slice(0, 120),
      city: r.city, state: r.state, zip: r.zip,
      address: r.address || null,
      lat, lng,
      links: r.website ? { website: r.website } : {},
      phone: r.phone || null,
      hours: r.hours ? JSON.parse(r.hours) : {},
      owner_story: "",
      owner_email: "",
      claimed: false,
      source: "openstreetmap",
      source_ref: r.source_ref,
    });
    if (error) console.log(`  Skipped ${r.name}: ${error.message}`);
    else added++;
  }
  console.log(`Added ${added} unclaimed listings (${rows.length - added} were already on Sweet Main or skipped).`);
}

const fresh = process.argv.includes("--fresh");
const [cmd, ...args] = process.argv.slice(2).filter((a) => a !== "--fresh");
if (cmd === "review" && args.length === 4) await review(args[0], args[1].toUpperCase(), Number(args[2]), Number(args[3]), fresh);
else if (cmd === "apply" && args.length === 1) await apply(args[0]);
else console.log('Usage:\n  node scripts/import-osm.mjs review "Town" ST lat lng\n  node scripts/import-osm.mjs apply imports/town-st.csv');
