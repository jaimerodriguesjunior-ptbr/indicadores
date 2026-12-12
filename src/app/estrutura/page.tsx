import { Suspense } from "react";
import { AdminShell } from "@/components/AdminShell";
import { EstruturaView } from "@/components/EstruturaView";

export default function EstruturaPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Carregando...</div>}>
      <AdminShell>
        <EstruturaView />
      </AdminShell>
    </Suspense>
  );
}
