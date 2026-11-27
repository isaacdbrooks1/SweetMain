// Free Supabase projects pause after a week without activity, which would take the
// site down. Vercel calls this once a day (see vercel.json) to keep the database awake.
import { supabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await supabase
    .from("businesses")
    .select("id", { count: "exact", head: true });
  if (error) return Response.json({ ok: false }, { status: 500 });
  return Response.json({ ok: true });
}
