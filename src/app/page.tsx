import { Suspense } from "react";
import { AdminShell } from "@/components/AdminShell";
import { EscalaView } from "@/components/EscalaView";

export default function HomePage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Carregando...</div>}>
      <AdminShell>
        <EscalaView />
      </AdminShell>
    </Suspense>
  );
}
