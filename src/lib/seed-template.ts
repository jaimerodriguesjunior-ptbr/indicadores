import { SupabaseClient } from "@supabase/supabase-js";
import { Proximity } from "./types";

export const DEFAULT_SHIFTS = [
  {
    name: "MATUTINO",
    start_time: "07h30",
    end_time: "11h",
    is_early_morning: true,
    sort_order: 1,
  },
  {
    name: "ALMOÇO",
    start_time: "11h",
    end_time: "13h",
    is_early_morning: false,
    sort_order: 2,
  },
  {
    name: "VESPERTINO",
    start_time: "13h",
    end_time: "16h30",
    is_early_morning: false,
    sort_order: 3,
  },
];

export const DEFAULT_GROUPS: Array<{
  name: string;
  description: string;
  posts: Array<{ name: string; is_captain: boolean }>;
}> = [
  {
    name: "GRUPO 1",
    description: "Palco + blocos A a D",
    posts: [
      { name: "Capitão", is_captain: true },
      { name: "Palco", is_captain: false },
      { name: "Bloco A", is_captain: false },
      { name: "Bloco B", is_captain: false },
      { name: "Bloco C", is_captain: false },
      { name: "Bloco D", is_captain: false },
    ],
  },
  {
    name: "GRUPO 2",
    description: "Blocos E a H",
    posts: [
      { name: "Capitão", is_captain: true },
      { name: "Bloco E", is_captain: false },
      { name: "Bloco F", is_captain: false },
      { name: "Bloco G", is_captain: false },
      { name: "Bloco H", is_captain: false },
    ],
  },
  {
    name: "GRUPO 3",
    description: "Blocos I a L",
    posts: [
      { name: "Capitão", is_captain: true },
      { name: "Bloco I", is_captain: false },
      { name: "Bloco J", is_captain: false },
      { name: "Bloco K", is_captain: false },
      { name: "Bloco L", is_captain: false },
    ],
  },
  {
    name: "GRUPO 4",
    description: "Blocos M a P",
    posts: [
      { name: "Capitão", is_captain: true },
      { name: "Bloco M", is_captain: false },
      { name: "Bloco N", is_captain: false },
      { name: "Bloco O", is_captain: false },
      { name: "Bloco P", is_captain: false },
    ],
  },
  {
    name: "GRUPO 5",
    description: "Portas laterais lado entrada principal + área externa oeste",
    posts: [
      { name: "Capitão", is_captain: true },
      { name: "Porta 1", is_captain: false },
      { name: "Porta 2", is_captain: false },
      { name: "Porta Principal", is_captain: false },
      { name: "Porta 3", is_captain: false },
      { name: "Área externa oeste 1", is_captain: false },
      { name: "Área externa oeste 2", is_captain: false },
    ],
  },
  {
    name: "GRUPO 6",
    description: "Portas laterais lado sala das mães/primeiros socorros + área externa leste",
    posts: [
      { name: "Capitão", is_captain: true },
      { name: "Porta 4", is_captain: false },
      { name: "Porta 5", is_captain: false },
      { name: "Porta 6", is_captain: false },
      { name: "Área externa 1", is_captain: false },
      { name: "Área externa 2", is_captain: false },
      { name: "Área externa 3", is_captain: false },
    ],
  },
];

export function normalizeCityName(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return "";
  const lower = cleaned
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (lower === "marechal candido" || lower === "marechal candido rondon") {
    return "Marechal Cândido Rondon";
  }
  if (lower === "guaira") return "Guaíra";
  if (lower === "cafelandia") return "Cafelândia";
  if (lower === "tupassi") return "Tupãssi";
  if (lower === "jesuitas") return "Jesuítas";
  return cleaned;
}

export function inferDefaultCityProximity(cityName: string): Proximity {
  const lower = cityName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
  if (!lower) return "media";
  if (lower === "toledo") return "local";
  if (
    lower.includes("ouro verde") ||
    lower.includes("tupassi") ||
    lower.includes("pato bragado")
  ) {
    return "media";
  }
  return "distante";
}

export async function ensureDefaultMesaForAssembly(
  supabase: SupabaseClient,
  assemblyId: string
) {
  const { data: existing } = await supabase
    .from("mesa_members")
    .select("id")
    .eq("assembly_id", assemblyId);
  if (existing && existing.length > 0) return;

  await supabase.from("mesa_members").insert([
    { assembly_id: assemblyId, role: "responsavel", name: "", phone: "", has_whatsapp: true, sort_order: 1 },
    { assembly_id: assemblyId, role: "ajudante", name: "", phone: "", has_whatsapp: true, sort_order: 2 },
    { assembly_id: assemblyId, role: "ajudante", name: "", phone: "", has_whatsapp: true, sort_order: 3 },
    { assembly_id: assemblyId, role: "ajudante", name: "", phone: "", has_whatsapp: true, sort_order: 4 },
  ]);
}

export async function createDefaultStructureForAssembly(
  supabase: SupabaseClient,
  assemblyId: string
) {
  const { error: shiftErr } = await supabase.from("shifts").insert(
    DEFAULT_SHIFTS.map((s) => ({
      ...s,
      assembly_id: assemblyId,
    }))
  );
  if (shiftErr) throw shiftErr;

  for (let i = 0; i < DEFAULT_GROUPS.length; i++) {
    const grp = DEFAULT_GROUPS[i];
    const { data: insertedGroup, error: grpErr } = await supabase
      .from("groups")
      .insert({
        assembly_id: assemblyId,
        name: grp.name,
        description: grp.description,
        sort_order: i + 1,
      })
      .select()
      .single();
    if (grpErr) throw grpErr;

    const { error: postErr } = await supabase.from("posts").insert(
      grp.posts.map((p, idx) => ({
        group_id: insertedGroup.id,
        name: p.name,
        is_captain: p.is_captain,
        sort_order: idx + 1,
      }))
    );
    if (postErr) throw postErr;
  }

  await ensureDefaultMesaForAssembly(supabase, assemblyId);
}

export async function duplicateStructureFromAssembly(
  supabase: SupabaseClient,
  sourceAssemblyId: string,
  targetAssemblyId: string
) {
  const [shiftsRes, groupsRes, mesaRes] = await Promise.all([
    supabase
      .from("shifts")
      .select("*")
      .eq("assembly_id", sourceAssemblyId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("groups")
      .select("*")
      .eq("assembly_id", sourceAssemblyId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("mesa_members")
      .select("*")
      .eq("assembly_id", sourceAssemblyId)
      .order("sort_order", { ascending: true }),
  ]);

  if (shiftsRes.error) throw shiftsRes.error;
  if (groupsRes.error) throw groupsRes.error;
  if (mesaRes.error) throw mesaRes.error;

  const shifts = shiftsRes.data ?? [];
  if (shifts.length > 0) {
    const { error } = await supabase.from("shifts").insert(
      shifts.map((s) => ({
        assembly_id: targetAssemblyId,
        name: s.name,
        start_time: s.start_time,
        end_time: s.end_time,
        is_early_morning: s.is_early_morning,
        sort_order: s.sort_order,
      }))
    );
    if (error) throw error;
  }

  const groups = groupsRes.data ?? [];
  for (const grp of groups) {
    const { data: newGroup, error: newGrpErr } = await supabase
      .from("groups")
      .insert({
        assembly_id: targetAssemblyId,
        name: grp.name,
        description: grp.description,
        sort_order: grp.sort_order,
      })
      .select()
      .single();
    if (newGrpErr) throw newGrpErr;

    const { data: srcPosts, error: postsErr } = await supabase
      .from("posts")
      .select("*")
      .eq("group_id", grp.id)
      .order("sort_order", { ascending: true });
    if (postsErr) throw postsErr;

    if (srcPosts && srcPosts.length > 0) {
      const { error: insPostsErr } = await supabase.from("posts").insert(
        srcPosts.map((p) => ({
          group_id: newGroup.id,
          name: p.name,
          is_captain: p.is_captain,
          sort_order: p.sort_order,
        }))
      );
      if (insPostsErr) throw insPostsErr;
    }
  }

  const mesa = mesaRes.data ?? [];
  if (mesa.length > 0) {
    const { error } = await supabase.from("mesa_members").insert(
      mesa.map((m) => ({
        assembly_id: targetAssemblyId,
        role: m.role,
        name: m.name,
        phone: m.phone,
        has_whatsapp: m.has_whatsapp,
        sort_order: m.sort_order,
      }))
    );
    if (error) throw error;
  } else {
    await ensureDefaultMesaForAssembly(supabase, targetAssemblyId);
  }
}
