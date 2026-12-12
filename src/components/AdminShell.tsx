"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Calendar,
  CalendarPlus,
  ClipboardList,
  LayoutGrid,
  RefreshCw,
  UserCheck,
  Users,
} from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";
import {
  fetchAssemblies,
  fetchAssemblyFullData,
  pickDefaultAssembly,
} from "@/lib/assemblies";
import {
  createDefaultStructureForAssembly,
  duplicateStructureFromAssembly,
  ensureDefaultMesaForAssembly,
} from "@/lib/seed-template";
import { Assembly, AssemblyFullData } from "@/lib/types";
import { formatEventDate } from "@/lib/whatsapp";
import { ModalDialog } from "./ModalDialog";

interface AssemblyContextValue {
  assemblies: Assembly[];
  activeAssembly: Assembly | null;
  data: AssemblyFullData | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  openNewAssemblyModal: () => void;
}

const AssemblyContext = createContext<AssemblyContextValue | null>(null);

export function useAssemblyWorkspace() {
  const ctx = useContext(AssemblyContext);
  if (!ctx) {
    throw new Error("useAssemblyWorkspace must be used inside AdminShell");
  }
  return ctx;
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlAssemblyId = searchParams.get("assembly");

  const [assemblies, setAssemblies] = useState<Assembly[]>([]);
  const [activeId, setActiveId] = useState<string | null>(urlAssemblyId);
  const [data, setData] = useState<AssemblyFullData | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // New assembly modal state
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("Assembleia de Circuito");
  const [newDate, setNewDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate()
    ).padStart(2, "0")}`;
  });
  const [newLocation, setNewLocation] = useState("Toledo");
  const [templateMode, setTemplateMode] = useState<string>("default");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const supabase = getSupabaseClient();
      const list = await fetchAssemblies(supabase);
      setAssemblies(list);

      let chosenId = urlAssemblyId;
      if (!chosenId || !list.some((a) => a.id === chosenId)) {
        const def = pickDefaultAssembly(list);
        chosenId = def?.id ?? null;
      }
      setActiveId(chosenId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Não foi possível carregar as assembleias."
      );
    } finally {
      setLoadingList(false);
    }
  }, [urlAssemblyId]);

  const loadFull = useCallback(async (id: string | null) => {
    if (!id) {
      setData(null);
      return;
    }
    setLoadingData(true);
    setError(null);
    try {
      const supabase = getSupabaseClient();
      const full = await fetchAssemblyFullData(supabase, id);
      setData(full);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Erro ao carregar os dados da assembleia."
      );
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (activeId) {
      loadFull(activeId);
    } else {
      setData(null);
    }
  }, [activeId, loadFull]);

  const refresh = useCallback(async () => {
    await loadList();
    if (activeId) {
      await loadFull(activeId);
    }
  }, [loadList, loadFull, activeId]);

  function handleSelectAssembly(id: string) {
    setActiveId(id);
    const params = new URLSearchParams(searchParams.toString());
    params.set("assembly", id);
    router.replace(`${pathname}?${params.toString()}`);
  }

  async function handleCreateAssembly(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newDate) return;
    setCreating(true);
    setCreateError(null);

    try {
      const supabase = getSupabaseClient();
      const { data: created, error: insErr } = await supabase
        .from("assemblies")
        .insert({
          name: newName.trim(),
          event_date: newDate,
          location: newLocation.trim() || "Toledo",
          status: "draft",
        })
        .select()
        .single();
      if (insErr) throw insErr;

      const createdId = created.id as string;
      if (templateMode === "default") {
        await createDefaultStructureForAssembly(supabase, createdId);
      } else if (templateMode === "blank") {
        await ensureDefaultMesaForAssembly(supabase, createdId);
      } else {
        await duplicateStructureFromAssembly(supabase, templateMode, createdId);
      }

      setNewOpen(false);
      await loadList();
      handleSelectAssembly(createdId);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Erro ao criar assembleia."
      );
    } finally {
      setCreating(false);
    }
  }

  const activeAssembly = useMemo(
    () => assemblies.find((a) => a.id === activeId) ?? null,
    [assemblies, activeId]
  );

  const navItems = [
    { href: "/", label: "Escala", icon: LayoutGrid },
    { href: "/assistencia", label: "Assistência", icon: UserCheck },
    { href: "/voluntarios", label: "Voluntários", icon: Users },
    { href: "/estrutura", label: "Estrutura & Mesa", icon: ClipboardList },
  ];

  const contextValue: AssemblyContextValue = {
    assemblies,
    activeAssembly,
    data,
    loading: loadingList || loadingData,
    error,
    refresh,
    openNewAssemblyModal: () => {
      setCreateError(null);
      setNewOpen(true);
    },
  };

  return (
    <AssemblyContext.Provider value={contextValue}>
      <div className="min-h-dvh flex flex-col">
        <header
          className="sticky top-0 z-30 border-b"
          style={{
            backgroundColor: "var(--color-surface)",
            borderColor: "var(--color-border)",
          }}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-15 py-2 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-6 flex-wrap">
              <Link
                href={activeId ? `/?assembly=${activeId}` : "/"}
                className="flex items-center gap-2 font-semibold text-base"
                style={{ color: "var(--color-ink)" }}
              >
                <span
                  className="w-8 h-8 rounded-md flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: "var(--color-accent)",
                    color: "var(--color-accent-ink)",
                  }}
                >
                  <ClipboardList className="w-4 h-4" />
                </span>
                <span>Indicadores</span>
              </Link>

              <nav aria-label="Navegação principal" className="flex items-center gap-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname === item.href;
                  const targetHref = activeId
                    ? `${item.href}?assembly=${activeId}`
                    : item.href;
                  return (
                    <Link
                      key={item.href}
                      href={targetHref}
                      className="btn px-3 text-sm"
                      style={{
                        backgroundColor: isActive
                          ? "var(--color-accent-soft)"
                          : "transparent",
                        color: isActive
                          ? "var(--color-accent)"
                          : "var(--color-ink-muted)",
                        fontWeight: isActive ? 600 : 500,
                      }}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {assemblies.length > 0 ? (
                <div className="flex items-center gap-1.5">
                  <Calendar
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--color-ink-muted)" }}
                  />
                  <select
                    aria-label="Selecionar assembleia"
                    value={activeId ?? ""}
                    onChange={(e) => handleSelectAssembly(e.target.value)}
                    className="field max-w-64"
                  >
                    {assemblies.map((a) => (
                      <option key={a.id} value={a.id}>
                        {formatEventDate(a.event_date)} — {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  setCreateError(null);
                  setNewOpen(true);
                }}
                className="btn btn-primary"
              >
                <CalendarPlus className="w-4 h-4" />
                <span>Nova assembleia</span>
              </button>

              <button
                type="button"
                onClick={refresh}
                aria-label="Atualizar dados"
                title="Atualizar dados"
                className="btn btn-secondary px-2.5"
              >
                <RefreshCw className={`w-4 h-4 ${loadingData ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
          {error ? (
            <div
              className="panel p-4 mb-5 flex items-center justify-between gap-4"
              style={{
                backgroundColor: "var(--color-danger-soft)",
                borderColor: "var(--color-danger)",
                color: "var(--color-danger)",
              }}
            >
              <p className="text-sm font-medium">{error}</p>
              <button type="button" onClick={refresh} className="btn btn-secondary">
                Tentar novamente
              </button>
            </div>
          ) : null}

          {loadingList && assemblies.length === 0 ? (
            <div className="space-y-4">
              <div
                className="h-14 rounded-lg animate-pulse"
                style={{ backgroundColor: "var(--color-surface-muted)" }}
              />
              <div
                className="h-64 rounded-lg animate-pulse"
                style={{ backgroundColor: "var(--color-surface-muted)" }}
              />
            </div>
          ) : !activeAssembly && !loadingList ? (
            <div className="panel p-8 text-center max-w-lg mx-auto mt-8">
              <CalendarPlus
                className="w-10 h-10 mx-auto mb-3"
                style={{ color: "var(--color-accent)" }}
              />
              <h2 className="text-lg font-semibold">Nenhuma assembleia cadastrada</h2>
              <p className="text-sm mt-1.5" style={{ color: "var(--color-ink-muted)" }}>
                Crie a primeira assembleia para configurar os turnos, grupos, mesa de
                coordenação e importar sua lista de voluntários.
              </p>
              <button
                type="button"
                onClick={() => setNewOpen(true)}
                className="btn btn-primary mt-5"
              >
                <CalendarPlus className="w-4 h-4" />
                <span>Criar primeira assembleia</span>
              </button>
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      <ModalDialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="Nova assembleia"
        subtitle="A abertura automática sempre selecionará a assembleia do dia ou a próxima mais próxima."
      >
        <form onSubmit={handleCreateAssembly} className="space-y-4">
          {createError ? (
            <div
              className="p-3 rounded-md text-sm"
              style={{
                backgroundColor: "var(--color-danger-soft)",
                color: "var(--color-danger)",
              }}
            >
              {createError}
            </div>
          ) : null}

          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="asm-name">
              Nome da assembleia
            </label>
            <input
              id="asm-name"
              type="text"
              required
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ex.: Assembleia de Circuito"
              className="field w-full"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1" htmlFor="asm-date">
                Data do evento
              </label>
              <input
                id="asm-date"
                type="date"
                required
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="field w-full"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1" htmlFor="asm-loc">
                Cidade / Local
              </label>
              <input
                id="asm-loc"
                type="text"
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                placeholder="Ex.: Toledo"
                className="field w-full"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="asm-tpl">
              Estrutura inicial (turnos, grupos e blocos)
            </label>
            <select
              id="asm-tpl"
              value={templateMode}
              onChange={(e) => setTemplateMode(e.target.value)}
              className="field w-full"
            >
              <option value="default">
                Modelo padrão (3 turnos · 6 grupos · 35 postos)
              </option>
              {assemblies.map((a) => (
                <option key={a.id} value={a.id}>
                  Copiar estrutura de: {formatEventDate(a.event_date)} — {a.name}
                </option>
              ))}
              <option value="blank">Começar em branco</option>
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewOpen(false)}
              className="btn btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={creating} className="btn btn-primary">
              {creating ? "Criando..." : "Criar assembleia"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </AssemblyContext.Provider>
  );
}
