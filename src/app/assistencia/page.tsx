import { Suspense } from "react";
import { AdminShell } from "@/components/AdminShell";
import { AssistenciaView } from "@/components/AssistenciaView";

export default function AssistenciaPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Carregando...</div>}>
      <AdminShell>
        <AssistenciaView />
      </AdminShell>
    </Suspense>
  );
}
