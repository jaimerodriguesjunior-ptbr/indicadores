"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  ExternalLink,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  Save,
  Search,
  UserCheck,
  Users,
} from "lucide-react";
import { isAttendanceShift } from "@/lib/attendance";
import { getSupabaseClient } from "@/lib/supabase";
import {
  AssemblyFullData,
  AttendanceCount,
  Qualification,
  Volunteer,
} from "@/lib/types";
import {
  buildAttendanceShareMessage,
  buildTelUrl,
  buildWhatsAppShareUrl,
  buildWhatsAppUrl,
  formatEventDate,
} from "@/lib/whatsapp";

const QUAL_LABELS: Record<Qualification, string> = {
  A: "A",
  SM: "SM",
  PE: "PE",
};

interface MesaPanelViewProps {
  initialData: AssemblyFullData;
}

export function MesaPanelView({ initialData }: MesaPanelViewProps) {
  const [tab, setTab] = useState<"assistencia" | "voluntarios">("assistencia");
  const [data] = useState<AssemblyFullData>(initialData);

  // Attendance state
  const [counts, setCounts] = useState<AttendanceCount[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loadingCounts, setLoadingCounts] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Volunteers filter state
  const [volSearch, setVolSearch] = useState("");
  const [freeInShiftId, setFreeInShiftId] = useState<string>("all");

  const loadCounts = useCallback(async () => {
    setLoadingCounts(true);
    setErrorMsg(null);
    try {
      const supabase = getSupabaseClient();
      const { data: rows, error } = await supabase
        .from("attendance_counts")
        .select("*")
        .eq("assembly_id", data.assembly.id);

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
  }, [data.assembly.id]);

  useEffect(() => {
    loadCounts();
  }, [loadCounts]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      loadCounts();
    }, 15000);
    return () => window.clearInterval(id);
  }, [autoRefresh, loadCounts]);

  const sortedShifts = useMemo(
    () => [...data.shifts].sort((a, b) => a.sort_order - b.sort_order),
    [data.shifts]
  );

  const sessionShifts = useMemo(
    () => sortedShifts.filter(isAttendanceShift),
    [sortedShifts]
  );

  const sortedGroups = useMemo(
    () => [...data.groups].sort((a, b) => a.sort_order - b.sort_order),
    [data.groups]
  );

  const countMap = useMemo(() => {
    const m = new Map<string, AttendanceCount>();
    for (const c of counts) {
      m.set(`${c.shift_id}:${c.group_id}`, c);
    }
    return m;
  }, [counts]);

  const captainByShiftGroup = useMemo(() => {
    const m = new Map<string, Volunteer>();
    const volMap = new Map(data.volunteers.map((v) => [v.id, v]));
    const captainPostIds = new Map<string, string>();
    for (const p of data.posts) {
      if (p.is_captain) captainPostIds.set(p.id, p.group_id);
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

  const volunteerAssignmentsMap = useMemo(() => {
    const shiftMap = new Map(sortedShifts.map((s) => [s.id, s]));
    const postMap = new Map(data.posts.map((p) => [p.id, p]));
    const groupMap = new Map(data.groups.map((g) => [g.id, g]));
    const m = new Map<
      string,
      Array<{ shiftId: string; shiftName: string; groupName: string; postName: string; sortOrder: number }>
    >();

    for (const a of data.assignments) {
      if (!a.volunteer_id) continue;
      const sh = shiftMap.get(a.shift_id);
      const po = postMap.get(a.post_id);
      const gr = po ? groupMap.get(po.group_id) : undefined;
      if (!sh || !po || !gr) continue;
      const list = m.get(a.volunteer_id) ?? [];
      list.push({
        shiftId: sh.id,
        shiftName: sh.name,
        groupName: gr.name,
        postName: po.name,
        sortOrder: sh.sort_order,
      });
      m.set(a.volunteer_id, list);
    }

    for (const list of m.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder);
    }
    return m;
  }, [data.assignments, data.groups, data.posts, sortedShifts]);

  const filteredVolunteers = useMemo(() => {
    const q = volSearch.trim().toLowerCase();
    return data.volunteers.filter((v) => {
      const assigned = volunteerAssignmentsMap.get(v.id) ?? [];
      if (freeInShiftId !== "all") {
        const busyInShift = assigned.some((a) => a.shiftId === freeInShiftId);
        if (busyInShift) return false;
      }
      if (q) {
        const assignedText = assigned
          .map((a) => `${a.shiftName} ${a.groupName} ${a.postName}`)
          .join(" ");
        const hay =
          `${v.name} ${v.city_name} ${v.congregation} ${v.notes} ${assignedText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.volunteers, freeInShiftId, volSearch, volunteerAssignmentsMap]);

  async function handleSaveGroupCount(shiftId: string, groupId: string) {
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
            assembly_id: data.assembly.id,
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
    <div className="min-h-dvh flex flex-col">
      {/* Focused Mesa Header */}
      <header
        className="sticky top-0 z-30 border-b"
        style={{
          backgroundColor: "var(--color-surface)",
          borderColor: "var(--color-border)",
        }}
      >
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/logo.png"
              alt=""
              className="w-8 h-8 rounded-md object-cover shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold" style={{ color: "var(--color-accent)" }}>
                Painel da Mesa
              </p>
              <h1 className="text-sm sm:text-base font-semibold truncate">
                {data.assembly.name}
              </h1>
              <div
                className="flex flex-wrap items-center gap-x-3 text-xs"
                style={{ color: "var(--color-ink-muted)" }}
              >
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Calendar className="w-3 h-3" />
                  {formatEventDate(data.assembly.event_date)}
                </span>
                {data.assembly.location ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {data.assembly.location}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <nav aria-label="Abas do Painel da Mesa" className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab("assistencia")}
              className={`btn text-sm ${
                tab === "assistencia" ? "btn-primary" : "btn-secondary"
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>Assistência</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("voluntarios")}
              className={`btn text-sm ${
                tab === "voluntarios" ? "btn-primary" : "btn-secondary"
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Voluntários ({data.volunteers.length})</span>
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-5 space-y-5">
        {tab === "assistencia" ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm" style={{ color: "var(--color-ink-muted)" }}>
                Receba e some os números enviados pelos capitães da manhã e da tarde.
              </p>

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
                  className="btn btn-secondary text-xs"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingCounts ? "animate-spin" : ""}`}
                  />
                  <span>Atualizar</span>
                </button>
              </div>
            </div>

            {tableMissing ? (
              <div
                className="panel p-4 text-sm space-y-1"
                style={{
                  backgroundColor: "var(--color-warn-soft)",
                  borderColor: "var(--color-warn)",
                  color: "var(--color-warn)",
                }}
              >
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Tabela attendance_counts ainda não foi criada no Supabase.</span>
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
                            reportedCount === sortedGroups.length &&
                            sortedGroups.length > 0
                              ? "var(--color-accent-soft)"
                              : "var(--color-surface-subtle)",
                          color:
                            reportedCount === sortedGroups.length &&
                            sortedGroups.length > 0
                              ? "var(--color-accent)"
                              : "var(--color-ink-muted)",
                        }}
                      >
                        {reportedCount} de {sortedGroups.length} grupos
                      </span>
                    </div>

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
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Enviar no WhatsApp</span>
                      </a>
                    </div>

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
                                Capitão: {captain ? captain.name : "Não definido"}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {captainWaUrl ? (
                                <a
                                  href={captainWaUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={`Falar com ${captain?.name} no WhatsApp`}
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
          </div>
        ) : (
          <div className="space-y-4">
            {/* Volunteers search & reserve filter */}
            <div className="panel p-3.5 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-52">
                <Search
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: "var(--color-ink-muted)" }}
                />
                <input
                  type="search"
                  aria-label="Buscar voluntário"
                  placeholder="Buscar por nome, bloco, cidade ou congregação..."
                  value={volSearch}
                  onChange={(e) => setVolSearch(e.target.value)}
                  className="field pl-9 w-full"
                />
              </div>

              <select
                aria-label="Filtrar reservas livres no turno"
                value={freeInShiftId}
                onChange={(e) => setFreeInShiftId(e.target.value)}
                className="field"
              >
                <option value="all">Todos os voluntários ({data.volunteers.length})</option>
                {sortedShifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    Livres (reserva) no turno: {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Mobile-friendly volunteer cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredVolunteers.map((v) => {
                const assigned = volunteerAssignmentsMap.get(v.id) ?? [];
                const waUrl =
                  v.phone && v.has_whatsapp ? buildWhatsAppUrl(v.phone) : "";
                const telUrl = v.phone ? buildTelUrl(v.phone) : "";

                return (
                  <article key={v.id} className="panel p-4 flex flex-col justify-between gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="text-sm font-semibold truncate">{v.name}</h2>
                          <span
                            className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                            style={{
                              backgroundColor:
                                v.qualification === "A"
                                  ? "var(--color-accent-soft)"
                                  : "var(--color-surface-subtle)",
                              color:
                                v.qualification === "A"
                                  ? "var(--color-accent)"
                                  : "var(--color-ink)",
                            }}
                          >
                            {QUAL_LABELS[v.qualification]}
                          </span>
                          {v.can_be_captain ? (
                            <span
                              className="text-[11px] px-1.5 py-0.5 rounded"
                              style={{
                                backgroundColor: "var(--color-surface-subtle)",
                                color: "var(--color-ink-muted)",
                              }}
                            >
                              Cap.
                            </span>
                          ) : null}
                        </div>

                        <p
                          className="text-xs mt-0.5"
                          style={{ color: "var(--color-ink-muted)" }}
                        >
                          {v.congregation ? `Congr. ${v.congregation}` : ""}
                          {v.city_name ? ` · ${v.city_name}` : ""}
                        </p>

                        {v.phone ? (
                          <p
                            className="text-xs tabular-nums mt-0.5"
                            style={{ color: "var(--color-ink-muted)" }}
                          >
                            {v.phone}
                            {!v.has_whatsapp ? " (sem WhatsApp)" : ""}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <a
                          href={`/v/${v.access_token}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Abrir tela individual"
                          className="btn btn-secondary px-2 min-h-8"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        {waUrl ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-whatsapp px-2.5 min-h-8 text-xs"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>
                        ) : telUrl ? (
                          <a href={telUrl} className="btn btn-secondary px-2.5 min-h-8 text-xs">
                            <Phone className="w-3.5 h-3.5" />
                            <span>Ligar</span>
                          </a>
                        ) : null}
                      </div>
                    </div>

                    <div
                      className="pt-2 border-t text-xs"
                      style={{ borderColor: "var(--color-border)" }}
                    >
                      {assigned.length === 0 ? (
                        <span style={{ color: "var(--color-ink-muted)" }}>
                          Sem posto designado hoje
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {assigned.map((a, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded"
                              style={{
                                backgroundColor: "var(--color-surface-subtle)",
                                border: "1px solid var(--color-border)",
                              }}
                            >
                              <strong>{a.shiftName}</strong>: {a.groupName} · {a.postName}
                            </span>
                          ))}
                        </div>
                      )}
                      {v.notes ? (
                        <p className="mt-1" style={{ color: "var(--color-warn)" }}>
                          Obs.: {v.notes}
                        </p>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

