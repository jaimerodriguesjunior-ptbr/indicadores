import { fetchAssemblyFullData } from "@/lib/assemblies";
import { getSupabaseClient } from "@/lib/supabase";
import { MesaPanelView } from "@/components/MesaPanelView";

export const dynamic = "force-dynamic";

export default async function MesaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  try {
    const supabase = getSupabaseClient();
    const data = await fetchAssemblyFullData(supabase, id);
    return <MesaPanelView initialData={data} />;
  } catch {
    return (
      <main className="min-h-dvh flex items-center justify-center px-4 py-10">
        <div className="panel p-6 max-w-md w-full text-center">
          <h1 className="text-lg font-semibold">Painel da Mesa não encontrado</h1>
          <p className="text-sm mt-2" style={{ color: "var(--color-ink-muted)" }}>
            Verifique se o link da assembleia está correto ou solicite um novo link.
          </p>
        </div>
      </main>
    );
  }
}

