import { Assembly, AssemblyFullData, City } from "./types";
import { SupabaseClient } from "@supabase/supabase-js";

/**
 * Selects the assembly whose date is today or closest upcoming.
 * If all assemblies are in the past, selects the most recent one.
 */
export function pickDefaultAssembly(assemblies: Assembly[]): Assembly | null {
  if (assemblies.length === 0) return null;

  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const todayStr = `${yyyy}-${mm}-${dd}`;

  const sortedAsc = [...assemblies].sort((a, b) =>
    a.event_date.localeCompare(b.event_date)
  );
  const upcoming = sortedAsc.find((a) => a.event_date >= todayStr);
  if (upcoming) return upcoming;

  // All in the past: return the most recent
  return sortedAsc[sortedAsc.length - 1];
}

export async function fetchAssemblies(supabase: SupabaseClient): Promise<Assembly[]> {
  const { data, error } = await supabase
    .from("assemblies")
    .select("*")
    .order("event_date", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Assembly[];
}

export async function fetchAssemblyFullData(
  supabase: SupabaseClient,
  assemblyId: string
): Promise<AssemblyFullData> {
  const [
    assemblyRes,
    mesaRes,
    shiftsRes,
    groupsRes,
    volunteersRes,
    assignmentsRes,
    citiesRes,
    logsRes,
  ] = await Promise.all([
    supabase.from("assemblies").select("*").eq("id", assemblyId).single(),
    supabase
      .from("mesa_members")
      .select("*")
      .eq("assembly_id", assemblyId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("shifts")
      .select("*")
      .eq("assembly_id", assemblyId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("groups")
      .select("*")
      .eq("assembly_id", assemblyId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("volunteers")
      .select("*")
      .eq("assembly_id", assemblyId)
      .order("name", { ascending: true }),
    supabase
      .from("assignments")
      .select("*")
      .eq("assembly_id", assemblyId),
    supabase.from("cities").select("*").order("name", { ascending: true }),
    supabase
      .from("swap_logs")
      .select("*")
      .eq("assembly_id", assemblyId)
      .order("created_at", { ascending: false })
      .limit(40),
  ]);

  if (assemblyRes.error) throw assemblyRes.error;
  if (mesaRes.error) throw mesaRes.error;
  if (shiftsRes.error) throw shiftsRes.error;
  if (groupsRes.error) throw groupsRes.error;
  if (volunteersRes.error) throw volunteersRes.error;
  if (assignmentsRes.error) throw assignmentsRes.error;
  if (citiesRes.error) throw citiesRes.error;
  if (logsRes.error) throw logsRes.error;

  const groupIds = (groupsRes.data ?? []).map((g) => g.id as string);
  let posts: AssemblyFullData["posts"] = [];
  if (groupIds.length > 0) {
    const postsRes = await supabase
      .from("posts")
      .select("*")
      .in("group_id", groupIds)
      .order("sort_order", { ascending: true });
    if (postsRes.error) throw postsRes.error;
    posts = (postsRes.data ?? []) as AssemblyFullData["posts"];
  }

  return {
    assembly: assemblyRes.data as Assembly,
    mesa: (mesaRes.data ?? []) as AssemblyFullData["mesa"],
    shifts: (shiftsRes.data ?? []) as AssemblyFullData["shifts"],
    groups: (groupsRes.data ?? []) as AssemblyFullData["groups"],
    posts,
    volunteers: (volunteersRes.data ?? []) as AssemblyFullData["volunteers"],
    assignments: (assignmentsRes.data ?? []) as AssemblyFullData["assignments"],
    cities: (citiesRes.data ?? []) as City[],
    swapLogs: (logsRes.data ?? []) as AssemblyFullData["swapLogs"],
  };
}
