"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import { useAssemblyWorkspace } from "./AdminShell";
import { ModalDialog } from "./ModalDialog";
import { ImportVolunteersDialog } from "./ImportVolunteersDialog";
import { getSupabaseClient } from "@/lib/supabase";
import {
  inferDefaultCityProximity,
  normalizeCityName,
} from "@/lib/seed-template";
import {
  Availability,
  Proximity,
  Qualification,
  Volunteer,
} from "@/lib/types";
import {
  buildTelUrl,
  buildUniversalAccessMessage,
  buildVolunteerLinkMessage,
  buildWhatsAppShareUrl,
  buildWhatsAppUrl,
} from "@/lib/whatsapp";

const AVAILABILITY_LABELS: Record<Availability, string> = {
  todos: "Todos os turnos",
  manha: "Só manhã",
  almoco_tarde: "Almoço e tarde",
  tarde: "Só tarde",
};

const PROXIMITY_LABELS: Record<Proximity, string> = {
  local: "Local / Perto",
  media: "Média",
  distante: "Distante",
};

export function VoluntariosView() {
  const { activeAssembly, data, loading, refresh } = useAssemblyWorkspace();

  const [search, setSearch] = useState("");
  const [qualFilter, setQualFilter] = useState<string>("all");
  const [captainFilter, setCaptainFilter] = useState<string>("all");
  const [cityFilter, setCityFilter] = useState<string>("all");

  // Add/Edit Volunteer Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [vName, setVName] = useState("");
  const [vQual, setVQual] = useState<Qualification>("PE");
  const [vCaptain, setVCaptain] = useState(false);
  const [vPhone, setVPhone] = useState("");
  const [vHasWpp, setVHasWpp] = useState(true);
  const [vCongr, setVCongr] = useState("");
  const [vCity, setVCity] = useState("");
  const [vAvail, setVAvail] = useState<Availability>("todos");
  const [vNotes, setVNotes] = useState("");
  const [savingForm, setSavingForm] = useState(false);

  // Import & Links Modals
  const [importOpen, setImportOpen] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedUniversal, setCopiedUniversal] = useState<"link" | "msg" | null>(null);

  // New city input
  const [newCityName, setNewCityName] = useState("");
  const [newCityProx, setNewCityProx] = useState<Proximity>("media");

  const volunteers = data?.volunteers ?? [];
  const cities = data?.cities ?? [];

  const cityNamesInVolunteers = useMemo(() => {
    const set = new Set<string>();
    for (const v of volunteers) {
      if (v.city_name.trim()) set.add(v.city_name.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [volunteers]);

  const filteredVolunteers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return volunteers.filter((v) => {
      if (qualFilter !== "all" && v.qualification !== qualFilter) return false;
      if (captainFilter === "yes" && !v.can_be_captain) return false;
      if (captainFilter === "no" && v.can_be_captain) return false;
      if (cityFilter !== "all" && v.city_name !== cityFilter) return false;
      if (q) {
        const hay = `${v.name} ${v.congregation} ${v.city_name} ${v.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [volunteers, search, qualFilter, captainFilter, cityFilter]);

  const noWhatsappVolunteers = useMemo(
    () => volunteers.filter((v) => !v.has_whatsapp),
    [volunteers]
  );

  if (!activeAssembly) return null;

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div
          className="h-14 rounded-lg animate-pulse"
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

  function openNewVolunteer() {
    setEditingId(null);
    setVName("");
    setVQual("PE");
    setVCaptain(false);
    setVPhone("");
    setVHasWpp(true);
    setVCongr("");
    setVCity("");
    setVAvail("todos");
    setVNotes("");
    setFormOpen(true);
  }

  function openEditVolunteer(v: Volunteer) {
    setEditingId(v.id);
    setVName(v.name);
    setVQual(v.qualification);
    setVCaptain(v.can_be_captain);
    setVPhone(v.phone);
    setVHasWpp(v.has_whatsapp);
    setVCongr(v.congregation);
    setVCity(v.city_name);
    setVAvail(v.availability);
    setVNotes(v.notes);
    setFormOpen(true);
  }

  function handleQualChange(nextQual: Qualification) {
    setVQual(nextQual);
    // Ancião marcado por padrão como capitão
    if (!editingId) {
      setVCaptain(nextQual === "A");
    } else if (nextQual === "A") {
      setVCaptain(true);
    }
  }

  async function handleSaveVolunteer(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAssembly || !vName.trim()) return;
    setSavingForm(true);
    try {
      const supabase = getSupabaseClient();
      const normCity = normalizeCityName(vCity);
      let cityId: string | null = null;

      if (normCity) {
        const existingCity = cities.find(
          (c) => c.name.trim().toLowerCase() === normCity.toLowerCase()
        );
        if (existingCity) {
          cityId = existingCity.id;
        } else {
          const { data: createdCity } = await supabase
            .from("cities")
            .upsert(
              {
                name: normCity,
                proximity: inferDefaultCityProximity(normCity),
              },
              { onConflict: "name" }
            )
            .select()
            .single();
          cityId = createdCity?.id ?? null;
        }
      }

      const payload = {
        assembly_id: activeAssembly.id,
        name: vName.trim(),
        qualification: vQual,
        can_be_captain: vCaptain,
        phone: vPhone.trim(),
        has_whatsapp: vHasWpp,
        congregation: vCongr.trim(),
        city_id: cityId,
        city_name: normCity,
        availability: vAvail,
        notes: vNotes.trim(),
      };

      if (editingId) {
        const { error } = await supabase
          .from("volunteers")
          .update(payload)
          .eq("id", editingId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("volunteers").insert(payload);
        if (error) throw error;
      }

      setFormOpen(false);
      await refresh();
    } finally {
      setSavingForm(false);
    }
  }

  async function handleToggleCaptain(v: Volunteer) {
    const supabase = getSupabaseClient();
    await supabase
      .from("volunteers")
      .update({ can_be_captain: !v.can_be_captain })
      .eq("id", v.id);
    await refresh();
  }

  async function handleDeleteVolunteer(v: Volunteer) {
    if (!window.confirm(`Remover "${v.name}" da lista desta assembleia?`)) return;
    const supabase = getSupabaseClient();
    await supabase.from("volunteers").delete().eq("id", v.id);
    await refresh();
  }

  async function handleUpdateCityProximity(cityId: string, proximity: Proximity) {
    const supabase = getSupabaseClient();
    await supabase.from("cities").update({ proximity }).eq("id", cityId);
    await refresh();
  }

  async function handleAddCity(e: React.FormEvent) {
    e.preventDefault();
    const name = normalizeCityName(newCityName);
    if (!name) return;
    const supabase = getSupabaseClient();
    await supabase
      .from("cities")
      .upsert({ name, proximity: newCityProx }, { onConflict: "name" });
    setNewCityName("");
    await refresh();
  }

  function getPersonalUrl(token: string) {
    if (typeof window === "undefined") return `/v/${token}`;
    return `${window.location.origin}/v/${token}`;
  }

  async function copyPersonalUrl(v: Volunteer) {
    const url = getPersonalUrl(v.access_token);
    await navigator.clipboard.writeText(url);
    setCopiedId(v.id);
    setTimeout(() => setCopiedId((curr) => (curr === v.id ? null : curr)), 2000);
  }

  const counts = {
    total: volunteers.length,
    A: volunteers.filter((v) => v.qualification === "A").length,
    SM: volunteers.filter((v) => v.qualification === "SM").length,
    PE: volunteers.filter((v) => v.qualification === "PE").length,
    captains: volunteers.filter((v) => v.can_be_captain).length,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Voluntários &amp; Cidades</h1>
          <p className="text-sm mt-0.5 tabular-nums" style={{ color: "var(--color-ink-muted)" }}>
            {counts.total} cadastrados · {counts.A} A · {counts.SM} SM · {counts.PE} PE ·{" "}
            {counts.captains} habilitados como capitão
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="btn btn-secondary"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Importar Excel / CSV</span>
          </button>

          <button
            type="button"
            disabled={volunteers.length === 0}
            onClick={() => setLinksOpen(true)}
            className="btn btn-whatsapp"
          >
            <Send className="w-4 h-4" />
            <span>Enviar links (WhatsApp)</span>
          </button>

          <button type="button" onClick={openNewVolunteer} className="btn btn-primary">
            <Plus className="w-4 h-4" />
            <span>Novo voluntário</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="panel p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-52">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: "var(--color-ink-muted)" }}
          />
          <input
            type="search"
            aria-label="Buscar voluntário"
            placeholder="Buscar por nome, congregação, cidade ou obs..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="field w-full pl-9"
          />
        </div>

        <select
          aria-label="Filtrar por qualificação"
          value={qualFilter}
          onChange={(e) => setQualFilter(e.target.value)}
          className="field"
        >
          <option value="all">Todas qualificações</option>
          <option value="A">A — Ancião</option>
          <option value="SM">SM — Servo Ministerial</option>
          <option value="PE">PE — Publicador Exemplar</option>
        </select>

        <select
          aria-label="Filtrar por elegibilidade a capitão"
          value={captainFilter}
          onChange={(e) => setCaptainFilter(e.target.value)}
          className="field"
        >
          <option value="all">Capitão: todos</option>
          <option value="yes">Pode ser capitão</option>
          <option value="no">Não capitão</option>
        </select>

        <select
          aria-label="Filtrar por cidade"
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          className="field"
        >
          <option value="all">Todas cidades</option>
          {cityNamesInVolunteers.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      {volunteers.length === 0 ? (
        <div className="panel p-8 text-center">
          <p className="text-base font-semibold">Nenhum voluntário nesta assembleia</p>
          <p className="text-sm mt-1" style={{ color: "var(--color-ink-muted)" }}>
            Importe sua planilha do Excel/CSV ou cadastre manualmente. Anciãos (A) já
            entram marcados como capitão por padrão.
          </p>
          <div className="flex justify-center gap-2 mt-4">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="btn btn-primary"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Importar Excel / CSV</span>
            </button>
            <button type="button" onClick={openNewVolunteer} className="btn btn-secondary">
              <Plus className="w-4 h-4" />
              <span>Adicionar manualmente</span>
            </button>
          </div>
        </div>
      ) : (
        <div
          className="table-wrapper"
          tabIndex={0}
          role="region"
          aria-label="Lista de voluntários cadastrados"
        >
          <table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Qualif.</th>
                <th>Capitão</th>
                <th>Contato</th>
                <th>Congregação</th>
                <th>Cidade</th>
                <th>Horário</th>
                <th>Obs.</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredVolunteers.map((v) => {
                const waUrl =
                  v.phone && v.has_whatsapp
                    ? buildWhatsAppUrl(
                        v.phone,
                        buildVolunteerLinkMessage(
                          v.name,
                          activeAssembly.name,
                          activeAssembly.event_date,
                          getPersonalUrl(v.access_token)
                        )
                      )
                    : "";
                return (
                  <tr key={v.id}>
                    <th scope="row" className="font-medium whitespace-nowrap">
                      {v.name}
                    </th>
                    <td>
                      <span
                        className="inline-block text-xs font-semibold px-2 py-0.5 rounded-full"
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
                        {v.qualification}
                      </span>
                    </td>
                    <td>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs">
                        <input
                          type="checkbox"
                          checked={v.can_be_captain}
                          onChange={() => handleToggleCaptain(v)}
                          aria-label={`Pode ser capitão: ${v.name}`}
                        />
                        <span style={{ color: "var(--color-ink-muted)" }}>
                          {v.can_be_captain ? "Sim" : "Não"}
                        </span>
                      </label>
                    </td>
                    <td className="whitespace-nowrap tabular-nums">
                      <div className="flex items-center gap-1.5">
                        <span>{v.phone || "—"}</span>
                        {!v.has_whatsapp ? (
                          <span
                            className="text-xs px-1.5 py-0.5 rounded"
                            style={{
                              backgroundColor: "var(--color-warn-soft)",
                              color: "var(--color-warn)",
                            }}
                          >
                            Sem WhatsApp
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td>{v.congregation || "—"}</td>
                    <td>{v.city_name || "—"}</td>
                    <td className="text-xs whitespace-nowrap">
                      {AVAILABILITY_LABELS[v.availability]}
                    </td>
                    <td
                      className="text-xs max-w-44 truncate"
                      title={v.notes}
                      style={{ color: "var(--color-ink-muted)" }}
                    >
                      {v.notes || "—"}
                    </td>
                    <td>
                      <div className="flex items-center gap-1">
                        <a
                          href={`/v/${v.access_token}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Abrir tela individual do voluntário"
                          className="btn btn-ghost px-2 min-h-8"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        {waUrl ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Enviar link por WhatsApp"
                            className="btn btn-ghost px-2 min-h-8"
                            style={{ color: "var(--color-whatsapp)" }}
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openEditVolunteer(v)}
                          aria-label={`Editar ${v.name}`}
                          className="btn btn-ghost px-2 min-h-8"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteVolunteer(v)}
                          aria-label={`Excluir ${v.name}`}
                          className="btn btn-ghost px-2 min-h-8"
                          style={{ color: "var(--color-danger)" }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Cities & Proximity Section */}
      <section className="panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <MapPin className="w-4 h-4" style={{ color: "var(--color-accent)" }} />
              <span>Cidades e Proximidade do Local</span>
            </h2>
            <p className="text-sm mt-0.5" style={{ color: "var(--color-ink-muted)" }}>
              Cidades marcadas como <strong>Local / Perto</strong> são priorizadas para o
              primeiro turno (ex.: 07h30) e para eventuais dobras. Cidades{" "}
              <strong>Distantes</strong> ficam concentradas a partir do Almoço.
            </p>
          </div>

          <form onSubmit={handleAddCity} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Adicionar cidade"
              value={newCityName}
              onChange={(e) => setNewCityName(e.target.value)}
              className="field"
            />
            <select
              aria-label="Proximidade da nova cidade"
              value={newCityProx}
              onChange={(e) => setNewCityProx(e.target.value as Proximity)}
              className="field"
            >
              <option value="local">Local / Perto</option>
              <option value="media">Média</option>
              <option value="distante">Distante</option>
            </select>
            <button type="submit" className="btn btn-secondary">
              <Plus className="w-4 h-4" />
              <span>Adicionar</span>
            </button>
          </form>
        </div>

        {cities.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--color-ink-muted)" }}>
            As cidades aparecerão aqui automaticamente quando você importar ou cadastrar
            voluntários.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {cities.map((c) => (
              <div
                key={c.id}
                className="panel-subtle p-3 flex items-center justify-between gap-2"
              >
                <span className="text-sm font-medium truncate">{c.name}</span>
                <div className="flex items-center gap-1 shrink-0">
                  {(["local", "media", "distante"] as Proximity[]).map((p) => {
                    const active = c.proximity === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => handleUpdateCityProximity(c.id, p)}
                        className="px-2 py-1 rounded text-xs font-medium cursor-pointer"
                        style={{
                          backgroundColor: active
                            ? "var(--color-accent)"
                            : "var(--color-surface)",
                          color: active
                            ? "var(--color-accent-ink)"
                            : "var(--color-ink-muted)",
                          border: active
                            ? "1px solid var(--color-accent)"
                            : "1px solid var(--color-border-strong)",
                        }}
                      >
                        {p === "local" ? "Perto" : PROXIMITY_LABELS[p]}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add / Edit Volunteer Modal */}
      <ModalDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? "Editar voluntário" : "Novo voluntário"}
      >
        <form onSubmit={handleSaveVolunteer} className="space-y-3.5">
          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="vol-name">
              Nome completo
            </label>
            <input
              id="vol-name"
              type="text"
              required
              autoFocus
              value={vName}
              onChange={(e) => setVName(e.target.value)}
              className="field w-full"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1" htmlFor="vol-qual">
                Qualificação
              </label>
              <select
                id="vol-qual"
                value={vQual}
                onChange={(e) => handleQualChange(e.target.value as Qualification)}
                className="field w-full"
              >
                <option value="A">A — Ancião</option>
                <option value="SM">SM — Servo Ministerial</option>
                <option value="PE">PE — Publicador Exemplar</option>
              </select>
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={vCaptain}
                  onChange={(e) => setVCaptain(e.target.checked)}
                />
                <span>Pode servir como capitão</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1" htmlFor="vol-phone">
                Telefone
              </label>
              <input
                id="vol-phone"
                type="text"
                placeholder="(45) 99999-0000"
                value={vPhone}
                onChange={(e) => setVPhone(e.target.value)}
                className="field w-full tabular-nums"
              />
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={vHasWpp}
                  onChange={(e) => setVHasWpp(e.target.checked)}
                />
                <span>Possui WhatsApp</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1" htmlFor="vol-congr">
                Congregação
              </label>
              <input
                id="vol-congr"
                type="text"
                value={vCongr}
                onChange={(e) => setVCongr(e.target.value)}
                className="field w-full"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1" htmlFor="vol-city">
                Cidade
              </label>
              <input
                id="vol-city"
                type="text"
                list="cities-datalist"
                value={vCity}
                onChange={(e) => setVCity(e.target.value)}
                className="field w-full"
              />
              <datalist id="cities-datalist">
                {cities.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="vol-avail">
              Disponibilidade de turno
            </label>
            <select
              id="vol-avail"
              value={vAvail}
              onChange={(e) => setVAvail(e.target.value as Availability)}
              className="field w-full"
            >
              <option value="todos">Todos os turnos</option>
              <option value="manha">Somente manhã</option>
              <option value="almoco_tarde">Almoço e tarde (não manhã)</option>
              <option value="tarde">Somente tarde</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="vol-notes">
              Observações
            </label>
            <input
              id="vol-notes"
              type="text"
              placeholder="Ex.: Ficar perto da família no Bloco B"
              value={vNotes}
              onChange={(e) => setVNotes(e.target.value)}
              className="field w-full"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="btn btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={savingForm} className="btn btn-primary">
              {savingForm ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Import Dialog */}
      <ImportVolunteersDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        assemblyId={activeAssembly.id}
        existingCities={cities}
        onImported={refresh}
      />

      {/* Send Individual Links Modal */}
      <ModalDialog
        open={linksOpen}
        onClose={() => setLinksOpen(false)}
        title="Enviar links por WhatsApp"
        subtitle="Use o link único nos grupos para evitar bloqueio por envio em massa, ou envie individualmente."
      >
        <div className="space-y-4">
          {/* Universal Link Card */}
          {(() => {
            const universalUrl =
              typeof window !== "undefined"
                ? `${window.location.origin}/acesso`
                : "/acesso";
            const universalMsg = buildUniversalAccessMessage(
              activeAssembly.name,
              activeAssembly.event_date,
              universalUrl
            );
            return (
              <div
                className="p-3.5 rounded-lg space-y-2.5"
                style={{
                  backgroundColor: "var(--color-accent-soft)",
                  border: "1px solid var(--color-accent)",
                }}
              >
                <div>
                  <p
                    className="text-xs font-semibold"
                    style={{ color: "var(--color-accent)" }}
                  >
                    Link único para grupos (evita bloqueio no WhatsApp)
                  </p>
                  <p className="text-xs mt-0.5" style={{ color: "var(--color-ink-muted)" }}>
                    Envie este link único no grupo da congregação/indicadores. Cada
                    irmão digita o próprio WhatsApp e cai direto na sua tela individual.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(universalUrl);
                      setCopiedUniversal("link");
                      setTimeout(() => setCopiedUniversal(null), 2000);
                    }}
                    className="btn btn-secondary text-xs min-h-8 px-2.5"
                  >
                    {copiedUniversal === "link" ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedUniversal === "link" ? "Link copiado" : "Copiar link único"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(universalMsg);
                      setCopiedUniversal("msg");
                      setTimeout(() => setCopiedUniversal(null), 2000);
                    }}
                    className="btn btn-secondary text-xs min-h-8 px-2.5"
                  >
                    {copiedUniversal === "msg" ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedUniversal === "msg" ? "Texto copiado" : "Copiar mensagem"}
                    </span>
                  </button>

                  <a
                    href={buildWhatsAppShareUrl(universalMsg)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-whatsapp text-xs min-h-8 px-2.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Enviar no grupo</span>
                  </a>
                </div>
              </div>
            );
          })()}

          {noWhatsappVolunteers.length > 0 ? (
            <div
              className="p-3.5 rounded-md text-sm space-y-1.5"
              style={{
                backgroundColor: "var(--color-warn-soft)",
                color: "var(--color-warn)",
              }}
            >
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Avisar por ligação ou pessoalmente (sem WhatsApp):</span>
              </p>
              <ul className="space-y-1 text-xs">
                {noWhatsappVolunteers.map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      {v.name} — {v.phone || "sem telefone"}
                    </span>
                    {v.phone ? (
                      <a
                        href={buildTelUrl(v.phone)}
                        className="inline-flex items-center gap-1 underline font-semibold"
                      >
                        <Phone className="w-3 h-3" />
                        Ligar
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {volunteers
              .filter((v) => v.has_whatsapp)
              .map((v) => {
                const url = getPersonalUrl(v.access_token);
                const waUrl = v.phone
                  ? buildWhatsAppUrl(
                      v.phone,
                      buildVolunteerLinkMessage(
                        v.name,
                        activeAssembly.name,
                        activeAssembly.event_date,
                        url
                      )
                    )
                  : "";
                const sent = Boolean(sentIds[v.id]);
                return (
                  <div
                    key={v.id}
                    className="panel-subtle p-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{v.name}</p>
                      <p
                        className="text-xs truncate tabular-nums"
                        style={{ color: "var(--color-ink-muted)" }}
                      >
                        {v.phone || "Sem telefone"} · {v.congregation}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyPersonalUrl(v)}
                        className="btn btn-secondary px-2.5 text-xs"
                      >
                        {copiedId === v.id ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === v.id ? "Copiado" : "Link"}</span>
                      </button>

                      {waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() =>
                            setSentIds((prev) => ({ ...prev, [v.id]: true }))
                          }
                          className={`btn px-2.5 text-xs ${
                            sent ? "btn-secondary" : "btn-whatsapp"
                          }`}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>{sent ? "Reenviar" : "WhatsApp"}</span>
                        </a>
                      ) : null}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
