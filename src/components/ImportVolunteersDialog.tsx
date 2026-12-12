"use client";

import React, { useState } from "react";
import * as XLSX from "xlsx";
import { FileSpreadsheet, Upload } from "lucide-react";
import { ModalDialog } from "./ModalDialog";
import { Availability, City, Qualification } from "@/lib/types";
import { getSupabaseClient } from "@/lib/supabase";
import {
  inferDefaultCityProximity,
  normalizeCityName,
} from "@/lib/seed-template";

interface ParsedVolunteerRow {
  name: string;
  qualification: Qualification;
  can_be_captain: boolean;
  phone: string;
  has_whatsapp: boolean;
  congregation: string;
  city_name: string;
  availability: Availability;
  notes: string;
}

interface ImportVolunteersDialogProps {
  open: boolean;
  onClose: () => void;
  assemblyId: string;
  existingCities: City[];
  onImported: () => Promise<void>;
}

function normalizeStr(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function parseQualification(raw: string): Qualification {
  const val = raw.trim().toUpperCase();
  if (val === "A" || val.startsWith("ANCI")) return "A";
  if (val === "SM" || val.startsWith("SERVO")) return "SM";
  return "PE";
}

function inferFromObs(obs: string, qual: Qualification) {
  const norm = normalizeStr(obs);
  const blockCaptain =
    norm.includes("nao colocar como capitao") ||
    norm.includes("nao capitao") ||
    norm.includes("sem capitao");
  const noWhatsapp =
    norm.includes("nao tem wpp") ||
    norm.includes("sem wpp") ||
    norm.includes("nao tem whatsapp") ||
    norm.includes("sem whatsapp");

  let availability: Availability = "todos";
  if (norm.includes("so manha") || norm === "manha" || /\bmanha\b/.test(norm)) {
    availability = "manha";
  } else if (norm.includes("so tarde") || norm === "tarde") {
    availability = "tarde";
  } else if (norm.includes("almoco") || norm.includes("apos")) {
    availability = "almoco_tarde";
  }

  return {
    can_be_captain: qual === "A" && !blockCaptain,
    has_whatsapp: !noWhatsapp,
    availability,
  };
}

function findField(row: Record<string, unknown>, candidates: string[]): string {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const found = keys.find((k) => normalizeStr(k).includes(cand));
    if (found && row[found] !== undefined && row[found] !== null) {
      return String(row[found]).trim();
    }
  }
  return "";
}

export function ImportVolunteersDialog({
  open,
  onClose,
  assemblyId,
  existingCities,
  onImported,
}: ImportVolunteersDialogProps) {
  const [rows, setRows] = useState<ParsedVolunteerRow[]>([]);
  const [fileName, setFileName] = useState<string>("");
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setFileName(file.name);

    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array" });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
        defval: "",
      });

      const parsed: ParsedVolunteerRow[] = [];
      for (const raw of json) {
        const name = findField(raw, ["nome", "name", "voluntario", "indicador"]);
        if (!name) continue;
        const qualRaw = findField(raw, ["qualif", "cargo", "priv"]);
        const qual = parseQualification(qualRaw);
        const phone = findField(raw, ["fone", "tel", "cel", "whats", "contato"]);
        const congr = findField(raw, ["congr"]);
        const cityRaw = findField(raw, ["cidade", "munic"]);
        const obs = findField(raw, ["obs", "nota", "restr"]);
        const inferred = inferFromObs(obs, qual);

        parsed.push({
          name,
          qualification: qual,
          can_be_captain: inferred.can_be_captain,
          phone,
          has_whatsapp: inferred.has_whatsapp,
          congregation: congr,
          city_name: normalizeCityName(cityRaw),
          availability: inferred.availability,
          notes: obs,
        });
      }

      if (parsed.length === 0) {
        setError(
          "Nenhuma linha válida encontrada. Verifique se a planilha possui a coluna Nome."
        );
      }
      setRows(parsed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Não foi possível ler o arquivo."
      );
    }
  }

  async function handleConfirmImport() {
    if (rows.length === 0) return;
    setImporting(true);
    setError(null);

    try {
      const supabase = getSupabaseClient();

      // Ensure all unique cities exist in cities table
      const cityMap = new Map(
        existingCities.map((c) => [c.name.trim().toLowerCase(), c])
      );
      const missingCityNames = Array.from(
        new Set(
          rows
            .map((r) => r.city_name.trim())
            .filter((name) => name && !cityMap.has(name.toLowerCase()))
        )
      );

      if (missingCityNames.length > 0) {
        const { data: insertedCities, error: cityErr } = await supabase
          .from("cities")
          .upsert(
            missingCityNames.map((name) => ({
              name,
              proximity: inferDefaultCityProximity(name),
            })),
            { onConflict: "name" }
          )
          .select();
        if (cityErr) throw cityErr;
        for (const c of (insertedCities ?? []) as City[]) {
          cityMap.set(c.name.trim().toLowerCase(), c);
        }
      }

      const payload = rows.map((r) => {
        const city = r.city_name
          ? cityMap.get(r.city_name.trim().toLowerCase())
          : undefined;
        return {
          assembly_id: assemblyId,
          name: r.name,
          qualification: r.qualification,
          can_be_captain: r.can_be_captain,
          phone: r.phone,
          has_whatsapp: r.has_whatsapp,
          congregation: r.congregation,
          city_id: city?.id ?? null,
          city_name: city?.name ?? r.city_name,
          availability: r.availability,
          notes: r.notes,
        };
      });

      const { error: insErr } = await supabase.from("volunteers").insert(payload);
      if (insErr) throw insErr;

      setRows([]);
      setFileName("");
      await onImported();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar voluntários.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Importar voluntários (Excel / CSV)"
      subtitle="Colunas reconhecidas: Nome, Qualificação (A, SM, PE), Fone, Congr, Cidade, Obs."
    >
      <div className="space-y-4">
        <label
          className="panel-subtle p-5 flex flex-col items-center justify-center gap-2 cursor-pointer text-center border-dashed"
          style={{ borderWidth: "2px", borderColor: "var(--color-border-strong)" }}
        >
          <Upload className="w-6 h-6" style={{ color: "var(--color-accent)" }} />
          <span className="text-sm font-medium">
            {fileName
              ? `Arquivo selecionado: ${fileName}`
              : "Clique para escolher arquivo .xlsx, .xls ou .csv"}
          </span>
          <span className="text-xs" style={{ color: "var(--color-ink-muted)" }}>
            Anciãos (A) vêm marcados como capitão por padrão, exceto se a observação
            restringir.
          </span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="sr-only"
          />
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

        {rows.length > 0 ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold flex items-center gap-1.5">
                <FileSpreadsheet className="w-4 h-4" />
                <span>Pré-visualização ({rows.length} voluntários)</span>
              </p>
            </div>

            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Pré-visualização da importação">
              <table>
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>Qualif.</th>
                    <th>Capitão</th>
                    <th>Cidade</th>
                    <th>Obs.</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i}>
                      <td className="font-medium">{r.name}</td>
                      <td>{r.qualification}</td>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Capitão para ${r.name}`}
                          checked={r.can_be_captain}
                          onChange={(e) => {
                            const next = [...rows];
                            next[i] = { ...next[i], can_be_captain: e.target.checked };
                            setRows(next);
                          }}
                        />
                      </td>
                      <td>{r.city_name || "—"}</td>
                      <td className="text-xs" style={{ color: "var(--color-ink-muted)" }}>
                        {r.notes || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">
            Cancelar
          </button>
          <button
            type="button"
            disabled={rows.length === 0 || importing}
            onClick={handleConfirmImport}
            className="btn btn-primary"
          >
            {importing ? "Importando..." : `Importar ${rows.length} voluntários`}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
