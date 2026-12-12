import { Suspense } from "react";
import { AdminShell } from "@/components/AdminShell";
import { VoluntariosView } from "@/components/VoluntariosView";

export default function VoluntariosPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Carregando...</div>}>
      <AdminShell>
        <VoluntariosView />
      </AdminShell>
    </Suspense>
  );
}
