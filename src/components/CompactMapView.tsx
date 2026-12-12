"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Eye, Lock, MapPin } from "lucide-react";
import {
  Assignment,
  City,
  Group,
  Post,
  Shift,
  Volunteer,
} from "@/lib/types";
import { validateVolunteerForSlot } from "@/lib/scheduler";

interface CompactMapViewProps {
  shifts: Shift[];
  groups: Group[];
  posts: Post[];
  volunteers: Volunteer[];
  cities: City[];
  assignments: Assignment[];
  search: string;
  onSelectSlot: (
    shift: Shift,
    group: Group,
    post: Post,
    assignment: Assignment | null
  ) => void;
}

interface HoverDetails {
  shift: Shift;
  group: Group;
  post: Post;
  assignment: Assignment | null;
  volunteer: Volunteer | null;
  warnings: string[];
  errors: string[];
  x: number;
  y: number;
  fromPointer: boolean;
}

function toShortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

function toInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function CompactMapView({
  shifts,
  groups,
  posts,
  volunteers,
  cities,
  assignments,
  search,
  onSelectSlot,
}: CompactMapViewProps) {
  const [labelMode, setLabelMode] = useState<"short" | "initials">("short");
  const [highlightFilter, setHighlightFilter] = useState<string>("");
  const [hovered, setHovered] = useState<HoverDetails | null>(null);

  const sortedShifts = useMemo(
    () => [...shifts].sort((a, b) => a.sort_order - b.sort_order),
    [shifts]
  );
  const sortedGroups = useMemo(
    () => [...groups].sort((a, b) => a.sort_order - b.sort_order),
    [groups]
  );

  const volunteerMap = useMemo(
    () => new Map(volunteers.map((v) => [v.id, v])),
    [volunteers]
  );
  const assignmentMap = useMemo(() => {
    const m = new Map<string, Assignment>();
    for (const a of assignments) {
      m.set(`${a.shift_id}:${a.post_id}`, a);
    }
    return m;
  }, [assignments]);

  const shiftMap = useMemo(
    () => new Map(sortedShifts.map((s) => [s.id, s])),
    [sortedShifts]
  );
  const postMap = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);

  const volunteerAssignmentsMap = useMemo(() => {
    const m = new Map<string, Array<{ shift: Shift; post: Post }>>();
    for (const a of assignments) {
      if (!a.volunteer_id) continue;
      const sh = shiftMap.get(a.shift_id);
      const po = postMap.get(a.post_id);
      if (!sh || !po) continue;
      const list = m.get(a.volunteer_id) ?? [];
      list.push({ shift: sh, post: po });
      m.set(a.volunteer_id, list);
    }
    for (const list of m.values()) {
      list.sort((a, b) => a.shift.sort_order - b.shift.sort_order);
    }
    return m;
  }, [assignments, shiftMap, postMap]);

  const cityOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of cities) {
      if (c.name.trim()) set.add(c.name.trim());
    }
    for (const v of volunteers) {
      if (v.city_name.trim()) set.add(v.city_name.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [cities, volunteers]);

  const congrOptions = useMemo(() => {
    const set = new Set<string>();
    for (const v of volunteers) {
      if (v.congregation.trim()) set.add(v.congregation.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [volunteers]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setHovered(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const q = search.trim().toLowerCase();
  const hoveredVolId = hovered?.volunteer?.id ?? null;
  const hoveredVolShifts = hoveredVolId
    ? volunteerAssignmentsMap.get(hoveredVolId) ?? []
    : [];

  // Clamp floating card within viewport
  const cardWidth = 310;
  const cardHeight = 190;
  const clampedLeft =
    hovered && typeof window !== "undefined"
      ? Math.min(Math.max(12, hovered.x + 14), window.innerWidth - cardWidth - 12)
      : 12;
  const clampedTop =
    hovered && typeof window !== "undefined"
      ? hovered.y + cardHeight + 18 > window.innerHeight
        ? Math.max(12, hovered.y - cardHeight - 10)
        : hovered.y + 14
      : 12;

  return (
    <div className="space-y-3">
      {/* Legend + Compact Controls */}
      <div className="panel p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold mr-1" style={{ color: "var(--color-ink-muted)" }}>
            Legenda:
          </span>
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded"
            style={{
              backgroundColor: "var(--color-accent-soft)",
              color: "var(--color-accent)",
              border: "1px solid var(--color-accent)",
            }}
          >
            <Lock className="w-3 h-3" />
            Travado
          </span>
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded"
            style={{
              backgroundColor: "var(--color-surface)",
              color: "var(--color-ink)",
              border: "1px solid var(--color-border-strong)",
            }}
          >
            1 turno
          </span>
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded"
            style={{
              backgroundColor: "var(--color-double-soft)",
              color: "var(--color-double)",
              border: "1px solid var(--color-double)",
            }}
          >
            Dobrando (2t)
          </span>
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded"
            style={{
              backgroundColor: "var(--color-warn-soft)",
              color: "var(--color-warn)",
              border: "1px solid var(--color-warn)",
            }}
          >
            Alterado
          </span>
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded"
            style={{
              backgroundColor: "var(--color-danger-soft)",
              color: "var(--color-danger)",
              border: "1px solid var(--color-danger)",
            }}
          >
            Vago / Alerta
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <MapPin
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: "var(--color-ink-muted)" }}
            />
            <select
              aria-label="Destacar cidade ou congregação"
              value={highlightFilter}
              onChange={(e) => setHighlightFilter(e.target.value)}
              className="field min-h-8 text-xs max-w-52"
            >
              <option value="">Destacar cidade ou congregação...</option>
              {cityOptions.map((c) => (
                <option key={`city:${c}`} value={`city:${c}`}>
                  Cidade: {c}
                </option>
              ))}
              {congrOptions.map((cg) => (
                <option key={`congr:${cg}`} value={`congr:${cg}`}>
                  Congregação: {cg}
                </option>
              ))}
            </select>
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
              onClick={() => setLabelMode("short")}
              className="btn px-2 min-h-7 text-xs"
              style={{
                backgroundColor:
                  labelMode === "short" ? "var(--color-surface)" : "transparent",
                color:
                  labelMode === "short"
                    ? "var(--color-ink)"
                    : "var(--color-ink-muted)",
              }}
            >
              Nome curto
            </button>
            <button
              type="button"
              onClick={() => setLabelMode("initials")}
              className="btn px-2 min-h-7 text-xs"
              style={{
                backgroundColor:
                  labelMode === "initials" ? "var(--color-surface)" : "transparent",
                color:
                  labelMode === "initials"
                    ? "var(--color-ink)"
                    : "var(--color-ink-muted)",
              }}
            >
              Iniciais
            </button>
          </div>
        </div>
      </div>

      {/* Sticky Inspector Bar */}
      <div
        className="panel-subtle px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2 min-h-10"
        aria-live="polite"
      >
        {hovered ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            <span className="font-semibold" style={{ color: "var(--color-accent)" }}>
              {hovered.shift.name} ({hovered.shift.start_time}–{hovered.shift.end_time}) ·{" "}
              {hovered.group.name} · {hovered.post.name}
            </span>
            {hovered.volunteer ? (
              <>
                <span className="font-semibold">
                  {hovered.volunteer.name} ({hovered.volunteer.qualification})
                </span>
                <span style={{ color: "var(--color-ink-muted)" }}>
                  {hovered.volunteer.congregation
                    ? `Congr. ${hovered.volunteer.congregation} · `
                    : ""}
                  {hovered.volunteer.city_name || "Sem cidade"}
                </span>
                {hoveredVolShifts.length > 1 ? (
                  <span style={{ color: "var(--color-double)" }} className="font-medium">
                    Turnos hoje:{" "}
                    {hoveredVolShifts
                      .map((x) => `${x.shift.name} (${x.post.name})`)
                      .join(" + ")}
                  </span>
                ) : null}
                {hovered.volunteer.notes ? (
                  <span style={{ color: "var(--color-warn)" }}>
                    Obs.: {hovered.volunteer.notes}
                  </span>
                ) : null}
              </>
            ) : (
              <span style={{ color: "var(--color-danger)" }} className="font-medium">
                Posto vago — clique para alocar alguém
              </span>
            )}
          </div>
        ) : (
          <span
            className="inline-flex items-center gap-1.5"
            style={{ color: "var(--color-ink-muted)" }}
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span>
              Passe o mouse sobre qualquer célula para ver todos os detalhes (e onde a
              pessoa dobra nos outros turnos), ou clique para trocar.
            </span>
          </span>
        )}
      </div>

      {/* High-density 6-group compact grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {sortedGroups.map((grp) => {
          const grpPosts = posts
            .filter((p) => p.group_id === grp.id)
            .sort((a, b) => a.sort_order - b.sort_order);

          return (
            <section key={grp.id} className="panel overflow-hidden">
              <div
                className="px-3 py-1.5 border-b flex items-center justify-between gap-2"
                style={{
                  backgroundColor: "var(--color-surface-subtle)",
                  borderColor: "var(--color-border)",
                }}
              >
                <h2 className="text-xs font-semibold truncate">
                  {grp.name}
                  {grp.description ? (
                    <span
                      className="font-normal ml-1.5"
                      style={{ color: "var(--color-ink-muted)" }}
                    >
                      — {grp.description}
                    </span>
                  ) : null}
                </h2>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr
                      style={{
                        backgroundColor: "var(--color-bg)",
                        borderBottom: "1px solid var(--color-border)",
                      }}
                    >
                      <th
                        className="text-left font-semibold px-2.5 py-1.5 w-28"
                        style={{ color: "var(--color-ink-muted)" }}
                      >
                        Posto
                      </th>
                      {sortedShifts.map((s) => (
                        <th
                          key={s.id}
                          className="text-left font-semibold px-1.5 py-1.5"
                          style={{ color: "var(--color-ink-muted)" }}
                        >
                          <span>{s.name}</span>{" "}
                          <span className="font-normal opacity-80 tabular-nums">
                            {s.start_time}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {grpPosts.map((post) => {
                      const postMatchesSearch =
                        q &&
                        (post.name.toLowerCase().includes(q) ||
                          grp.name.toLowerCase().includes(q));

                      return (
                        <tr
                          key={post.id}
                          className="border-b last:border-b-0"
                          style={{ borderColor: "var(--color-border)" }}
                        >
                          <th
                            scope="row"
                            className="text-left font-medium px-2.5 py-1 whitespace-nowrap"
                          >
                            <span className="inline-flex items-center gap-1">
                              <span>{post.name}</span>
                              {post.is_captain ? (
                                <span
                                  className="text-[10px] font-semibold px-1 rounded"
                                  style={{
                                    backgroundColor: "var(--color-accent-soft)",
                                    color: "var(--color-accent)",
                                  }}
                                >
                                  C
                                </span>
                              ) : null}
                            </span>
                          </th>

                          {sortedShifts.map((shift) => {
                            const assign =
                              assignmentMap.get(`${shift.id}:${post.id}`) ?? null;
                            const vol = assign?.volunteer_id
                              ? volunteerMap.get(assign.volunteer_id) ?? null
                              : null;
                            const volShifts = vol
                              ? volunteerAssignmentsMap.get(vol.id) ?? []
                              : [];
                            const isDoubling = volShifts.length >= 2;

                            const validation = vol
                              ? validateVolunteerForSlot(
                                  vol,
                                  post,
                                  shift,
                                  assignments,
                                  sortedShifts,
                                  new Set([`${shift.id}:${post.id}`])
                                )
                              : null;

                            const hasError = !vol || (validation ? !validation.valid : false);
                            const hasChanged = Boolean(assign?.changed_since_publish);
                            const isLocked = Boolean(assign?.is_locked);

                            // Determine color coding priority
                            let bg = "var(--color-surface)";
                            let fg = "var(--color-ink)";
                            let border = "var(--color-border)";

                            if (hasError) {
                              bg = "var(--color-danger-soft)";
                              fg = "var(--color-danger)";
                              border = "var(--color-danger)";
                            } else if (hasChanged) {
                              bg = "var(--color-warn-soft)";
                              fg = "var(--color-warn)";
                              border = "var(--color-warn)";
                            } else if (isLocked) {
                              bg = "var(--color-accent-soft)";
                              fg = "var(--color-accent)";
                              border = "var(--color-accent)";
                            } else if (isDoubling) {
                              bg = "var(--color-double-soft)";
                              fg = "var(--color-double)";
                              border = "var(--color-double)";
                            }

                            // Highlight filter & search dimming
                            let matchesHighlight = true;
                            if (highlightFilter) {
                              if (!vol) {
                                matchesHighlight = false;
                              } else if (highlightFilter.startsWith("city:")) {
                                matchesHighlight =
                                  vol.city_name.trim() === highlightFilter.slice(5);
                              } else if (highlightFilter.startsWith("congr:")) {
                                matchesHighlight =
                                  vol.congregation.trim() === highlightFilter.slice(6);
                              }
                            }

                            const matchesSearch =
                              !q ||
                              postMatchesSearch ||
                              (vol?.name.toLowerCase().includes(q) ?? false) ||
                              (vol?.city_name.toLowerCase().includes(q) ?? false) ||
                              (vol?.congregation.toLowerCase().includes(q) ?? false);

                            const isDimmed = !matchesHighlight || !matchesSearch;
                            const isSameHoveredPerson =
                              Boolean(hoveredVolId) && vol?.id === hoveredVolId;

                            const displayLabel = vol
                              ? labelMode === "initials"
                                ? toInitials(vol.name)
                                : toShortName(vol.name)
                              : "Vago";

                            return (
                              <td key={shift.id} className="px-1 py-1">
                                <button
                                  type="button"
                                  onClick={() => onSelectSlot(shift, grp, post, assign)}
                                  onMouseEnter={(e) => {
                                    setHovered({
                                      shift,
                                      group: grp,
                                      post,
                                      assignment: assign,
                                      volunteer: vol,
                                      warnings: validation?.warnings ?? [],
                                      errors: validation?.errors ?? [],
                                      x: e.clientX,
                                      y: e.clientY,
                                      fromPointer: true,
                                    });
                                  }}
                                  onMouseMove={(e) => {
                                    setHovered((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            x: e.clientX,
                                            y: e.clientY,
                                            fromPointer: true,
                                          }
                                        : null
                                    );
                                  }}
                                  onMouseLeave={() => setHovered(null)}
                                  onFocus={(e) => {
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    setHovered({
                                      shift,
                                      group: grp,
                                      post,
                                      assignment: assign,
                                      volunteer: vol,
                                      warnings: validation?.warnings ?? [],
                                      errors: validation?.errors ?? [],
                                      x: rect.left,
                                      y: rect.bottom,
                                      fromPointer: false,
                                    });
                                  }}
                                  onBlur={() => setHovered(null)}
                                  aria-label={`${shift.name} ${grp.name} ${post.name}: ${
                                    vol ? vol.name : "Vago"
                                  }`}
                                  className="w-full min-h-7 px-1.5 py-0.5 rounded flex items-center justify-between gap-1 text-left cursor-pointer"
                                  style={{
                                    backgroundColor: bg,
                                    color: fg,
                                    border: `1px solid ${border}`,
                                    opacity: isDimmed ? 0.25 : 1,
                                    outline: isSameHoveredPerson
                                      ? "2px solid var(--color-accent)"
                                      : highlightFilter && matchesHighlight
                                        ? "2px solid var(--color-ink)"
                                        : undefined,
                                    outlineOffset: "1px",
                                  }}
                                >
                                  <span className="truncate font-medium">
                                    {displayLabel}
                                  </span>
                                  <span className="inline-flex items-center gap-0.5 shrink-0">
                                    {isLocked ? <Lock className="w-2.5 h-2.5" /> : null}
                                    {validation &&
                                    (!validation.valid || validation.warnings.length > 0) ? (
                                      <AlertTriangle className="w-2.5 h-2.5" />
                                    ) : null}
                                    {isDoubling && !hasError ? (
                                      <span className="text-[10px] font-semibold tabular-nums">
                                        2t
                                      </span>
                                    ) : null}
                                  </span>
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>

      {/* Desktop Floating Hover Preview Card */}
      {hovered && hovered.fromPointer ? (
        <div
          role="tooltip"
          className="hidden md:block fixed z-50 pointer-events-none panel p-3 text-xs space-y-1.5"
          style={{
            left: `${clampedLeft}px`,
            top: `${clampedTop}px`,
            width: `${cardWidth}px`,
            boxShadow: "var(--shadow-md)",
            borderColor: "var(--color-border-strong)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold" style={{ color: "var(--color-accent)" }}>
              {hovered.shift.name} · {hovered.shift.start_time}–{hovered.shift.end_time}
            </span>
            {hovered.assignment?.is_locked ? (
              <span
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-medium"
                style={{
                  backgroundColor: "var(--color-accent-soft)",
                  color: "var(--color-accent)",
                }}
              >
                <Lock className="w-2.5 h-2.5" />
                Travado
              </span>
            ) : null}
          </div>

          <p style={{ color: "var(--color-ink-muted)" }}>
            {hovered.group.name} · <strong style={{ color: "var(--color-ink)" }}>{hovered.post.name}</strong>
          </p>

          {hovered.volunteer ? (
            <>
              <div
                className="pt-1.5 border-t space-y-0.5"
                style={{ borderColor: "var(--color-border)" }}
              >
                <p className="text-sm font-semibold">
                  {hovered.volunteer.name}{" "}
                  <span className="text-xs font-normal" style={{ color: "var(--color-ink-muted)" }}>
                    ({hovered.volunteer.qualification})
                  </span>
                </p>
                <p style={{ color: "var(--color-ink-muted)" }}>
                  {hovered.volunteer.city_name || "Sem cidade"}
                  {hovered.volunteer.congregation
                    ? ` · Congr. ${hovered.volunteer.congregation}`
                    : ""}
                </p>
                {hovered.volunteer.phone ? (
                  <p className="tabular-nums" style={{ color: "var(--color-ink-muted)" }}>
                    {hovered.volunteer.phone}
                    {!hovered.volunteer.has_whatsapp ? " (sem WhatsApp)" : ""}
                  </p>
                ) : null}
              </div>

              {hoveredVolShifts.length > 0 ? (
                <div
                  className="pt-1.5 border-t"
                  style={{ borderColor: "var(--color-border)" }}
                >
                  <p className="font-semibold" style={{ color: "var(--color-ink-muted)" }}>
                    Escala hoje ({hoveredVolShifts.length} turno
                    {hoveredVolShifts.length > 1 ? "s" : ""}):
                  </p>
                  <ul className="mt-0.5 space-y-0.5">
                    {hoveredVolShifts.map((item) => (
                      <li key={`${item.shift.id}:${item.post.id}`}>
                        • {item.shift.name}: {item.post.name}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {hovered.volunteer.notes ? (
                <p style={{ color: "var(--color-warn)" }}>
                  Obs.: {hovered.volunteer.notes}
                </p>
              ) : null}

              {hovered.errors.length > 0 || hovered.warnings.length > 0 ? (
                <p
                  className="font-medium"
                  style={{
                    color:
                      hovered.errors.length > 0
                        ? "var(--color-danger)"
                        : "var(--color-warn)",
                  }}
                >
                  {hovered.errors[0] ?? hovered.warnings[0]}
                </p>
              ) : null}
            </>
          ) : (
            <p className="font-medium" style={{ color: "var(--color-danger)" }}>
              Posto vago. Clique para alocar um voluntário.
            </p>
          )}

          <p className="pt-1 text-[11px]" style={{ color: "var(--color-ink-muted)" }}>
            Clique na célula para trocar ou travar.
          </p>
        </div>
      ) : null}
    </div>
  );
}
