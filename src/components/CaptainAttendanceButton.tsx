"use client";

import React, { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { ModalDialog } from "./ModalDialog";
import { getSupabaseClient } from "@/lib/supabase";

interface CaptainAttendanceButtonProps {
  assemblyId: string;
  shiftId: string;
  shiftLabel: string;
  groupId: string;
  groupName: string;
  groupDescription: string;
  volunteerId: string;
  initialCount: number | null;
  initialUpdatedAt: string | null;
}

export function CaptainAttendanceButton({
  assemblyId,
  shiftId,
  shiftLabel,
  groupId,
  groupName,
  groupDescription,
  volunteerId,
  initialCount,
  initialUpdatedAt,
}: CaptainAttendanceButtonProps) {
  const [open, setOpen] = useState(false);
  const [savedCount, setSavedCount] = useState<number | null>(initialCount);
  const [updatedAt, setUpdatedAt] = useState<string | null>(initialUpdatedAt);
  const [inputValue, setInputValue] = useState<string>(
    initialCount !== null ? String(initialCount) : ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleOpen() {
    setInputValue(savedCount !== null ? String(savedCount) : "");
    setError(null);
    setOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number.parseInt(inputValue, 10);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setError("Informe um número válido (0 ou maior).");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const supabase = getSupabaseClient();
      const nowIso = new Date().toISOString();
      const { error: upsertErr } = await supabase
        .from("attendance_counts")
        .upsert(
          {
            assembly_id: assemblyId,
            shift_id: shiftId,
            group_id: groupId,
            count: parsed,
            reported_by_volunteer_id: volunteerId,
            updated_at: nowIso,
          },
          { onConflict: "shift_id,group_id" }
        );

      if (upsertErr) {
        if (upsertErr.code === "PGRST205") {
          throw new Error(
            "A tabela attendance_counts ainda não foi criada no Supabase."
          );
        }
        throw new Error(upsertErr.message);
      }

      setSavedCount(parsed);
      setUpdatedAt(nowIso);
      setOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao salvar assistência."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        className="p-3 rounded-lg flex items-center justify-between gap-3"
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
            Capitão do grupo · {groupName}
          </p>
          {savedCount !== null ? (
            <p className="text-sm font-semibold tabular-nums">
              Assistência informada: {savedCount} presentes
              {updatedAt ? (
                <span
                  className="text-xs font-normal ml-1.5"
                  style={{ color: "var(--color-ink-muted)" }}
                >
                  (às{" "}
                  {new Date(updatedAt).toLocaleTimeString("pt-BR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  )
                </span>
              ) : null}
            </p>
          ) : (
            <p className="text-xs mt-0.5" style={{ color: "var(--color-ink-muted)" }}>
              Assistência pendente para esta sessão
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleOpen}
          className="btn btn-primary text-xs shrink-0"
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          <span>Assistência</span>
        </button>
      </div>

      <ModalDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Informar assistência"
        subtitle={`${shiftLabel} · ${groupName}${
          groupDescription ? ` — ${groupDescription}` : ""
        }`}
      >
        <form onSubmit={handleSave} className="space-y-4">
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

          <div>
            <label
              className="block text-sm font-medium mb-1"
              htmlFor={`att-input-${shiftId}-${groupId}`}
            >
              Total de presentes nos blocos deste grupo
            </label>
            <input
              id={`att-input-${shiftId}-${groupId}`}
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              required
              autoFocus
              placeholder="Ex.: 185"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              className="field w-full text-base tabular-nums"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="btn btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="btn btn-primary">
              {saving ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </>
  );
}
