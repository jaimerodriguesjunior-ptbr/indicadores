import { fetchAssemblies, pickDefaultAssembly } from "@/lib/assemblies";
import { getSupabaseClient } from "@/lib/supabase";
import { AcessoDirectory } from "@/components/AcessoDirectory";

export const dynamic = "force-dynamic";

export default async function UniversalAccessPage() {
  const supabase = getSupabaseClient();
  const assemblies = await fetchAssemblies(supabase);
  const targetAssembly = pickDefaultAssembly(assemblies);

  if (!targetAssembly) {
    return (
      <main className="min-h-dvh flex items-center justify-center px-4 py-10">
        <div className="panel p-6 max-w-md w-full text-center">
          <h1 className="text-lg font-semibold">Nenhuma assembleia ativa</h1>
          <p className="text-sm mt-2" style={{ color: "var(--color-ink-muted)" }}>
            Nenhuma escala foi publicada ainda. Procure o responsável pela Mesa.
          </p>
        </div>
      </main>
    );
  }

  const [volRes, mesaRes] = await Promise.all([
    supabase
      .from("volunteers")
      .select("id, name, congregation, city_name, access_token")
      .eq("assembly_id", targetAssembly.id)
      .order("name", { ascending: true }),
    supabase
      .from("mesa_members")
      .select("id, name")
      .eq("assembly_id", targetAssembly.id),
  ]);

  const volunteers = (volRes.data ?? []).map((v) => ({
    id: v.id as string,
    name: v.name as string,
    congregation: (v.congregation as string) ?? "",
    city_name: (v.city_name as string) ?? "",
    access_token: v.access_token as string,
  }));

  const hasMesa = (mesaRes.data ?? []).some(
    (m) => ((m.name as string) ?? "").trim().length > 0
  );

  return (
    <AcessoDirectory
      assembly={{
        id: targetAssembly.id,
        name: targetAssembly.name,
        event_date: targetAssembly.event_date,
        location: targetAssembly.location,
      }}
      volunteers={volunteers}
      hasMesa={hasMesa}
    />
  );
}
