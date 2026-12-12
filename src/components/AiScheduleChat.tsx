"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Check,
  Lock,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";
import { AiProposal, Volunteer } from "@/lib/types";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  proposals?: AiProposal[];
  error?: string;
}

interface AiScheduleChatProps {
  assemblyId: string;
  assemblyName: string;
  isPublished: boolean;
  totalSlots: number;
  lockedSlots: number;
  volunteers: Volunteer[];
  onApplied: () => Promise<void>;
  onClose: () => void;
}

export function AiScheduleChat({
  assemblyId,
  assemblyName,
  isPublished,
  totalSlots,
  lockedSlots,
  volunteers,
  onApplied,
  onClose,
}: AiScheduleChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [appliedIds, setAppliedIds] = useState<Record<string, boolean>>({});
  const [applyError, setApplyError] = useState<string | null>(null);

  const listEndRef = useRef<HTMLDivElement>(null);

  const starterPrompts = useMemo(() => {
    const sample =
      volunteers.find((v) => v.name.toLowerCase().includes("eliseu")) ??
      volunteers[0];
    const p1 = sample
      ? `O ${sample.name} pediu para trocar de bloco/horário. Sugira 2 opções de troca sem mexer em travados.`
      : "Sugira uma troca 1-para-1 compatível sem mexer nos postos travados.";
    return [
      p1,
      "Quem está livre no Almoço e habilitado como capitão?",
      "Quais voluntários estão fazendo 2 turnos hoje?",
    ];
  }, [volunteers]);

  async function sendPrompt(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;

    setApplyError(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setSending(true);

    setTimeout(() => {
      listEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 50);

    try {
      const res = await fetch("/api/ai-schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assemblyId,
          messages: nextHistory.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });

      const payload = (await res.json()) as {
        reply?: string;
        proposals?: AiProposal[];
        error?: string;
      };

      if (!res.ok || payload.error) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content: "",
            error:
              payload.error ??
              `Falha ao consultar o assistente (HTTP ${res.status}).`,
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: payload.reply ?? "",
          proposals: payload.proposals ?? [],
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: "",
          error:
            err instanceof Error
              ? err.message
              : "Erro de conexão ao consultar a IA.",
        },
      ]);
    } finally {
      setSending(false);
      setTimeout(() => {
        listEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 60);
    }
  }

  async function handleApplyProposal(proposal: AiProposal, lockAfter: boolean) {
    if (applyingId) return;
    setApplyingId(proposal.id);
    setApplyError(null);

    try {
      const supabase = getSupabaseClient();
      const nowIso = new Date().toISOString();

      const rows = proposal.operations.map((op) => ({
        assembly_id: assemblyId,
        shift_id: op.shift_id,
        post_id: op.post_id,
        volunteer_id: op.volunteer_id,
        is_locked: lockAfter,
        changed_since_publish: isPublished,
        updated_at: nowIso,
      }));

      const { error } = await supabase
        .from("assignments")
        .upsert(rows, { onConflict: "shift_id,post_id" });
      if (error) throw error;

      const affectedIds = Array.from(
        new Set(
          proposal.operations
            .flatMap((op) => [op.fromVolunteerId, op.toVolunteerId])
            .filter((id): id is string => Boolean(id))
        )
      );

      const opText = proposal.operations
        .map(
          (op) =>
            `${op.shiftName} · ${op.postName}: ${op.fromVolunteerName ?? "Vago"} → ${
              op.toVolunteerName ?? "Vago"
            }`
        )
        .join(" | ");

      await supabase.from("swap_logs").insert({
        assembly_id: assemblyId,
        description: `Assistente IA (${proposal.title}): ${opText}`,
        affected_volunteer_ids: affectedIds,
      });

      setAppliedIds((prev) => ({ ...prev, [proposal.id]: true }));
      await onApplied();
    } catch (err) {
      setApplyError(
        err instanceof Error ? err.message : "Não foi possível aplicar a sugestão."
      );
    } finally {
      setApplyingId(null);
    }
  }

  return (
    <aside
      aria-label="Chat Assistente de Escala com IA"
      className="panel flex flex-col overflow-hidden xl:sticky xl:top-20"
      style={{ maxBlockSize: "calc(100dvh - 6rem)" }}
    >
      {/* Header */}
      <div
        className="px-4 py-3 border-b flex items-center justify-between gap-2"
        style={{
          backgroundColor: "var(--color-surface-subtle)",
          borderColor: "var(--color-border)",
        }}
      >
        <div className="min-w-0">
          <h2 className="text-sm font-semibold flex items-center gap-1.5">
            <Bot className="w-4 h-4 shrink-0" style={{ color: "var(--color-accent)" }} />
            <span className="truncate">Assistente IA de Escala</span>
          </h2>
          <p className="text-xs truncate tabular-nums" style={{ color: "var(--color-ink-muted)" }}>
            {assemblyName} · {totalSlots} postos · {lockedSlots} travados
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setAppliedIds({});
                setApplyError(null);
              }}
              title="Limpar conversa"
              aria-label="Limpar conversa"
              className="btn btn-ghost px-2 min-h-8"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar assistente"
            className="btn btn-ghost px-2 min-h-8"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-64">
        {messages.length === 0 ? (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed" style={{ color: "var(--color-ink-muted)" }}>
              Escreva o que precisa ajustar na escala em português natural. A IA lê a
              escala atual (cadeados, qualificações e cidades) e sugere opções prontas
              para você aprovar em 1 clique.
            </p>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold" style={{ color: "var(--color-ink-muted)" }}>
                Exemplos para testar:
              </p>
              {starterPrompts.map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => sendPrompt(prompt)}
                  className="w-full text-left text-xs p-2.5 rounded-md cursor-pointer"
                  style={{
                    backgroundColor: "var(--color-surface-subtle)",
                    border: "1px solid var(--color-border)",
                    color: "var(--color-ink)",
                  }}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col gap-2 ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              {msg.role === "user" ? (
                <div
                  className="px-3 py-2 rounded-lg text-xs max-w-[90%]"
                  style={{
                    backgroundColor: "var(--color-accent)",
                    color: "var(--color-accent-ink)",
                  }}
                >
                  {msg.content}
                </div>
              ) : (
                <div className="w-full space-y-2">
                  {msg.error ? (
                    <div
                      className="p-2.5 rounded-md text-xs"
                      style={{
                        backgroundColor: "var(--color-danger-soft)",
                        color: "var(--color-danger)",
                      }}
                    >
                      {msg.error}
                    </div>
                  ) : null}

                  {msg.content ? (
                    <div
                      className="p-3 rounded-lg text-xs leading-relaxed whitespace-pre-wrap"
                      style={{
                        backgroundColor: "var(--color-surface-subtle)",
                        border: "1px solid var(--color-border)",
                      }}
                    >
                      {msg.content}
                    </div>
                  ) : null}

                  {msg.proposals && msg.proposals.length > 0 ? (
                    <div className="space-y-2">
                      {msg.proposals.map((prop) => {
                        const isApplied = Boolean(appliedIds[prop.id]);
                        const hasErrors = prop.errors.length > 0;
                        return (
                          <div
                            key={prop.id}
                            className="p-3 rounded-lg space-y-2 text-xs"
                            style={{
                              backgroundColor: "var(--color-surface)",
                              border: `1px solid ${
                                hasErrors
                                  ? "var(--color-danger)"
                                  : isApplied
                                    ? "var(--color-accent)"
                                    : "var(--color-border-strong)"
                              }`,
                            }}
                          >
                            <div>
                              <p className="font-semibold text-sm">{prop.title}</p>
                              {prop.summary ? (
                                <p
                                  className="mt-0.5"
                                  style={{ color: "var(--color-ink-muted)" }}
                                >
                                  {prop.summary}
                                </p>
                              ) : null}
                            </div>

                            <ul className="space-y-1">
                              {prop.operations.map((op, i) => (
                                <li
                                  key={i}
                                  className="px-2 py-1.5 rounded flex flex-col gap-0.5"
                                  style={{
                                    backgroundColor: "var(--color-surface-subtle)",
                                  }}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold">
                                      {op.shiftName} · {op.postName}
                                    </span>
                                    {op.wasLocked ? (
                                      <span
                                        className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded font-medium"
                                        style={{
                                          backgroundColor: "var(--color-warn-soft)",
                                          color: "var(--color-warn)",
                                        }}
                                      >
                                        <Lock className="w-2.5 h-2.5" />
                                        Estava travado
                                      </span>
                                    ) : null}
                                  </div>
                                  <span style={{ color: "var(--color-ink-muted)" }}>
                                    {op.fromVolunteerName ?? "Vago"} →{" "}
                                    <strong style={{ color: "var(--color-ink)" }}>
                                      {op.toVolunteerName ?? "Vago"}
                                    </strong>
                                  </span>
                                </li>
                              ))}
                            </ul>

                            {prop.errors.length > 0 ? (
                              <div
                                className="p-2 rounded flex items-start gap-1.5"
                                style={{
                                  backgroundColor: "var(--color-danger-soft)",
                                  color: "var(--color-danger)",
                                }}
                              >
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{prop.errors[0]}</span>
                              </div>
                            ) : prop.warnings.length > 0 ? (
                              <div
                                className="p-2 rounded flex items-start gap-1.5"
                                style={{
                                  backgroundColor: "var(--color-warn-soft)",
                                  color: "var(--color-warn)",
                                }}
                              >
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{prop.warnings[0]}</span>
                              </div>
                            ) : (
                              <p
                                className="inline-flex items-center gap-1 font-medium"
                                style={{ color: "var(--color-accent)" }}
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Validado pelo motor · sem conflitos</span>
                              </p>
                            )}

                            {isApplied ? (
                              <div
                                className="px-2.5 py-1.5 rounded font-semibold inline-flex items-center gap-1"
                                style={{
                                  backgroundColor: "var(--color-accent-soft)",
                                  color: "var(--color-accent)",
                                }}
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Aplicado na escala</span>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                <button
                                  type="button"
                                  disabled={Boolean(applyingId)}
                                  onClick={() => handleApplyProposal(prop, true)}
                                  className="btn btn-primary text-xs min-h-8 px-2.5"
                                >
                                  <Lock className="w-3 h-3" />
                                  <span>
                                    {applyingId === prop.id
                                      ? "Aplicando..."
                                      : "Aplicar e travar"}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(applyingId)}
                                  onClick={() => handleApplyProposal(prop, false)}
                                  className="btn btn-secondary text-xs min-h-8 px-2.5"
                                >
                                  Aplicar
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          ))
        )}

        {sending ? (
          <div
            className="p-2.5 rounded-lg text-xs animate-pulse"
            style={{
              backgroundColor: "var(--color-surface-subtle)",
              color: "var(--color-ink-muted)",
            }}
          >
            Analisando escala e buscando opções compatíveis...
          </div>
        ) : null}

        {applyError ? (
          <div
            className="p-2.5 rounded-md text-xs"
            style={{
              backgroundColor: "var(--color-danger-soft)",
              color: "var(--color-danger)",
            }}
          >
            {applyError}
          </div>
        ) : null}

        <div ref={listEndRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendPrompt(input);
        }}
        className="p-3 border-t flex items-end gap-2"
        style={{
          backgroundColor: "var(--color-surface)",
          borderColor: "var(--color-border)",
        }}
      >
        <textarea
          rows={2}
          aria-label="Mensagem para o assistente de escala"
          placeholder="Ex.: O fulano não quer o Bloco F, troca pra mim..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              sendPrompt(input);
            }
          }}
          className="field flex-1 resize-none py-2 text-xs"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Enviar mensagem"
          className="btn btn-primary px-3 min-h-10 shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </aside>
  );
}
