"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Phone, Shield, User } from "lucide-react";
import { formatEventDate } from "@/lib/whatsapp";

interface LookupResult {
  assembly: {
    id: string;
    name: string;
    event_date: string;
    location: string | null;
  };
  volunteers: Array<{
    id: string;
    name: string;
    congregation: string;
    city_name: string;
    access_token: string;
  }>;
  mesaMatches: Array<{
    id: string;
    name: string;
    role: string;
  }>;
}

const STORAGE_KEY = "indicadores_last_phone";

export default function UniversalAccessPage() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LookupResult | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) setPhone(saved);
    } catch {
      // ignore storage access issues
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!phone.trim() || loading) return;
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      try {
        window.localStorage.setItem(STORAGE_KEY, phone.trim());
      } catch {
        // ignore
      }

      const res = await fetch("/api/lookup-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim() }),
      });

      const data = (await res.json()) as LookupResult & { error?: string };
      if (!res.ok || data.error) {
        setError(data.error ?? "Não foi possível buscar seu número.");
        return;
      }

      if (data.volunteers.length === 1 && data.mesaMatches.length === 0) {
        router.push(`/v/${data.volunteers[0].access_token}`);
        return;
      }

      if (data.volunteers.length === 0 && data.mesaMatches.length === 1) {
        router.push(`/mesa/${data.assembly.id}`);
        return;
      }

      if (data.volunteers.length === 0 && data.mesaMatches.length === 0) {
        setError(
          `Número não encontrado na escala de ${data.assembly.name} (${formatEventDate(
            data.assembly.event_date
          )}). Confira o DDD ou fale com a Mesa.`
        );
        return;
      }

      setResult(data);
    } catch {
      setError("Erro de conexão. Tente novamente em instantes.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-dvh flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-4">
        <div
          className="panel p-6 space-y-5"
          style={{ borderTop: "4px solid var(--color-accent)" }}
        >
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt=""
              className="w-10 h-10 rounded-lg object-cover shrink-0"
            />
            <div>
              <p
                className="text-xs font-semibold"
                style={{ color: "var(--color-accent)" }}
              >
                Indicadores
              </p>
              <h1 className="text-lg font-semibold leading-tight">
                Acessar sua escala
              </h1>
            </div>
          </div>

          <p className="text-sm" style={{ color: "var(--color-ink-muted)" }}>
            Digite o seu número de WhatsApp (com DDD) para abrir sua escala,
            capitão, companheiros e contatos da Mesa.
          </p>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="lookup-phone"
                className="block text-xs font-semibold mb-1.5"
              >
                Seu número de WhatsApp
              </label>
              <div className="relative">
                <Phone
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: "var(--color-ink-muted)" }}
                />
                <input
                  id="lookup-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  autoFocus
                  required
                  placeholder="(45) 99999-9999"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="field w-full pl-9 text-base tabular-nums min-h-11"
                />
              </div>
            </div>

            {error ? (
              <div
                className="p-3 rounded-md text-xs leading-relaxed"
                style={{
                  backgroundColor: "var(--color-danger-soft)",
                  color: "var(--color-danger)",
                }}
              >
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={loading || !phone.trim()}
              className="btn btn-primary w-full min-h-11 text-sm"
            >
              <span>{loading ? "Buscando..." : "Ver minha escala"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {result ? (
            <div
              className="pt-4 border-t space-y-2.5"
              style={{ borderColor: "var(--color-border)" }}
            >
              <p className="text-xs font-semibold" style={{ color: "var(--color-ink-muted)" }}>
                Escolha qual tela deseja abrir ({result.assembly.name}):
              </p>

              {result.volunteers.map((v) => (
                <Link
                  key={v.id}
                  href={`/v/${v.access_token}`}
                  className="panel-subtle p-3 flex items-center justify-between gap-3 hover:opacity-90"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <User
                      className="w-4 h-4 shrink-0"
                      style={{ color: "var(--color-accent)" }}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{v.name}</p>
                      <p className="text-xs truncate" style={{ color: "var(--color-ink-muted)" }}>
                        {v.congregation}
                        {v.city_name ? ` · ${v.city_name}` : ""}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              ))}

              {result.mesaMatches.map((m) => (
                <Link
                  key={m.id}
                  href={`/mesa/${result.assembly.id}`}
                  className="panel-subtle p-3 flex items-center justify-between gap-3 hover:opacity-90"
                  style={{
                    backgroundColor: "var(--color-accent-soft)",
                    borderColor: "var(--color-accent)",
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Shield
                      className="w-4 h-4 shrink-0"
                      style={{ color: "var(--color-accent)" }}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        Painel da Mesa — {m.name}
                      </p>
                      <p className="text-xs" style={{ color: "var(--color-accent)" }}>
                        Assistência e voluntários
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}
