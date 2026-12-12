"use client";

import React, { useMemo, useState } from "react";
import { ArrowLeftRight, Lock, Search, UserMinus, UserPlus, AlertTriangle } from "lucide-react";
import { ModalDialog } from "./ModalDialog";
import {
  Assignment,
  City,
  Group,
  Post,
  Shift,
  Volunteer,
} from "@/lib/types";
import {
  findCompatibleSwapCandidates,
  validateVolunteerForSlot,
} from "@/lib/scheduler";
import { getSupabaseClient } from "@/lib/supabase";

interface SwapDialogProps {
  open: boolean;
  onClose: () => void;
  assemblyId: string;
  isPublished: boolean;
  targetShift: Shift | null;
  targetGroup: Group | null;
  targetPost: Post | null;
  currentAssignment: Assignment | null;
  shifts: Shift[];
  groups: Group[];
  posts: Post[];
  volunteers: Volunteer[];
  cities: City[];
  assignments: Assignment[];
  onDone: () => Promise<void>;
}

export function SwapDialog({
  open,
  onClose,
  assemblyId,
  isPublished,
  targetShift,
  targetGroup,
  targetPost,
  currentAssignment,
  shifts,
  groups,
  posts,
  volunteers,
  cities,
  assignments,
  onDone,
}: SwapDialogProps) {
  const currentVolunteer = useMemo(
    () =>
      currentAssignment?.volunteer_id
        ? volunteers.find((v) => v.id === currentAssignment.volunteer_id) ?? null
        : null,
    [currentAssignment, volunteers]
  );

  const [tab, setTab] = useState<"swap" | "free">(
    currentVolunteer ? "swap" : "free"
  );
  const [search, setSearch] = useState("");
  const [shiftFilter, setShiftFilter] = useState<string>("all");
  const [lockAfter, setLockAfter] = useState(true);
  const [showAllManual, setShowAllManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset tab when target changes
  React.useEffect(() => {
    if (open) {
      setTab(currentVolunteer ? "swap" : "free");
      setSearch("");
      setShiftFilter("all");
      setLockAfter(true);
      setShowAllManual(false);
      setError(null);
    }
  }, [open, currentVolunteer]);

  const { freeCandidates, swapCandidates } = useMemo(() => {
    if (!targetShift || !targetPost) {
      return { freeCandidates: [], swapCandidates: [] };
    }
    return findCompatibleSwapCandidates({
      targetSlot: { shift_id: targetShift.id, post_id: targetPost.id },
      targetVolunteer: currentVolunteer,
      shifts,
      groups,
      posts,
      volunteers,
      cities,
      assignments,
    });
  }, [
    targetShift,
    targetPost,
    currentVolunteer,
    shifts,
    groups,
    posts,
    volunteers,
    cities,
    assignments,
  ]);

  const sortedShifts = useMemo(
    () => [...shifts].sort((a, b) => a.sort_order - b.sort_order),
    [shifts]
  );

  if (!targetShift || !targetPost || !targetGroup) return null;

  const q = search.trim().toLowerCase();

  const filteredSwaps = swapCandidates.filter((c) => {
    if (shiftFilter === "same" && c.shift.id !== targetShift.id) return false;
    if (shiftFilter !== "all" && shiftFilter !== "same" && c.shift.id !== shiftFilter) {
      return false;
    }
    if (q) {
      const hay =
        `${c.volunteer.name} ${c.volunteer.city_name} ${c.group.name} ${c.post.name} ${c.shift.name}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const filteredFree = freeCandidates.filter((c) => {
    if (!q) return true;
    const hay =
      `${c.volunteer.name} ${c.volunteer.city_name} ${c.volunteer.congregation}`.toLowerCase();
    return hay.includes(q);
  });

  const manualAll = showAllManual
    ? volunteers
        .filter((v) => !currentVolunteer || v.id !== currentVolunteer.id)
        .filter((v) => {
          if (!q) return true;
          return `${v.name} ${v.city_name}`.toLowerCase().includes(q);
        })
        .map((v) => ({
          volunteer: v,
          check: validateVolunteerForSlot(
            v,
            targetPost,
            targetShift,
            assignments,
            sortedShifts,
            new Set([`${targetShift.id}:${targetPost.id}`])
          ),
        }))
    : [];

  async function executeSwapWith(candidate: (typeof swapCandidates)[number]) {
    if (!targetShift || !targetPost || !currentVolunteer) return;
    setBusy(true);
    setError(null);

    try {
      const supabase = getSupabaseClient();
      const nowIso = new Date().toISOString();

      // Upsert target slot with candidate's volunteer
      const { error: err1 } = await supabase.from("assignments").upsert(
        {
          assembly_id: assemblyId,
          shift_id: targetShift.id,
          post_id: targetPost.id,
          volunteer_id: candidate.volunteer.id,
          is_locked: lockAfter,
          changed_since_publish: isPublished,
          updated_at: nowIso,
        },
        { onConflict: "shift_id,post_id" }
      );
      if (err1) throw err1;

      // Update candidate's slot with currentVolunteer
      const { error: err2 } = await supabase.from("assignments").upsert(
        {
          assembly_id: assemblyId,
          shift_id: candidate.shift.id,
          post_id: candidate.post.id,
          volunteer_id: currentVolunteer.id,
          is_locked: lockAfter,
          changed_since_publish: isPublished,
          updated_at: nowIso,
        },
        { onConflict: "shift_id,post_id" }
      );
      if (err2) throw err2;

      // Log swap
      await supabase.from("swap_logs").insert({
        assembly_id: assemblyId,
        description: `Troca 1-para-1: ${currentVolunteer.name} (${targetShift.name} · ${targetPost.name}) ↔ ${candidate.volunteer.name} (${candidate.shift.name} · ${candidate.post.name})`,
        affected_volunteer_ids: [currentVolunteer.id, candidate.volunteer.id],
      });

      await onDone();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao realizar troca.");
    } finally {
      setBusy(false);
    }
  }

  async function executeReplaceWith(newVolunteer: Volunteer) {
    if (!targetShift || !targetPost) return;
    setBusy(true);
    setError(null);

    try {
      const supabase = getSupabaseClient();
      const nowIso = new Date().toISOString();

      const { error: err } = await supabase.from("assignments").upsert(
        {
          assembly_id: assemblyId,
          shift_id: targetShift.id,
          post_id: targetPost.id,
          volunteer_id: newVolunteer.id,
          is_locked: lockAfter,
          changed_since_publish: isPublished,
          updated_at: nowIso,
        },
        { onConflict: "shift_id,post_id" }
      );
      if (err) throw err;

      const affected = [newVolunteer.id];
      if (currentVolunteer) affected.push(currentVolunteer.id);

      await supabase.from("swap_logs").insert({
        assembly_id: assemblyId,
        description: currentVolunteer
          ? `Substituição em ${targetShift.name} · ${targetPost.name}: saiu ${currentVolunteer.name}, entrou ${newVolunteer.name}`
          : `Alocação em ${targetShift.name} · ${targetPost.name}: ${newVolunteer.name}`,
        affected_volunteer_ids: affected,
      });

      await onDone();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao atribuir voluntário.");
    } finally {
      setBusy(false);
    }
  }

  async function executeClearSlot() {
    if (!targetShift || !targetPost || !currentVolunteer) return;
    setBusy(true);
    setError(null);
    try {
      const supabase = getSupabaseClient();
      await supabase.from("assignments").upsert(
        {
          assembly_id: assemblyId,
          shift_id: targetShift.id,
          post_id: targetPost.id,
          volunteer_id: null,
          is_locked: false,
          changed_since_publish: isPublished,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "shift_id,post_id" }
      );

      await supabase.from("swap_logs").insert({
        assembly_id: assemblyId,
        description: `Posto esvaziado (${targetShift.name} · ${targetPost.name}): removido ${currentVolunteer.name}`,
        affected_volunteer_ids: [currentVolunteer.id],
      });

      await onDone();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao esvaziar posto.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={`Ajustar posto: ${targetPost.name}`}
      subtitle={`${targetShift.name} (${targetShift.start_time}–${targetShift.end_time}) · ${targetGroup.name}`}
    >
      <div className="space-y-4">
        {/* Current volunteer summary */}
        <div className="panel-subtle p-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs" style={{ color: "var(--color-ink-muted)" }}>
              Ocupante atual
            </p>
            {currentVolunteer ? (
              <p className="text-sm font-semibold">
                {currentVolunteer.name}{" "}
                <span className="font-normal" style={{ color: "var(--color-ink-muted)" }}>
                  ({currentVolunteer.qualification} · {currentVolunteer.city_name || "sem cidade"})
                </span>
              </p>
            ) : (
              <p className="text-sm font-medium" style={{ color: "var(--color-warn)" }}>
                Vago (sem voluntário)
              </p>
            )}
          </div>

          {currentVolunteer ? (
            <button
              type="button"
              disabled={busy}
              onClick={executeClearSlot}
              className="btn btn-danger text-xs"
            >
              <UserMinus className="w-3.5 h-3.5" />
              <span>Esvaziar posto</span>
            </button>
          ) : null}
        </div>

        {/* Lock after option */}
        <label
          className="flex items-center gap-2 text-sm p-2.5 rounded-md cursor-pointer"
          style={{
            backgroundColor: "var(--color-accent-soft)",
            color: "var(--color-accent)",
          }}
        >
          <input
            type="checkbox"
            checked={lockAfter}
            onChange={(e) => setLockAfter(e.target.checked)}
          />
          <Lock className="w-4 h-4 shrink-0" />
          <span className="font-medium">
            Travar (cadeado) após concluir — evita mexer nestas pessoas novamente
          </span>
        </label>

        {error ? (
          <div
            className="p-3 rounded-md text-sm"
            style={{
              backgroundColor: "var(--color-danger-soft)",
              color: "var(--color-danger)",
            }}
          >
            {error}
          </div>
        ) : null}

        {/* Mode tabs */}
        <div
          className="flex items-center gap-2 border-b pb-2"
          style={{ borderColor: "var(--color-border)" }}
        >
          {currentVolunteer ? (
            <button
              type="button"
              onClick={() => setTab("swap")}
              className={`btn text-xs ${tab === "swap" ? "btn-primary" : "btn-secondary"}`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Troca 1-para-1 ({swapCandidates.length})</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setTab("free")}
            className={`btn text-xs ${tab === "free" ? "btn-primary" : "btn-secondary"}`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Substituir por livre ({freeCandidates.length})</span>
          </button>
        </div>

        {/* Search & shift filter */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-44">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: "var(--color-ink-muted)" }}
            />
            <input
              type="search"
              autoFocus
              placeholder="Buscar nome, bloco ou cidade..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="field w-full pl-9"
            />
          </div>

          {tab === "swap" ? (
            <select
              aria-label="Filtrar turno da troca"
              value={shiftFilter}
              onChange={(e) => setShiftFilter(e.target.value)}
              className="field"
            >
              <option value="all">Todos os turnos</option>
              <option value="same">Mesmo turno ({targetShift.name})</option>
              {sortedShifts
                .filter((s) => s.id !== targetShift.id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          ) : null}
        </div>

        {/* Tab content */}
        {tab === "swap" && currentVolunteer ? (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {filteredSwaps.length === 0 ? (
              <p className="text-sm py-4 text-center" style={{ color: "var(--color-ink-muted)" }}>
                Nenhuma troca 1-para-1 compatível encontrada com estes filtros (vagas
                travadas ficam protegidas). Tente a aba &ldquo;Substituir por livre&rdquo;.
              </p>
            ) : (
              filteredSwaps.map((c) => (
                <div
                  key={c.assignmentId}
                  className="panel-subtle p-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">
                      {c.volunteer.name}{" "}
                      <span
                        className="text-xs font-normal"
                        style={{ color: "var(--color-ink-muted)" }}
                      >
                        ({c.volunteer.qualification} · {c.volunteer.city_name || "—"})
                      </span>
                    </p>
                    <p className="text-xs truncate" style={{ color: "var(--color-ink-muted)" }}>
                      Está em: <strong style={{ color: "var(--color-ink)" }}>{c.shift.name}</strong> ·{" "}
                      {c.group.name} · {c.post.name} — {c.compatibilityNote}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => executeSwapWith(c)}
                    className="btn btn-primary text-xs shrink-0"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    <span>Trocar</span>
                  </button>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {filteredFree.length === 0 && !showAllManual ? (
                <p
                  className="text-sm py-4 text-center"
                  style={{ color: "var(--color-ink-muted)" }}
                >
                  Nenhum voluntário livre e compatível neste turno.
                </p>
              ) : (
                filteredFree.map((c) => (
                  <div
                    key={c.volunteer.id}
                    className="panel-subtle p-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {c.volunteer.name}{" "}
                        <span
                          className="text-xs font-normal"
                          style={{ color: "var(--color-ink-muted)" }}
                        >
                          ({c.volunteer.qualification} · {c.volunteer.city_name || "—"})
                        </span>
                      </p>
                      <p className="text-xs tabular-nums" style={{ color: "var(--color-ink-muted)" }}>
                        {c.shiftCount === 0
                          ? "Sem turno ainda"
                          : `Já tem ${c.shiftCount} turno(s)`}{" "}
                        · Cidade: {c.proximity}
                        {c.warnings.length > 0 ? ` · ${c.warnings[0]}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => executeReplaceWith(c.volunteer)}
                      className="btn btn-primary text-xs shrink-0"
                    >
                      Escolher
                    </button>
                  </div>
                ))
              )}

              {showAllManual
                ? manualAll.map(({ volunteer: v, check }) => (
                    <div
                      key={v.id}
                      className="panel-subtle p-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {v.name} ({v.qualification})
                        </p>
                        {!check.valid || check.warnings.length > 0 ? (
                          <p
                            className="text-xs flex items-center gap-1"
                            style={{
                              color: !check.valid
                                ? "var(--color-danger)"
                                : "var(--color-warn)",
                            }}
                          >
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>{check.errors[0] ?? check.warnings[0]}</span>
                          </p>
                        ) : (
                          <p className="text-xs" style={{ color: "var(--color-ink-muted)" }}>
                            Compatível
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => executeReplaceWith(v)}
                        className="btn btn-secondary text-xs shrink-0"
                      >
                        Forçar
                      </button>
                    </div>
                  ))
                : null}
            </div>

            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={showAllManual}
                onChange={(e) => setShowAllManual(e.target.checked)}
              />
              <span style={{ color: "var(--color-ink-muted)" }}>
                Mostrar todos os voluntários (inclusive com conflito/restrição)
              </span>
            </label>
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
