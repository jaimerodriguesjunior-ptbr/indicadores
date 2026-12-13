"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Layers,
  MessageCircle,
  Plus,
  Save,
  Shield,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useAssemblyWorkspace } from "./AdminShell";
import { getSupabaseClient } from "@/lib/supabase";
import {
  createDefaultStructureForAssembly,
  duplicateStructureFromAssembly,
} from "@/lib/seed-template";
import { MesaMember, MesaRole } from "@/lib/types";
import {
  buildMesaLinkMessage,
  buildWhatsAppUrl,
  formatEventDate,
} from "@/lib/whatsapp";

interface EditableMesaRow {
  id?: string;
  role: MesaRole;
  name: string;
  phone: string;
  has_whatsapp: boolean;
  sort_order: number;
}

function buildFourMesaRows(existing: MesaMember[]): EditableMesaRow[] {
  const resp = existing.find((m) => m.role === "responsavel");
  const helpers = existing.filter((m) => m.role === "ajudante");
  return [
    {
      id: resp?.id,
      role: "responsavel",
      name: resp?.name ?? "",
      phone: resp?.phone ?? "",
      has_whatsapp: resp?.has_whatsapp ?? true,
      sort_order: 1,
    },
    ...[0, 1, 2].map((idx) => ({
      id: helpers[idx]?.id,
      role: "ajudante" as const,
      name: helpers[idx]?.name ?? "",
      phone: helpers[idx]?.phone ?? "",
      has_whatsapp: helpers[idx]?.has_whatsapp ?? true,
      sort_order: idx + 2,
    })),
  ];
}

export function EstruturaView() {
  const { activeAssembly, assemblies, data, loading, refresh } =
    useAssemblyWorkspace();

  const [mesaRows, setMesaRows] = useState<EditableMesaRow[]>([]);
  const [savingMesa, setSavingMesa] = useState(false);
  const [mesaSavedMsg, setMesaSavedMsg] = useState<string | null>(null);
  const [copiedMesaLink, setCopiedMesaLink] = useState(false);

  // New shift form
  const [shiftName, setShiftName] = useState("");
  const [shiftStart, setShiftStart] = useState("");
  const [shiftEnd, setShiftEnd] = useState("");
  const [shiftEarly, setShiftEarly] = useState(false);

  // New group form
  const [groupName, setGroupName] = useState("");
  const [groupDesc, setGroupDesc] = useState("");

  // New post per group
  const [newPostName, setNewPostName] = useState<Record<string, string>>({});
  const [newPostCaptain, setNewPostCaptain] = useState<Record<string, boolean>>({});

  // Copy structure
  const [copySourceId, setCopySourceId] = useState("");
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (data) {
      setMesaRows(buildFourMesaRows(data.mesa));
    }
  }, [data]);

  if (!activeAssembly) return null;

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div
          className="h-44 rounded-lg animate-pulse"
          style={{ backgroundColor: "var(--color-surface-muted)" }}
        />
        <div
          className="h-64 rounded-lg animate-pulse"
          style={{ backgroundColor: "var(--color-surface-muted)" }}
        />
      </div>
    );
  }

  if (!data) return null;

  const otherAssemblies = assemblies.filter((a) => a.id !== activeAssembly.id);
  const hasStructure = data.shifts.length > 0 || data.groups.length > 0;

  async function handleSaveMesa(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAssembly) return;
    setSavingMesa(true);
    setMesaSavedMsg(null);
    try {
      const supabase = getSupabaseClient();
      await supabase
        .from("mesa_members")
        .delete()
        .eq("assembly_id", activeAssembly.id);
      const { error } = await supabase.from("mesa_members").insert(
        mesaRows.map((row, i) => ({
          assembly_id: activeAssembly.id,
          role: row.role,
          name: row.name.trim(),
          phone: row.phone.trim(),
          has_whatsapp: row.has_whatsapp,
          sort_order: i + 1,
        }))
      );
      if (error) throw error;
      setMesaSavedMsg("Mesa salva com sucesso.");
      await refresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Erro ao salvar Mesa.");
    } finally {
      setSavingMesa(false);
    }
  }

  async function handleApplyDefaultTemplate() {
    if (!activeAssembly) return;
    if (
      hasStructure &&
      !window.confirm(
        "Isso substituirá os turnos, grupos e postos atuais desta assembleia pelo modelo padrão (3 turnos e 6 grupos). Deseja continuar?"
      )
    ) {
      return;
    }
    setBusyAction(true);
    setFeedback(null);
    try {
      const supabase = getSupabaseClient();
      await supabase.from("shifts").delete().eq("assembly_id", activeAssembly.id);
      await supabase.from("groups").delete().eq("assembly_id", activeAssembly.id);
      await createDefaultStructureForAssembly(supabase, activeAssembly.id);
      setFeedback("Modelo padrão aplicado (3 turnos, 6 grupos, 35 postos).");
      await refresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Erro ao aplicar modelo.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDuplicateFromOther() {
    if (!activeAssembly || !copySourceId) return;
    if (
      hasStructure &&
      !window.confirm(
        "Isso substituirá os turnos, grupos e postos atuais desta assembleia pelos da assembleia selecionada. Deseja continuar?"
      )
    ) {
      return;
    }
    setBusyAction(true);
    setFeedback(null);
    try {
      const supabase = getSupabaseClient();
      await supabase.from("shifts").delete().eq("assembly_id", activeAssembly.id);
      await supabase.from("groups").delete().eq("assembly_id", activeAssembly.id);
      await supabase
        .from("mesa_members")
        .delete()
        .eq("assembly_id", activeAssembly.id);
      await duplicateStructureFromAssembly(supabase, copySourceId, activeAssembly.id);
      setFeedback("Estrutura e Mesa copiadas com sucesso.");
      await refresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Erro ao copiar estrutura.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleAddShift(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAssembly || !shiftName.trim()) return;
    setBusyAction(true);
    try {
      const supabase = getSupabaseClient();
      const maxOrder = data?.shifts.reduce((m, s) => Math.max(m, s.sort_order), 0) ?? 0;
      const { error } = await supabase.from("shifts").insert({
        assembly_id: activeAssembly.id,
        name: shiftName.trim().toUpperCase(),
        start_time: shiftStart.trim() || "08h",
        end_time: shiftEnd.trim() || "12h",
        is_early_morning: shiftEarly,
        sort_order: maxOrder + 1,
      });
      if (error) throw error;
      setShiftName("");
      setShiftStart("");
      setShiftEnd("");
      setShiftEarly(false);
      await refresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Erro ao adicionar turno.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleToggleShiftEarly(shiftId: string, val: boolean) {
    const supabase = getSupabaseClient();
    await supabase.from("shifts").update({ is_early_morning: val }).eq("id", shiftId);
    await refresh();
  }

  async function handleDeleteShift(shiftId: string, name: string) {
    if (!window.confirm(`Excluir o turno "${name}" e suas designações?`)) return;
    const supabase = getSupabaseClient();
    await supabase.from("shifts").delete().eq("id", shiftId);
    await refresh();
  }

  async function handleAddGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAssembly || !groupName.trim()) return;
    setBusyAction(true);
    try {
      const supabase = getSupabaseClient();
      const maxOrder = data?.groups.reduce((m, g) => Math.max(m, g.sort_order), 0) ?? 0;
      const { error } = await supabase.from("groups").insert({
        assembly_id: activeAssembly.id,
        name: groupName.trim(),
        description: groupDesc.trim(),
        sort_order: maxOrder + 1,
      });
      if (error) throw error;
      setGroupName("");
      setGroupDesc("");
      await refresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Erro ao adicionar grupo.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDeleteGroup(groupId: string, name: string) {
    if (!window.confirm(`Excluir o grupo "${name}" e todos os seus postos?`)) return;
    const supabase = getSupabaseClient();
    await supabase.from("groups").delete().eq("id", groupId);
    await refresh();
  }

  async function handleAddPost(groupId: string) {
    const name = (newPostName[groupId] ?? "").trim();
    if (!name) return;
    const isCaptain = Boolean(newPostCaptain[groupId]);
    const supabase = getSupabaseClient();
    const grpPosts = data?.posts.filter((p) => p.group_id === groupId) ?? [];
    const maxOrder = grpPosts.reduce((m, p) => Math.max(m, p.sort_order), 0);
    const { error } = await supabase.from("posts").insert({
      group_id: groupId,
      name,
      is_captain: isCaptain,
      sort_order: maxOrder + 1,
    });
    if (error) {
      setFeedback(error.message);
      return;
    }
    setNewPostName((prev) => ({ ...prev, [groupId]: "" }));
    setNewPostCaptain((prev) => ({ ...prev, [groupId]: false }));
    await refresh();
  }

  async function handleTogglePostCaptain(postId: string, current: boolean) {
    const supabase = getSupabaseClient();
    await supabase.from("posts").update({ is_captain: !current }).eq("id", postId);
    await refresh();
  }

  async function handleDeletePost(postId: string) {
    const supabase = getSupabaseClient();
    await supabase.from("posts").delete().eq("id", postId);
    await refresh();
  }

  const totalPosts = data.posts.length;

  return (
    <div className="space-y-6">
      {/* Header & quick template actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Estrutura da Assembleia &amp; Mesa</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--color-ink-muted)" }}>
            Configure os 4 integrantes da Mesa, os turnos e os grupos/blocos de{" "}
            <span className="font-medium" style={{ color: "var(--color-ink)" }}>
              {activeAssembly.name} ({formatEventDate(activeAssembly.event_date)})
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction}
            onClick={handleApplyDefaultTemplate}
            className="btn btn-secondary"
          >
            <Sparkles className="w-4 h-4" />
            <span>Aplicar modelo padrão (3×6)</span>
          </button>

          {otherAssemblies.length > 0 ? (
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Copiar estrutura de outra assembleia"
                value={copySourceId}
                onChange={(e) => setCopySourceId(e.target.value)}
                className="field max-w-52"
              >
                <option value="">Copiar de outra assembleia...</option>
                {otherAssemblies.map((a) => (
                  <option key={a.id} value={a.id}>
                    {formatEventDate(a.event_date)} — {a.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!copySourceId || busyAction}
                onClick={handleDuplicateFromOther}
                className="btn btn-secondary"
              >
                <Copy className="w-4 h-4" />
                <span>Copiar</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <div
          className="panel px-4 py-3 text-sm flex items-center justify-between"
          style={{
            backgroundColor: "var(--color-accent-soft)",
            color: "var(--color-accent)",
            borderColor: "var(--color-accent)",
          }}
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline"
          >
            Fechar
          </button>
        </div>
      ) : null}

      {/* 1. MESA DOS INDICADORES */}
      <section className="panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Shield className="w-4 h-4" style={{ color: "var(--color-accent)" }} />
              <span>Mesa dos Indicadores (4 vagas)</span>
            </h2>
            <p className="text-sm mt-0.5" style={{ color: "var(--color-ink-muted)" }}>
              1 Responsável e 3 Ajudantes. Todos aparecem com botão direto de WhatsApp na
              tela individual de cada voluntário.
            </p>
          </div>
          {mesaSavedMsg ? (
            <span
              className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full"
              style={{
                backgroundColor: "var(--color-accent-soft)",
                color: "var(--color-accent)",
              }}
            >
              <Check className="w-3.5 h-3.5" />
              {mesaSavedMsg}
            </span>
          ) : null}
        </div>

        <form onSubmit={handleSaveMesa} className="space-y-3">
          <div
            className="p-3 rounded-lg flex flex-wrap items-center justify-between gap-2.5"
            style={{
              backgroundColor: "var(--color-accent-soft)",
              border: "1px solid var(--color-border)",
            }}
          >
            <div className="min-w-0">
              <p
                className="text-xs font-semibold"
                style={{ color: "var(--color-accent)" }}
              >
                Link do Painel da Mesa (Assistência + Voluntários)
              </p>
              <p className="text-xs truncate" style={{ color: "var(--color-ink-muted)" }}>
                Envie pelo botão WhatsApp ao lado de cada membro da Mesa abaixo.
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  const fullUrl =
                    typeof window !== "undefined"
                      ? `${window.location.origin}/mesa/${activeAssembly.id}`
                      : `/mesa/${activeAssembly.id}`;
                  await navigator.clipboard.writeText(fullUrl);
                  setCopiedMesaLink(true);
                  setTimeout(() => setCopiedMesaLink(false), 2000);
                }}
                className="btn btn-secondary text-xs min-h-8 px-2.5"
              >
                {copiedMesaLink ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedMesaLink ? "Link copiado" : "Copiar link"}</span>
              </button>
              <a
                href={`/mesa/${activeAssembly.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary text-xs min-h-8 px-2.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Abrir painel</span>
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {mesaRows.map((row, idx) => {
              const mesaFullUrl =
                typeof window !== "undefined"
                  ? `${window.location.origin}/mesa/${activeAssembly.id}`
                  : `/mesa/${activeAssembly.id}`;
              const waUrl = row.phone
                ? buildWhatsAppUrl(
                    row.phone,
                    buildMesaLinkMessage(
                      row.name,
                      activeAssembly.name,
                      activeAssembly.event_date,
                      mesaFullUrl
                    )
                  )
                : "";
              return (
                <div
                  key={idx}
                  className="panel-subtle p-3 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
                >
                  <div className="md:col-span-3 flex items-center gap-2">
                    <span
                      className="text-xs font-semibold px-2.5 py-1 rounded-full"
                      style={{
                        backgroundColor:
                          row.role === "responsavel"
                            ? "var(--color-accent)"
                            : "var(--color-surface)",
                        color:
                          row.role === "responsavel"
                            ? "var(--color-accent-ink)"
                            : "var(--color-ink)",
                        border:
                          row.role === "responsavel"
                            ? "none"
                            : "1px solid var(--color-border-strong)",
                      }}
                    >
                      {row.role === "responsavel"
                        ? "Responsável da Mesa"
                        : `Ajudante ${idx}`}
                    </span>
                  </div>

                  <div className="md:col-span-4">
                    <input
                      type="text"
                      aria-label={`Nome do ${row.role === "responsavel" ? "Responsável" : `Ajudante ${idx}`}`}
                      placeholder="Nome completo"
                      value={row.name}
                      onChange={(e) => {
                        const next = [...mesaRows];
                        next[idx] = { ...next[idx], name: e.target.value };
                        setMesaRows(next);
                      }}
                      className="field w-full"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <input
                      type="text"
                      aria-label="Telefone"
                      placeholder="(45) 99999-0000"
                      value={row.phone}
                      onChange={(e) => {
                        const next = [...mesaRows];
                        next[idx] = { ...next[idx], phone: e.target.value };
                        setMesaRows(next);
                      }}
                      className="field w-full tabular-nums"
                    />
                  </div>

                  <div className="md:col-span-2 flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={row.has_whatsapp}
                        onChange={(e) => {
                          const next = [...mesaRows];
                          next[idx] = { ...next[idx], has_whatsapp: e.target.checked };
                          setMesaRows(next);
                        }}
                      />
                      <span>WhatsApp</span>
                    </label>

                    {waUrl && row.has_whatsapp ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Enviar link do Painel da Mesa por WhatsApp"
                        className="btn btn-whatsapp px-2.5 min-h-8 text-xs"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Enviar link</span>
                      </a>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end pt-1">
            <button type="submit" disabled={savingMesa} className="btn btn-primary">
              <Save className="w-4 h-4" />
              <span>{savingMesa ? "Salvando..." : "Salvar Mesa"}</span>
            </button>
          </div>
        </form>
      </section>

      {/* 2. TURNOS */}
      <section className="panel p-5">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold">Turnos ({data.shifts.length})</h2>
            <p className="text-sm mt-0.5" style={{ color: "var(--color-ink-muted)" }}>
              Turnos marcados como &ldquo;bem cedo&rdquo; priorizam cidades locais na distribuição
              automática.
            </p>
          </div>
        </div>

        {data.shifts.length === 0 ? (
          <p className="text-sm py-3" style={{ color: "var(--color-ink-muted)" }}>
            Nenhum turno cadastrado ainda. Adicione abaixo ou aplique o modelo padrão.
          </p>
        ) : (
          <div className="space-y-2 mb-4">
            {data.shifts.map((s) => (
              <div
                key={s.id}
                className="panel-subtle px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-sm">{s.name}</span>
                  <span
                    className="text-xs px-2 py-0.5 rounded-full tabular-nums"
                    style={{
                      backgroundColor: "var(--color-surface)",
                      border: "1px solid var(--color-border)",
                    }}
                  >
                    {s.start_time} às {s.end_time}
                  </span>
                </div>

                <div className="flex items-center gap-4">
                  <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={s.is_early_morning}
                      onChange={(e) => handleToggleShiftEarly(s.id, e.target.checked)}
                    />
                    <span>Turno bem cedo (priorizar cidades locais)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => handleDeleteShift(s.id, s.name)}
                    aria-label={`Excluir turno ${s.name}`}
                    className="btn btn-danger px-2 min-h-8"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={handleAddShift}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pt-3 border-t"
          style={{ borderColor: "var(--color-border)" }}
        >
          <div className="sm:col-span-4">
            <label className="block text-xs font-medium mb-1" htmlFor="new-shift-name">
              Novo turno
            </label>
            <input
              id="new-shift-name"
              type="text"
              placeholder="Ex.: MATUTINO"
              value={shiftName}
              onChange={(e) => setShiftName(e.target.value)}
              className="field w-full"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1" htmlFor="new-shift-start">
              Início
            </label>
            <input
              id="new-shift-start"
              type="text"
              placeholder="07h30"
              value={shiftStart}
              onChange={(e) => setShiftStart(e.target.value)}
              className="field w-full tabular-nums"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1" htmlFor="new-shift-end">
              Fim
            </label>
            <input
              id="new-shift-end"
              type="text"
              placeholder="11h"
              value={shiftEnd}
              onChange={(e) => setShiftEnd(e.target.value)}
              className="field w-full tabular-nums"
            />
          </div>
          <div className="sm:col-span-2 pb-1.5">
            <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={shiftEarly}
                onChange={(e) => setShiftEarly(e.target.checked)}
              />
              <span>Bem cedo</span>
            </label>
          </div>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busyAction} className="btn btn-secondary w-full">
              <Plus className="w-4 h-4" />
              <span>Adicionar</span>
            </button>
          </div>
        </form>
      </section>

      {/* 3. GRUPOS E POSTOS/BLOCOS */}
      <section className="panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Layers className="w-4 h-4" style={{ color: "var(--color-accent)" }} />
              <span>
                Grupos e Postos/Blocos ({data.groups.length} grupos · {totalPosts} postos por
                turno)
              </span>
            </h2>
            <p className="text-sm mt-0.5" style={{ color: "var(--color-ink-muted)" }}>
              Adapte os grupos e blocos para a necessidade desta assembleia. Total de
              alocações na escala:{" "}
              <span className="font-semibold tabular-nums" style={{ color: "var(--color-ink)" }}>
                {data.shifts.length * totalPosts}
              </span>
              .
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
          {data.groups.map((grp) => {
            const grpPosts = data.posts.filter((p) => p.group_id === grp.id);
            return (
              <div
                key={grp.id}
                className="panel-subtle p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <h3 className="font-semibold text-sm">{grp.name}</h3>
                      {grp.description ? (
                        <p className="text-xs" style={{ color: "var(--color-ink-muted)" }}>
                          {grp.description}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteGroup(grp.id, grp.name)}
                      aria-label={`Excluir ${grp.name}`}
                      className="btn btn-ghost px-2 min-h-7 text-xs"
                      style={{ color: "var(--color-danger)" }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <ul className="space-y-1.5 mt-2">
                    {grpPosts.map((post) => (
                      <li
                        key={post.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-sm"
                        style={{
                          backgroundColor: "var(--color-surface)",
                          border: "1px solid var(--color-border)",
                        }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="truncate font-medium">{post.name}</span>
                          {post.is_captain ? (
                            <span
                              className="text-xs px-2 py-0.5 rounded-full font-medium shrink-0"
                              style={{
                                backgroundColor: "var(--color-accent-soft)",
                                color: "var(--color-accent)",
                              }}
                            >
                              Capitão
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              handleTogglePostCaptain(post.id, post.is_captain)
                            }
                            className="text-xs underline"
                            style={{ color: "var(--color-ink-muted)" }}
                          >
                            {post.is_captain ? "Remover capitão" : "Marcar capitão"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePost(post.id)}
                            aria-label={`Excluir posto ${post.name}`}
                            className="btn btn-ghost px-1.5 min-h-7"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                <div
                  className="flex items-center gap-2 pt-2 border-t"
                  style={{ borderColor: "var(--color-border)" }}
                >
                  <input
                    type="text"
                    aria-label={`Novo posto em ${grp.name}`}
                    placeholder="Novo posto (ex.: Bloco Q)"
                    value={newPostName[grp.id] ?? ""}
                    onChange={(e) =>
                      setNewPostName((prev) => ({ ...prev, [grp.id]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddPost(grp.id);
                      }
                    }}
                    className="field flex-1 min-w-0"
                  />
                  <label className="inline-flex items-center gap-1 text-xs shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(newPostCaptain[grp.id])}
                      onChange={(e) =>
                        setNewPostCaptain((prev) => ({
                          ...prev,
                          [grp.id]: e.target.checked,
                        }))
                      }
                    />
                    <span>Cap.</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => handleAddPost(grp.id)}
                    className="btn btn-secondary px-2.5"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <form
          onSubmit={handleAddGroup}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pt-3 border-t"
          style={{ borderColor: "var(--color-border)" }}
        >
          <div className="sm:col-span-4">
            <label className="block text-xs font-medium mb-1" htmlFor="new-grp-name">
              Novo grupo
            </label>
            <input
              id="new-grp-name"
              type="text"
              placeholder="Ex.: GRUPO 7"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              className="field w-full"
            />
          </div>
          <div className="sm:col-span-6">
            <label className="block text-xs font-medium mb-1" htmlFor="new-grp-desc">
              Descrição do setor
            </label>
            <input
              id="new-grp-desc"
              type="text"
              placeholder="Ex.: Estacionamento + portão lateral"
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              className="field w-full"
            />
          </div>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busyAction} className="btn btn-secondary w-full">
              <Plus className="w-4 h-4" />
              <span>Criar grupo</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
