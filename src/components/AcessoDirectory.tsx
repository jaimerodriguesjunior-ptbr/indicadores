"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Calendar, MapPin, Search, Shield, User } from "lucide-react";
import { formatEventDate } from "@/lib/whatsapp";

interface DirectoryVolunteer {
  id: string;
  name: string;
  congregation: string;
  city_name: string;
  access_token: string;
}

interface AcessoDirectoryProps {
  assembly: {
    id: string;
    name: string;
    event_date: string;
    location: string | null;
  };
  volunteers: DirectoryVolunteer[];
  hasMesa: boolean;
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export function AcessoDirectory({
  assembly,
  volunteers,
  hasMesa,
}: AcessoDirectoryProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = norm(query);
    if (!q) return volunteers;
    return volunteers.filter((v) => {
      const hay = norm(`${v.name} ${v.congregation} ${v.city_name}`);
      return hay.includes(q);
    });
  }, [volunteers, query]);

  return (
    <main className="min-h-dvh py-5 px-4">
      <div className="max-w-lg mx-auto space-y-4">
        <header
          className="panel p-5"
          style={{ borderTop: "4px solid var(--color-accent)" }}
        >
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt=""
              className="w-10 h-10 rounded-lg object-cover shrink-0"
            />
            <div className="min-w-0">
              <p
                className="text-xs font-semibold"
                style={{ color: "var(--color-accent)" }}
              >
                Escala de Indicadores
              </p>
              <h1 className="text-lg font-semibold leading-tight truncate">
                {assembly.name}
              </h1>
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs mt-2.5"
            style={{ color: "var(--color-ink-muted)" }}
          >
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Calendar className="w-3.5 h-3.5" />
              {formatEventDate(assembly.event_date)}
            </span>
            {assembly.location ? (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" />
                {assembly.location}
              </span>
            ) : null}
          </div>

          <div className="mt-4">
            <label htmlFor="search-name" className="block text-xs font-semibold mb-1.5">
              Procure seu nome para abrir sua escala
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                style={{ color: "var(--color-ink-muted)" }}
              />
              <input
                id="search-name"
                type="search"
                autoFocus
                placeholder="Digite seu nome ou congregação..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="field w-full pl-9 text-base min-h-11"
              />
            </div>
          </div>
        </header>

        <section className="panel p-3 space-y-1.5" aria-label="Lista de indicadores">
          <div className="px-2 py-1 flex items-center justify-between text-xs" style={{ color: "var(--color-ink-muted)" }}>
            <span className="font-medium">Toque no seu nome</span>
            <span className="tabular-nums">
              {filtered.length} de {volunteers.length}
            </span>
          </div>

          {filtered.length === 0 ? (
            <p className="text-sm text-center py-6" style={{ color: "var(--color-ink-muted)" }}>
              Nenhum nome encontrado com &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {filtered.map((v) => (
                <li key={v.id}>
                  <Link
                    href={`/v/${v.access_token}`}
                    className="panel-subtle px-3.5 py-2.5 min-h-12 flex items-center justify-between gap-3 hover:opacity-90"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <User
                        className="w-4 h-4 shrink-0"
                        style={{ color: "var(--color-accent)" }}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{v.name}</p>
                        <p
                          className="text-xs truncate"
                          style={{ color: "var(--color-ink-muted)" }}
                        >
                          {v.congregation || "—"}
                          {v.city_name ? ` · ${v.city_name}` : ""}
                        </p>
                      </div>
                    </div>
                    <ArrowRight
                      className="w-4 h-4 shrink-0"
                      style={{ color: "var(--color-ink-muted)" }}
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {hasMesa ? (
          <div className="text-center pt-1">
            <Link
              href={`/mesa/${assembly.id}`}
              className="btn btn-secondary text-xs inline-flex"
            >
              <Shield className="w-3.5 h-3.5" style={{ color: "var(--color-accent)" }} />
              <span>Acessar Painel da Mesa</span>
            </Link>
          </div>
        ) : null}
      </div>
    </main>
  );
}
