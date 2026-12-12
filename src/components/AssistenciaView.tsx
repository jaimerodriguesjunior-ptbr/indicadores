"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Clock,
  MessageCircle,
  RefreshCw,
  Save,
  UserCheck,
} from "lucide-react";
import { useAssemblyWorkspace } from "./AdminShell";
import { isAttendanceShift } from "@/lib/attendance";
import { getSupabaseClient } from "@/lib/supabase";
import { AttendanceCount, Volunteer } from "@/lib/types";
import {
  buildAttendanceShareMessage,
  buildWhatsAppShareUrl,
  buildWhatsAppUrl,
  formatEventDate,
} from "@/lib/whatsapp";

export function AssistenciaView() {
  const { activeAssembly, data, loading } = useAssemblyWorkspace();

  const [counts, setCounts] = useState<AttendanceCount[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loadingCounts, setLoadingCounts] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const loadCounts = useCallback(async () => {
    if (!activeAssembly) return;
    setLoadingCounts(true);
    setErrorMsg(null);
    try {
      const supabase = getSupabaseClient();
      const { data: rows, error } = await supabase
        .from("attendance_counts")
        .select("*")
        .eq("assembly_id", activeAssembly.id);

      if (error) {
        if (error.code === "PGRST205") {
          setTableMissing(true);
          setCounts([]);
          return;
        }
        throw error;
      }

      setTableMissing(false);
      const list = (rows ?? []) as AttendanceCount[];
      setCounts(list);
      setDrafts((prev) => {
        const next = { ...prev };
        for (const item of list) {
          const key = `${item.shift_id}:${item.group_id}`;
          next[key] = String(item.count);
        }
        return next;
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Erro ao carregar registros de assistência."
      );
    } finally {
      setLoadingCounts(false);
    }
  }, [activeAssembly]);

  useEffect(() => {
    loadCounts();
  }, [loadCounts]);

  useEffect(() => {
    if (!autoRefresh || !activeAssembly) return;
    const id = window.setInterval(() => {
      loadCounts();
    }, 15000);
    return () => window.clearInterval(id);
  }, [autoRefresh, activeAssembly, loadCounts]);

  const sessionShifts = useMemo(() => {
    if (!data) return [];
    return [...data.shifts]
      .filter(isAttendanceShift)
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [data]);

  const sortedGroups = useMemo(() => {
    if (!data) return [];
    return [...data.groups].sort((a, b) => a.sort_order - b.sort_order);
  }, [data]);

  const countMap = useMemo(() => {
    const m = new Map<string, AttendanceCount>();
    for (const c of counts) {
      m.set(`${c.shift_id}:${c.group_id}`, c);
    }
    return m;
  }, [counts]);

  const captainByShiftGroup = useMemo(() => {
    const m = new Map<string, Volunteer>();
    if (!data) return m;
    const volMap = new Map(data.volunteers.map((v) => [v.id, v]));
    const captainPostIds = new Map<string, string>();
    for (const p of data.posts) {
      if (p.is_captain) {
        captainPostIds.set(p.id, p.group_id);
      }
    }
    for (const a of data.assignments) {
      const groupId = captainPostIds.get(a.post_id);
      if (groupId && a.volunteer_id) {
        const vol = volMap.get(a.volunteer_id);
        if (vol) m.set(`${a.shift_id}:${groupId}`, vol);
      }
    }
    return m;
  }, [data]);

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

  async function handleSaveGroupCount(shiftId: string, groupId: string) {
    if (!activeAssembly) return;
    const key = `${shiftId}:${groupId}`;
    const raw = (drafts[key] ?? "").trim();
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setErrorMsg("Informe um número válido (0 ou maior) antes de salvar.");
      return;
    }

    setSavingKey(key);
    setErrorMsg(null);
    try {
      const supabase = getSupabaseClient();
      const existing = countMap.get(key);
      const nowIso = new Date().toISOString();
      const { data: upserted, error } = await supabase
        .from("attendance_counts")
        .upsert(
          {
            assembly_id: activeAssembly.id,
            shift_id: shiftId,
            group_id: groupId,
            count: parsed,
            reported_by_volunteer_id: existing?.reported_by_volunteer_id ?? null,
            updated_at: nowIso,
          },
          { onConflict: "shift_id,group_id" }
        )
        .select()
        .single();

      if (error) {
        if (error.code === "PGRST205") {
          setTableMissing(true);
          return;
        }
        throw error;
      }

      const savedRow = upserted as AttendanceCount;
      setCounts((prev) => {
        const others = prev.filter(
          (x) => !(x.shift_id === shiftId && x.group_id === groupId)
        );
        return [...others, savedRow];
      });
      setDrafts((prev) => ({ ...prev, [key]: String(savedRow.count) }));
      setSavedKey(key);
      setTimeout(() => {
        setSavedKey((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao salvar assistência."
      );
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold flex items-center gap-2">
            <UserCheck className="w-5 h-5" style={{ color: "var(--color-accent)" }} />
            <span>Assistência das Sessões</span>
          </h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--color-ink-muted)" }}>
            {activeAssembly.name} ({formatEventDate(activeAssembly.event_date)}) —
            acompanhe e edite os números enviados pelos capitães da manhã e da tarde.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            <span style={{ color: "var(--color-ink-muted)" }}>
              Atualização automática (15s)
            </span>
          </label>

          <button
            type="button"
            onClick={loadCounts}
            disabled={loadingCounts}
            className="btn btn-secondary"
          >
            <RefreshCw
              className={`w-4 h-4 ${loadingCounts ? "animate-spin" : ""}`}
            />
            <span>Atualizar agora</span>
          </button>
        </div>
      </div>

      {tableMissing ? (
        <div
          className="panel p-4 text-sm space-y-1.5"
          style={{
            backgroundColor: "var(--color-warn-soft)",
            borderColor: "var(--color-warn)",
            color: "var(--color-warn)",
          }}
        >
          <p className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Tabela attendance_counts ainda não foi criada no Supabase</span>
          </p>
          <p className="text-xs">
            Rode o novo bloco da tabela <code>attendance_counts</code> no SQL Editor do
            Supabase para começar a receber e editar os números dos capitães.
          </p>
        </div>
      ) : null}

      {errorMsg ? (
        <div
          className="panel p-3.5 text-sm"
          style={{
            backgroundColor: "var(--color-danger-soft)",
            borderColor: "var(--color-danger)",
            color: "var(--color-danger)",
          }}
        >
          {errorMsg}
        </div>
      ) : null}

      {sessionShifts.length === 0 ? (
        <div className="panel p-6 text-center text-sm" style={{ color: "var(--color-ink-muted)" }}>
          Nenhum turno de sessão (manhã/tarde) cadastrado para esta assembleia.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {sessionShifts.map((shift) => {
            const sessionTotal = sortedGroups.reduce((sum, grp) => {
              const rec = countMap.get(`${shift.id}:${grp.id}`);
              return sum + (rec?.count ?? 0);
            }, 0);

            const reportedCount = sortedGroups.filter((grp) =>
              countMap.has(`${shift.id}:${grp.id}`)
            ).length;

            const shareUrl = buildWhatsAppShareUrl(
              buildAttendanceShareMessage(sessionTotal)
            );

            return (
              <section key={shift.id} className="panel p-5 space-y-4">
                {/* Session Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div
                      className="inline-flex items-center gap-1.5 text-xs font-semibold"
                      style={{ color: "var(--color-accent)" }}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span className="tabular-nums">
                        {shift.start_time} às {shift.end_time}
                      </span>
                    </div>
                    <h2 className="text-lg font-semibold mt-0.5">{shift.name}</h2>
                  </div>

                  <span
                    className="text-xs font-semibold px-2.5 py-1 rounded-full tabular-nums"
                    style={{
                      backgroundColor:
                        reportedCount === sortedGroups.length && sortedGroups.length > 0
                          ? "var(--color-accent-soft)"
                          : "var(--color-surface-subtle)",
                      color:
                        reportedCount === sortedGroups.length && sortedGroups.length > 0
                          ? "var(--color-accent)"
                          : "var(--color-ink-muted)",
                    }}
                  >
                    {reportedCount} de {sortedGroups.length} grupos informaram
                  </span>
                </div>

                {/* Total Sum + WhatsApp Share Button */}
                <div
                  className="p-4 rounded-lg flex flex-wrap items-center justify-between gap-3"
                  style={{
                    backgroundColor: "var(--color-accent-soft)",
                    border: "1px solid var(--color-border)",
                  }}
                >
                  <div>
                    <p
                      className="text-xs font-semibold"
                      style={{ color: "var(--color-accent)" }}
                    >
                      Total somado da sessão
                    </p>
                    <p className="text-2xl font-semibold tabular-nums mt-0.5">
                      {sessionTotal} presentes
                    </p>
                  </div>

                  <a
                    href={shareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-whatsapp"
                    title="Abrir WhatsApp para escolher o contato e enviar o total"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Enviar no WhatsApp</span>
                  </a>
                </div>

                {/* Editable Group Rows */}
                <div className="space-y-2">
                  {sortedGroups.map((grp) => {
                    const key = `${shift.id}:${grp.id}`;
                    const record = countMap.get(key);
                    const captain = captainByShiftGroup.get(key);
                    const draftVal = drafts[key] ?? "";
                    const isSaving = savingKey === key;
                    const justSaved = savedKey === key;
                    const isDirty =
                      record !== undefined
                        ? draftVal !== String(record.count)
                        : draftVal.trim() !== "";

                    const captainWaUrl =
                      captain && captain.phone && captain.has_whatsapp
                        ? buildWhatsAppUrl(
                            captain.phone,
                            `Olá, ${captain.name}! Consegue nos informar a assistência do ${grp.name} (${shift.name}) pelo seu link?`
                          )
                        : "";

                    return (
                      <div
                        key={grp.id}
                        className="panel-subtle p-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-semibold">{grp.name}</p>
                            {record ? (
                              <span
                                className="text-[11px] font-medium px-2 py-0.5 rounded-full tabular-nums"
                                style={{
                                  backgroundColor: "var(--color-accent-soft)",
                                  color: "var(--color-accent)",
                                }}
                              >
                                Informado{" "}
                                {new Date(record.updated_at).toLocaleTimeString(
                                  "pt-BR",
                                  { hour: "2-digit", minute: "2-digit" }
                                )}
                              </span>
                            ) : (
                              <span
                                className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                                style={{
                                  backgroundColor: "var(--color-warn-soft)",
                                  color: "var(--color-warn)",
                                }}
                              >
                                Pendente
                              </span>
                            )}
                          </div>

                          <p
                            className="text-xs truncate mt-0.5"
                            style={{ color: "var(--color-ink-muted)" }}
                          >
                            {grp.description ? `${grp.description} · ` : ""}
                            Capitão: {captain ? captain.name : "Não definido"}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {captainWaUrl ? (
                            <a
                              href={captainWaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Cobrar/falar com ${captain?.name} no WhatsApp`}
                              className="btn btn-ghost px-2 min-h-9"
                              style={{ color: "var(--color-whatsapp)" }}
                            >
                              <MessageCircle className="w-4 h-4" />
                            </a>
                          ) : null}

                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            aria-label={`Assistência ${shift.name} ${grp.name}`}
                            placeholder="0"
                            value={draftVal}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [key]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleSaveGroupCount(shift.id, grp.id);
                              }
                            }}
                            className="field w-22 text-right tabular-nums font-semibold"
                          />

                          <button
                            type="button"
                            disabled={isSaving || draftVal.trim() === ""}
                            onClick={() => handleSaveGroupCount(shift.id, grp.id)}
                            className={`btn px-2.5 text-xs ${
                              isDirty ? "btn-primary" : "btn-secondary"
                            }`}
                          >
                            {justSaved ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Save className="w-3.5 h-3.5" />
                            )}
                            <span>{justSaved ? "Salvo" : "Salvar"}</span>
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
      )}
    </div>
  );
}
