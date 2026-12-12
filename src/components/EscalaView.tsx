"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  Bot,
  CheckCircle2,
  ClipboardList,
  Grid3X3,
  History,
  LayoutGrid,
  Lock,
  MessageCircle,
  Phone,
  Search,
  Sparkles,
  Table2,
  Unlock,
  Users,
} from "lucide-react";
import { useAssemblyWorkspace } from "./AdminShell";
import { ModalDialog } from "./ModalDialog";
import { SwapDialog } from "./SwapDialog";
import { CompactMapView } from "./CompactMapView";
import { AiScheduleChat } from "./AiScheduleChat";
import { getSupabaseClient } from "@/lib/supabase";
import {
  autoAssignSchedule,
  validateVolunteerForSlot,
} from "@/lib/scheduler";
import {
  Assignment,
  Group,
  Post,
  Shift,
  Volunteer,
} from "@/lib/types";
import {
  buildTelUrl,
  buildUpdateNoticeMessage,
  buildWhatsAppUrl,
  formatEventDate,
} from "@/lib/whatsapp";

export function EscalaView() {
  const { activeAssembly, data, loading, refresh } = useAssemblyWorkspace();

  const [viewMode, setViewMode] = useState<"shift" | "matrix" | "compact">("shift");
  const [chatOpen, setChatOpen] = useState(false);
  const [selectedShiftId, setSelectedShiftId] = useState<string>("");
  const [search, setSearch] = useState("");
  const [showReserves, setShowReserves] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{
    type: "ok" | "warn";
    text: string;
    details?: string[];
  } | null>(null);

  // Swap modal target
  const [swapTarget, setSwapTarget] = useState<{
    shift: Shift;
    group: Group;
    post: Post;
    assignment: Assignment | null;
  } | null>(null);

  // Changed volunteers notification modal
  const [notifyOpen, setNotifyOpen] = useState(false);

  const shifts = data?.shifts ?? [];
  const groups = data?.groups ?? [];
  const posts = data?.posts ?? [];
  const volunteers = data?.volunteers ?? [];
  const assignments = data?.assignments ?? [];
  const cities = data?.cities ?? [];
  const swapLogs = data?.swapLogs ?? [];

  const sortedShifts = useMemo(
    () => [...shifts].sort((a, b) => a.sort_order - b.sort_order),
    [shifts]
  );

  const activeShift = useMemo(() => {
    if (sortedShifts.length === 0) return null;
    return sortedShifts.find((s) => s.id === selectedShiftId) ?? sortedShifts[0];
  }, [sortedShifts, selectedShiftId]);

  const assignmentMap = useMemo(() => {
    const m = new Map<string, Assignment>();
    for (const a of assignments) {
      m.set(`${a.shift_id}:${a.post_id}`, a);
    }
    return m;
  }, [assignments]);

  const volunteerMap = useMemo(
    () => new Map(volunteers.map((v) => [v.id, v])),
    [volunteers]
  );

  const volunteerShiftCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of assignments) {
      if (a.volunteer_id) {
        counts.set(a.volunteer_id, (counts.get(a.volunteer_id) ?? 0) + 1);
      }
    }
    return counts;
  }, [assignments]);

  const changedVolunteers = useMemo(() => {
    const ids = new Set<string>();
    for (const a of assignments) {
      if (a.changed_since_publish && a.volunteer_id) {
        ids.add(a.volunteer_id);
      }
    }
    return Array.from(ids)
      .map((id) => volunteerMap.get(id))
      .filter((v): v is Volunteer => Boolean(v));
  }, [assignments, volunteerMap]);

  const reservesInActiveShift = useMemo(() => {
    if (!activeShift) return [];
    const busyIds = new Set(
      assignments
        .filter((a) => a.shift_id === activeShift.id && a.volunteer_id)
        .map((a) => a.volunteer_id as string)
    );
    return volunteers.filter((v) => !busyIds.has(v.id));
  }, [activeShift, assignments, volunteers]);

  if (!activeAssembly) return null;

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div
          className="h-20 rounded-lg animate-pulse"
          style={{ backgroundColor: "var(--color-surface-muted)" }}
        />
        <div
          className="h-72 rounded-lg animate-pulse"
          style={{ backgroundColor: "var(--color-surface-muted)" }}
        />
      </div>
    );
  }

  if (!data) return null;

  const totalSlots = shifts.length * posts.length;
  const filledSlots = assignments.filter((a) => a.volunteer_id !== null).length;
  const lockedSlots = assignments.filter((a) => a.is_locked).length;
  const allocatedPeople = Array.from(volunteerShiftCount.values()).filter(
    (c) => c > 0
  ).length;

  async function handleAutoDistribute() {
    if (!activeAssembly) return;
    if (shifts.length === 0 || posts.length === 0 || volunteers.length === 0) {
      setBanner({
        type: "warn",
        text: "Cadastre turnos, grupos/postos e voluntários antes de gerar a escala.",
      });
      return;
    }

    setBusy(true);
    setBanner(null);

    try {
      const result = autoAssignSchedule({
        shifts,
        groups,
        posts,
        volunteers,
        cities,
        existingAssignments: assignments,
      });

      const supabase = getSupabaseClient();
      const isPublished = activeAssembly.status === "published";
      const nowIso = new Date().toISOString();

      const payload = result.assignments.map((r) => {
        const prev = assignmentMap.get(`${r.shift_id}:${r.post_id}`);
        const changed =
          isPublished && prev && prev.volunteer_id !== r.volunteer_id
            ? true
            : prev?.changed_since_publish ?? false;
        return {
          assembly_id: activeAssembly.id,
          shift_id: r.shift_id,
          post_id: r.post_id,
          volunteer_id: r.volunteer_id,
          is_locked: r.is_locked,
          changed_since_publish: changed,
          updated_at: nowIso,
        };
      });

      const { error } = await supabase
        .from("assignments")
        .upsert(payload, { onConflict: "shift_id,post_id" });
      if (error) throw error;

      await supabase.from("swap_logs").insert({
        assembly_id: activeAssembly.id,
        description: `Distribuição automática executada (${result.filledCount}/${result.totalSlots} postos preenchidos, respeitando ${lockedSlots} travado(s)).`,
        affected_volunteer_ids: [],
      });

      setBanner({
        type: result.warnings.length > 0 ? "warn" : "ok",
        text: `Escala gerada: ${result.filledCount} de ${result.totalSlots} postos preenchidos (travados preservados).`,
        details: result.warnings,
      });
      await refresh();
    } catch (err) {
      setBanner({
        type: "warn",
        text: err instanceof Error ? err.message : "Erro ao gerar escala.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleLock(shift: Shift, post: Post) {
    if (!activeAssembly) return;
    const existing = assignmentMap.get(`${shift.id}:${post.id}`);
    const supabase = getSupabaseClient();
    await supabase.from("assignments").upsert(
      {
        assembly_id: activeAssembly.id,
        shift_id: shift.id,
        post_id: post.id,
        volunteer_id: existing?.volunteer_id ?? null,
        is_locked: !(existing?.is_locked ?? false),
        changed_since_publish: existing?.changed_since_publish ?? false,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "shift_id,post_id" }
    );
    await refresh();
  }

  async function handleLockAll(locked: boolean) {
    if (!activeAssembly) return;
    setBusy(true);
    try {
      const supabase = getSupabaseClient();
      const rows = [];
      for (const s of shifts) {
        for (const p of posts) {
          const existing = assignmentMap.get(`${s.id}:${p.id}`);
          rows.push({
            assembly_id: activeAssembly.id,
            shift_id: s.id,
            post_id: p.id,
            volunteer_id: existing?.volunteer_id ?? null,
            is_locked: locked,
            changed_since_publish: existing?.changed_since_publish ?? false,
            updated_at: new Date().toISOString(),
          });
        }
      }
      if (rows.length > 0) {
        await supabase
          .from("assignments")
          .upsert(rows, { onConflict: "shift_id,post_id" });
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishScale() {
    if (!activeAssembly) return;
    setBusy(true);
    try {
      const supabase = getSupabaseClient();
      await supabase
        .from("assemblies")
        .update({
          status: "published",
          published_at: new Date().toISOString(),
        })
        .eq("id", activeAssembly.id);

      await supabase
        .from("assignments")
        .update({ changed_since_publish: false })
        .eq("assembly_id", activeAssembly.id);

      setBanner({
        type: "ok",
        text: "Escala marcada como publicada! A partir de agora, qualquer troca destacará somente as pessoas afetadas para você avisar no WhatsApp.",
      });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleClearChangedFlags() {
    if (!activeAssembly) return;
    const supabase = getSupabaseClient();
    await supabase
      .from("assignments")
      .update({ changed_since_publish: false })
      .eq("assembly_id", activeAssembly.id);
    setNotifyOpen(false);
    await refresh();
  }

  const q = search.trim().toLowerCase();

  if (shifts.length === 0 || groups.length === 0) {
    return (
      <div className="panel p-8 text-center max-w-lg mx-auto mt-6">
        <ClipboardList
          className="w-10 h-10 mx-auto mb-3"
          style={{ color: "var(--color-accent)" }}
        />
        <h2 className="text-lg font-semibold">Falta configurar a estrutura</h2>
        <p className="text-sm mt-1.5" style={{ color: "var(--color-ink-muted)" }}>
          Antes de montar a escala, defina os turnos, os grupos/blocos e a Mesa da
          assembleia.
        </p>
        <Link
          href={`/estrutura?assembly=${activeAssembly.id}`}
          className="btn btn-primary mt-5"
        >
          Configurar Estrutura &amp; Mesa
        </Link>
      </div>
    );
  }

  if (volunteers.length === 0) {
    return (
      <div className="panel p-8 text-center max-w-lg mx-auto mt-6">
        <Users
          className="w-10 h-10 mx-auto mb-3"
          style={{ color: "var(--color-accent)" }}
        />
        <h2 className="text-lg font-semibold">Nenhum voluntário cadastrado</h2>
        <p className="text-sm mt-1.5" style={{ color: "var(--color-ink-muted)" }}>
          Importe a lista do Excel ou adicione os voluntários desta assembleia para
          gerar a escala.
        </p>
        <Link
          href={`/voluntarios?assembly=${activeAssembly.id}`}
          className="btn btn-primary mt-5"
        >
          Ir para Voluntários
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header + Stats */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-semibold">
              Escala — {activeAssembly.name}
            </h1>
            <span
              className="text-xs font-semibold px-2.5 py-0.5 rounded-full"
              style={{
                backgroundColor:
                  activeAssembly.status === "published"
                    ? "var(--color-accent-soft)"
                    : "var(--color-surface-subtle)",
                color:
                  activeAssembly.status === "published"
                    ? "var(--color-accent)"
                    : "var(--color-ink-muted)",
              }}
            >
              {activeAssembly.status === "published" ? "Publicada" : "Rascunho"}
            </span>
          </div>
          <p className="text-sm mt-0.5" style={{ color: "var(--color-ink-muted)" }}>
            {formatEventDate(activeAssembly.event_date)} · Local:{" "}
            {activeAssembly.location || "Toledo"}
          </p>
        </div>

        {/* Summary figures */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="panel px-3.5 py-2 text-center">
            <p className="text-lg font-semibold tabular-nums">
              {filledSlots}/{totalSlots}
            </p>
            <p className="text-xs" style={{ color: "var(--color-ink-muted)" }}>
              Postos
            </p>
          </div>
          <div className="panel px-3.5 py-2 text-center">
            <p className="text-lg font-semibold tabular-nums">
              {allocatedPeople}/{volunteers.length}
            </p>
            <p className="text-xs" style={{ color: "var(--color-ink-muted)" }}>
              Voluntários
            </p>
          </div>
          <div className="panel px-3.5 py-2 text-center">
            <p className="text-lg font-semibold tabular-nums">{lockedSlots}</p>
            <p className="text-xs" style={{ color: "var(--color-ink-muted)" }}>
              Travados
            </p>
          </div>
        </div>
      </div>

      {/* Action Toolbar */}
      <div className="panel p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleAutoDistribute}
            className="btn btn-primary"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {filledSlots > 0
                ? "Completar / Redistribuir livres"
                : "Distribuir automaticamente"}
            </span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={handlePublishScale}
            className="btn btn-secondary"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {activeAssembly.status === "published"
                ? "Atualizar versão enviada"
                : "Marcar como publicada"}
            </span>
          </button>

          {changedVolunteers.length > 0 ? (
            <button
              type="button"
              onClick={() => setNotifyOpen(true)}
              className="btn"
              style={{
                backgroundColor: "var(--color-warn-soft)",
                color: "var(--color-warn)",
                borderColor: "var(--color-warn)",
              }}
            >
              <Bell className="w-4 h-4" />
              <span className="tabular-nums">
                Avisar alterados ({changedVolunteers.length})
              </span>
            </button>
          ) : null}

          <button
            type="button"
            disabled={busy}
            onClick={() => handleLockAll(true)}
            className="btn btn-ghost text-xs"
            title="Travar todos os postos atuais"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Travar todos</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleLockAll(false)}
            className="btn btn-ghost text-xs"
            title="Destravar todos os postos"
          >
            <Unlock className="w-3.5 h-3.5" />
            <span>Destravar todos</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: "var(--color-ink-muted)" }}
            />
            <input
              type="search"
              aria-label="Filtrar na escala"
              placeholder="Filtrar nome ou bloco..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="field pl-9 w-full"
            />
          </div>

          <div
            className="inline-flex rounded-md p-0.5"
            style={{
              backgroundColor: "var(--color-surface-subtle)",
              border: "1px solid var(--color-border)",
            }}
          >
            <button
              type="button"
              onClick={() => setViewMode("shift")}
              className="btn px-2.5 min-h-8 text-xs"
              style={{
                backgroundColor:
                  viewMode === "shift" ? "var(--color-surface)" : "transparent",
                color:
                  viewMode === "shift"
                    ? "var(--color-ink)"
                    : "var(--color-ink-muted)",
              }}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Por turno</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("matrix")}
              className="btn px-2.5 min-h-8 text-xs"
              style={{
                backgroundColor:
                  viewMode === "matrix" ? "var(--color-surface)" : "transparent",
                color:
                  viewMode === "matrix"
                    ? "var(--color-ink)"
                    : "var(--color-ink-muted)",
              }}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Matriz</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("compact")}
              className="btn px-2.5 min-h-8 text-xs"
              style={{
                backgroundColor:
                  viewMode === "compact" ? "var(--color-surface)" : "transparent",
                color:
                  viewMode === "compact"
                    ? "var(--color-ink)"
                    : "var(--color-ink-muted)",
              }}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span>Versão Compacta</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setChatOpen((v) => !v)}
            className={`btn px-3 min-h-8 text-xs ${
              chatOpen ? "btn-primary" : "btn-secondary"
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>Assistente IA</span>
          </button>
        </div>
      </div>

      {banner ? (
        <div
          className="panel px-4 py-3 text-sm space-y-1"
          style={{
            backgroundColor:
              banner.type === "ok"
                ? "var(--color-accent-soft)"
                : "var(--color-warn-soft)",
            color:
              banner.type === "ok" ? "var(--color-accent)" : "var(--color-warn)",
            borderColor:
              banner.type === "ok" ? "var(--color-accent)" : "var(--color-warn)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium">{banner.text}</p>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs font-semibold underline shrink-0"
            >
              Fechar
            </button>
          </div>
          {banner.details && banner.details.length > 0 ? (
            <ul className="list-disc pl-5 text-xs space-y-0.5">
              {banner.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div
        className={
          chatOpen
            ? "grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_390px] gap-4 items-start"
            : "space-y-5"
        }
      >
        <div className="min-w-0 space-y-5">
      {/* VIEW 1: BY SHIFT */}
      {viewMode === "shift" && activeShift ? (
        <div className="space-y-4">
          {/* Shift Tabs + Reserves Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {sortedShifts.map((s) => {
                const isSel = s.id === activeShift.id;
                const shiftPostsCount = posts.length;
                const shiftFilled = assignments.filter(
                  (a) => a.shift_id === s.id && a.volunteer_id
                ).length;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedShiftId(s.id)}
                    className={`btn ${isSel ? "btn-primary" : "btn-secondary"}`}
                  >
                    <span>{s.name}</span>
                    <span className="text-xs opacity-80 tabular-nums">
                      ({s.start_time}–{s.end_time}) · {shiftFilled}/{shiftPostsCount}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowReserves((v) => !v)}
              className="btn btn-secondary text-xs"
            >
              <Users className="w-3.5 h-3.5" />
              <span className="tabular-nums">
                Banco de reservas neste turno ({reservesInActiveShift.length})
              </span>
            </button>
          </div>

          {showReserves ? (
            <div className="panel p-4">
              <h2 className="text-sm font-semibold mb-2">
                Disponíveis / sem posto no turno {activeShift.name} (
                {reservesInActiveShift.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                {reservesInActiveShift.map((v) => (
                  <span
                    key={v.id}
                    className="text-xs px-2.5 py-1 rounded-full"
                    style={{
                      backgroundColor: "var(--color-surface-subtle)",
                      border: "1px solid var(--color-border)",
                    }}
                  >
                    <strong>{v.name}</strong> · {v.qualification} ·{" "}
                    {v.city_name || "—"} (
                    {volunteerShiftCount.get(v.id) ?? 0}t)
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {/* Groups Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {groups.map((grp) => {
              const grpPosts = posts.filter((p) => p.group_id === grp.id);
              return (
                <section key={grp.id} className="panel p-4">
                  <div
                    className="pb-2.5 mb-3 border-b"
                    style={{ borderColor: "var(--color-border)" }}
                  >
                    <h2 className="text-base font-semibold">{grp.name}</h2>
                    {grp.description ? (
                      <p
                        className="text-xs"
                        style={{ color: "var(--color-ink-muted)" }}
                      >
                        {grp.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    {grpPosts.map((post) => {
                      const assign =
                        assignmentMap.get(`${activeShift.id}:${post.id}`) ?? null;
                      const vol = assign?.volunteer_id
                        ? volunteerMap.get(assign.volunteer_id) ?? null
                        : null;
                      const shiftCount = vol
                        ? volunteerShiftCount.get(vol.id) ?? 0
                        : 0;
                      const validation = vol
                        ? validateVolunteerForSlot(
                            vol,
                            post,
                            activeShift,
                            assignments,
                            sortedShifts,
                            new Set([`${activeShift.id}:${post.id}`])
                          )
                        : null;

                      const matchesSearch =
                        !q ||
                        post.name.toLowerCase().includes(q) ||
                        (vol?.name.toLowerCase().includes(q) ?? false) ||
                        (vol?.city_name.toLowerCase().includes(q) ?? false);

                      return (
                        <div
                          key={post.id}
                          className="panel-subtle px-3 py-2 flex items-center justify-between gap-2"
                          style={{
                            opacity: matchesSearch ? 1 : 0.35,
                            borderColor: assign?.changed_since_publish
                              ? "var(--color-warn)"
                              : undefined,
                          }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-semibold">
                                {post.name}
                              </span>
                              {post.is_captain ? (
                                <span
                                  className="text-[11px] font-medium px-1.5 py-0.5 rounded"
                                  style={{
                                    backgroundColor: "var(--color-accent-soft)",
                                    color: "var(--color-accent)",
                                  }}
                                >
                                  Cap.
                                </span>
                              ) : null}
                              {assign?.changed_since_publish ? (
                                <span
                                  className="text-[11px] font-medium px-1.5 py-0.5 rounded"
                                  style={{
                                    backgroundColor: "var(--color-warn-soft)",
                                    color: "var(--color-warn)",
                                  }}
                                >
                                  Alterado
                                </span>
                              ) : null}
                            </div>

                            {vol ? (
                              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                <span className="text-sm font-medium truncate">
                                  {vol.name}
                                </span>
                                <span
                                  className="text-[11px] px-1.5 py-0.5 rounded-full"
                                  style={{
                                    backgroundColor: "var(--color-surface)",
                                    border: "1px solid var(--color-border)",
                                  }}
                                >
                                  {vol.qualification}
                                </span>
                                <span
                                  className="text-xs truncate"
                                  style={{ color: "var(--color-ink-muted)" }}
                                >
                                  {vol.city_name} ·{" "}
                                  <span className="tabular-nums">
                                    {shiftCount}t
                                  </span>
                                </span>
                                {validation &&
                                (!validation.valid ||
                                  validation.warnings.length > 0) ? (
                                  <span
                                    title={
                                      validation.errors[0] ??
                                      validation.warnings[0]
                                    }
                                    style={{
                                      color: !validation.valid
                                        ? "var(--color-danger)"
                                        : "var(--color-warn)",
                                    }}
                                  >
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                  </span>
                                ) : null}
                              </div>
                            ) : (
                              <p
                                className="text-xs mt-0.5"
                                style={{ color: "var(--color-warn)" }}
                              >
                                Vago
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleLock(activeShift, post)}
                              aria-label={
                                assign?.is_locked
                                  ? `Destravar ${post.name}`
                                  : `Travar ${post.name}`
                              }
                              title={
                                assign?.is_locked
                                  ? "Travado (não muda na redistribuição)"
                                  : "Destravado"
                              }
                              className="btn px-2 min-h-8"
                              style={{
                                backgroundColor: assign?.is_locked
                                  ? "var(--color-accent-soft)"
                                  : "var(--color-surface)",
                                color: assign?.is_locked
                                  ? "var(--color-accent)"
                                  : "var(--color-ink-muted)",
                                border: "1px solid var(--color-border)",
                              }}
                            >
                              {assign?.is_locked ? (
                                <Lock className="w-3.5 h-3.5" />
                              ) : (
                                <Unlock className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setSwapTarget({
                                  shift: activeShift,
                                  group: grp,
                                  post,
                                  assignment: assign,
                                })
                              }
                              className="btn btn-secondary px-2.5 min-h-8 text-xs"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5" />
                              <span>{vol ? "Trocar" : "Alocar"}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* VIEW 2: MATRIX SIDE-BY-SIDE */}
      {viewMode === "matrix" ? (
        <div
          className="table-wrapper"
          tabIndex={0}
          role="region"
          aria-label="Matriz completa de turnos e postos"
        >
          <table>
            <thead>
              <tr>
                <th>Grupo / Posto</th>
                {sortedShifts.map((s) => (
                  <th key={s.id}>
                    {s.name} ({s.start_time}–{s.end_time})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.flatMap((grp) =>
                posts
                  .filter((p) => p.group_id === grp.id)
                  .map((post) => {
                    const rowMatchesPost =
                      !q || post.name.toLowerCase().includes(q) || grp.name.toLowerCase().includes(q);
                    return (
                      <tr key={post.id}>
                        <th scope="row" className="whitespace-nowrap">
                          <span
                            className="text-xs block"
                            style={{ color: "var(--color-ink-muted)" }}
                          >
                            {grp.name}
                          </span>
                          <span className="font-semibold">{post.name}</span>
                        </th>
                        {sortedShifts.map((shift) => {
                          const assign =
                            assignmentMap.get(`${shift.id}:${post.id}`) ?? null;
                          const vol = assign?.volunteer_id
                            ? volunteerMap.get(assign.volunteer_id) ?? null
                            : null;
                          const matches =
                            rowMatchesPost ||
                            (vol?.name.toLowerCase().includes(q) ?? false);
                          return (
                            <td
                              key={shift.id}
                              style={{ opacity: matches ? 1 : 0.35 }}
                            >
                              <div className="flex items-center justify-between gap-2 min-w-44">
                                <div className="min-w-0">
                                  {vol ? (
                                    <>
                                      <p className="text-sm font-medium truncate">
                                        {vol.name}
                                      </p>
                                      <p
                                        className="text-xs truncate"
                                        style={{
                                          color: "var(--color-ink-muted)",
                                        }}
                                      >
                                        {vol.qualification} · {vol.city_name}
                                      </p>
                                    </>
                                  ) : (
                                    <span
                                      className="text-xs"
                                      style={{ color: "var(--color-warn)" }}
                                    >
                                      Vago
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleLock(shift, post)}
                                    aria-label="Alternar cadeado"
                                    className="btn btn-ghost px-1.5 min-h-7"
                                    style={{
                                      color: assign?.is_locked
                                        ? "var(--color-accent)"
                                        : "var(--color-ink-muted)",
                                    }}
                                  >
                                    {assign?.is_locked ? (
                                      <Lock className="w-3.5 h-3.5" />
                                    ) : (
                                      <Unlock className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSwapTarget({
                                        shift,
                                        group: grp,
                                        post,
                                        assignment: assign,
                                      })
                                    }
                                    className="btn btn-secondary px-2 min-h-7 text-xs"
                                  >
                                    Trocar
                                  </button>
                                </div>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* VIEW 3: COMPACT MAP */}
      {viewMode === "compact" ? (
        <CompactMapView
          shifts={shifts}
          groups={groups}
          posts={posts}
          volunteers={volunteers}
          cities={cities}
          assignments={assignments}
          search={search}
          onSelectSlot={(shift, group, post, assignment) =>
            setSwapTarget({ shift, group, post, assignment })
          }
        />
      ) : null}

      {/* Swap Logs */}
      {swapLogs.length > 0 ? (
        <section className="panel p-4">
          <button
            type="button"
            onClick={() => setShowLogs((v) => !v)}
            className="flex items-center justify-between w-full text-sm font-semibold cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <History className="w-4 h-4" style={{ color: "var(--color-ink-muted)" }} />
              <span>Histórico recente de alterações ({swapLogs.length})</span>
            </span>
            <span className="text-xs underline" style={{ color: "var(--color-ink-muted)" }}>
              {showLogs ? "Ocultar" : "Mostrar"}
            </span>
          </button>

          {showLogs ? (
            <ul className="mt-3 space-y-1.5 text-xs">
              {swapLogs.map((log) => (
                <li
                  key={log.id}
                  className="panel-subtle px-3 py-2 flex items-center justify-between gap-2"
                >
                  <span>{log.description}</span>
                  <span
                    className="shrink-0 tabular-nums"
                    style={{ color: "var(--color-ink-muted)" }}
                  >
                    {new Date(log.created_at).toLocaleString("pt-BR", {
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
        </div>

        {chatOpen ? (
          <AiScheduleChat
            assemblyId={activeAssembly.id}
            assemblyName={activeAssembly.name}
            isPublished={activeAssembly.status === "published"}
            totalSlots={totalSlots}
            lockedSlots={lockedSlots}
            volunteers={volunteers}
            onApplied={refresh}
            onClose={() => setChatOpen(false)}
          />
        ) : null}
      </div>

      {/* Surgical Swap Dialog */}
      <SwapDialog
        open={Boolean(swapTarget)}
        onClose={() => setSwapTarget(null)}
        assemblyId={activeAssembly.id}
        isPublished={activeAssembly.status === "published"}
        targetShift={swapTarget?.shift ?? null}
        targetGroup={swapTarget?.group ?? null}
        targetPost={swapTarget?.post ?? null}
        currentAssignment={swapTarget?.assignment ?? null}
        shifts={shifts}
        groups={groups}
        posts={posts}
        volunteers={volunteers}
        cities={cities}
        assignments={assignments}
        onDone={refresh}
      />

      {/* Notify Changed Volunteers Dialog */}
      <ModalDialog
        open={notifyOpen}
        onClose={() => setNotifyOpen(false)}
        title="Pessoas afetadas após publicação"
        subtitle="Apenas quem teve mudança de posto ou turno aparece aqui — você não precisa reenviar para todo mundo."
      >
        <div className="space-y-4">
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {changedVolunteers.map((v) => {
              const personalUrl =
                typeof window !== "undefined"
                  ? `${window.location.origin}/v/${v.access_token}`
                  : `/v/${v.access_token}`;
              const waUrl =
                v.phone && v.has_whatsapp
                  ? buildWhatsAppUrl(
                      v.phone,
                      buildUpdateNoticeMessage(
                        v.name,
                        activeAssembly.name,
                        personalUrl
                      )
                    )
                  : "";
              return (
                <div
                  key={v.id}
                  className="panel-subtle p-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold">{v.name}</p>
                    <p className="text-xs tabular-nums" style={{ color: "var(--color-ink-muted)" }}>
                      {v.phone || "Sem telefone"} · {v.city_name}
                    </p>
                  </div>

                  {waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-whatsapp text-xs"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Avisar no WhatsApp</span>
                    </a>
                  ) : v.phone ? (
                    <a href={buildTelUrl(v.phone)} className="btn btn-secondary text-xs">
                      <Phone className="w-3.5 h-3.5" />
                      <span>Ligar (sem WhatsApp)</span>
                    </a>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNotifyOpen(false)}
              className="btn btn-secondary"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={handleClearChangedFlags}
              className="btn btn-primary"
            >
              Marcar todos como avisados
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
