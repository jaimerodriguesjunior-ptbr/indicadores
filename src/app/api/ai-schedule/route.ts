import { NextResponse } from "next/server";
import { fetchAssemblyFullData } from "@/lib/assemblies";
import { getVolunteerProximity, validateVolunteerForSlot } from "@/lib/scheduler";
import { getSupabaseClient } from "@/lib/supabase";
import { AiOperation, AiProposal, Assignment } from "@/lib/types";

export const dynamic = "force-dynamic";

interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
}

interface RawProposalOperation {
  shift_id?: unknown;
  post_id?: unknown;
  volunteer_id?: unknown;
}

interface RawProposal {
  title?: unknown;
  summary?: unknown;
  operations?: unknown;
}

export async function POST(req: Request) {
  try {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "OPENAI_API_KEY não configurada no servidor." },
        { status: 503 }
      );
    }

    const body = (await req.json()) as {
      assemblyId?: string;
      messages?: IncomingMessage[];
    };

    const assemblyId = body.assemblyId?.trim();
    const messages = Array.isArray(body.messages) ? body.messages : [];

    if (!assemblyId || messages.length === 0) {
      return NextResponse.json(
        { error: "Informe assemblyId e ao menos uma mensagem." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseClient();
    const data = await fetchAssemblyFullData(supabase, assemblyId);

    const sortedShifts = [...data.shifts].sort((a, b) => a.sort_order - b.sort_order);
    const shiftMap = new Map(sortedShifts.map((s) => [s.id, s]));
    const groupMap = new Map(data.groups.map((g) => [g.id, g]));
    const postMap = new Map(data.posts.map((p) => [p.id, p]));
    const volunteerMap = new Map(data.volunteers.map((v) => [v.id, v]));
    const cityMap = new Map(data.cities.map((c) => [c.id, c]));
    const cityNameMap = new Map(
      data.cities.map((c) => [c.name.trim().toLowerCase(), c])
    );

    const shiftCountByVol = new Map<string, number>();
    const assignmentByKey = new Map<string, Assignment>();
    for (const a of data.assignments) {
      assignmentByKey.set(`${a.shift_id}:${a.post_id}`, a);
      if (a.volunteer_id) {
        shiftCountByVol.set(
          a.volunteer_id,
          (shiftCountByVol.get(a.volunteer_id) ?? 0) + 1
        );
      }
    }

    // Build compact structured snapshot for the model
    const contextSnapshot = {
      assembly: {
        name: data.assembly.name,
        event_date: data.assembly.event_date,
        location: data.assembly.location,
        status: data.assembly.status,
      },
      shifts: sortedShifts.map((s) => ({
        id: s.id,
        name: s.name,
        start_time: s.start_time,
        end_time: s.end_time,
        is_early_morning: s.is_early_morning,
      })),
      groups: [...data.groups]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((g) => ({
          id: g.id,
          name: g.name,
          description: g.description,
          posts: data.posts
            .filter((p) => p.group_id === g.id)
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((p) => ({
              id: p.id,
              name: p.name,
              is_captain: p.is_captain,
            })),
        })),
      volunteers: data.volunteers.map((v) => ({
        id: v.id,
        name: v.name,
        qual: v.qualification,
        can_be_captain: v.can_be_captain,
        city: v.city_name,
        proximity: getVolunteerProximity(v, cityMap, cityNameMap),
        congr: v.congregation,
        availability: v.availability,
        notes: v.notes,
        shift_count: shiftCountByVol.get(v.id) ?? 0,
      })),
      assignments: sortedShifts.flatMap((s) =>
        [...data.groups]
          .sort((a, b) => a.sort_order - b.sort_order)
          .flatMap((g) =>
            data.posts
              .filter((p) => p.group_id === g.id)
              .sort((a, b) => a.sort_order - b.sort_order)
              .map((p) => {
                const a = assignmentByKey.get(`${s.id}:${p.id}`);
                const vol = a?.volunteer_id
                  ? volunteerMap.get(a.volunteer_id)
                  : undefined;
                return {
                  shift_id: s.id,
                  shift: s.name,
                  post_id: p.id,
                  group: g.name,
                  post: p.name,
                  is_captain: p.is_captain,
                  volunteer_id: a?.volunteer_id ?? null,
                  volunteer: vol?.name ?? null,
                  is_locked: a?.is_locked ?? false,
                  changed_since_publish: a?.changed_since_publish ?? false,
                };
              })
          )
      ),
    };

    const systemPrompt = `Você é um assistente especialista em montar e ajustar escalas de indicadores de assembleia.
Responda SEMPRE em português do Brasil e SEMPRE em JSON válido no formato exato:
{
  "reply": "texto explicativo claro e objetivo para o coordenador",
  "proposals": [
    {
      "title": "título curto da opção (ex.: Opção 1 — Troca direta no Matutino)",
      "summary": "resumo de 1 linha explicando por que essa opção é boa",
      "operations": [
        { "shift_id": "uuid", "post_id": "uuid", "volunteer_id": "uuid ou null" }
      ]
    }
  ]
}

Regras obrigatórias:
1. Para perguntas informativas (ex.: "quem está livre no almoço?", "quem dobra?"), retorne "proposals": [] e responda de forma clara em "reply".
2. Para pedidos de troca ou mudança, sugira de 1 a 3 opções válidas e completas em "proposals". Para uma troca 1-para-1 entre dois postos A e B, inclua AS DUAS operações na mesma proposta (posto A recebe voluntário B; posto B recebe voluntário A).
3. Respeite "is_locked": true — NÃO altere postos travados a menos que o usuário peça explicitamente para mexer naquela pessoa/posto específico.
4. Respeite "can_be_captain" quando "is_captain": true (priorize qualificação A > SM > PE).
5. Respeite "availability" ("manha" = só primeiro turno, "almoco_tarde" = não primeiro turno, "tarde" = último turno, "todos" = qualquer turno).
6. NUNCA coloque o mesmo voluntário em dois postos no mesmo turno ("shift_id").
7. Em turnos "is_early_morning": true, dê forte preferência a cidades "proximity": "local" (e depois "media").
8. Evite que alguém faça 3 turnos ou 2 turnos seguidos sem descanso (o padrão saudável de dobra é Matutino + Vespertino, descansando no Almoço).
9. Use EXCLUSIVAMENTE UUIDs exatos presentes no contexto abaixo. Nunca invente IDs.

Contexto atual da assembleia:
${JSON.stringify(contextSnapshot)}`;

    const recentMessages = messages.slice(-12).map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: String(m.content || ""),
    }));

    const openaiModel = process.env.OPENAI_MODEL || "gpt-4o-mini";
    const openaiRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: openaiModel,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: systemPrompt }, ...recentMessages],
      }),
    });

    if (!openaiRes.ok) {
      const errText = await openaiRes.text();
      return NextResponse.json(
        {
          error: `Erro na OpenAI (${openaiRes.status}): ${errText.slice(0, 240)}`,
        },
        { status: openaiRes.status }
      );
    }

    const completion = (await openaiRes.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = completion.choices?.[0]?.message?.content ?? "{}";

    let parsed: { reply?: unknown; proposals?: unknown } = {};
    try {
      parsed = JSON.parse(rawContent);
    } catch {
      parsed = { reply: rawContent, proposals: [] };
    }

    const reply =
      typeof parsed.reply === "string" && parsed.reply.trim()
        ? parsed.reply.trim()
        : "Aqui estão as sugestões encontradas para a escala.";

    const rawProposals = Array.isArray(parsed.proposals)
      ? (parsed.proposals as RawProposal[])
      : [];

    const validatedProposals: AiProposal[] = [];

    for (let idx = 0; idx < rawProposals.length; idx++) {
      const rp = rawProposals[idx];
      const rawOps = Array.isArray(rp.operations)
        ? (rp.operations as RawProposalOperation[])
        : [];

      const validOps: AiOperation[] = [];
      let touchesLockedCount = 0;

      for (const op of rawOps) {
        const sid = typeof op.shift_id === "string" ? op.shift_id.trim() : "";
        const pid = typeof op.post_id === "string" ? op.post_id.trim() : "";
        const vid =
          op.volunteer_id === null
            ? null
            : typeof op.volunteer_id === "string" && op.volunteer_id.trim()
              ? op.volunteer_id.trim()
              : undefined;

        if (!sid || !pid || vid === undefined) continue;
        const shift = shiftMap.get(sid);
        const post = postMap.get(pid);
        if (!shift || !post) continue;
        const group = groupMap.get(post.group_id);
        if (!group) continue;
        if (vid !== null && !volunteerMap.has(vid)) continue;

        const existing = assignmentByKey.get(`${sid}:${pid}`);
        const fromVolId = existing?.volunteer_id ?? null;
        const fromVol = fromVolId ? volunteerMap.get(fromVolId) : undefined;
        const toVol = vid ? volunteerMap.get(vid) : undefined;
        const wasLocked = Boolean(existing?.is_locked);
        if (wasLocked) touchesLockedCount += 1;

        validOps.push({
          shift_id: sid,
          post_id: pid,
          volunteer_id: vid,
          shiftName: shift.name,
          groupName: group.name,
          postName: post.name,
          fromVolunteerId: fromVolId,
          fromVolunteerName: fromVol?.name ?? null,
          toVolunteerId: vid,
          toVolunteerName: toVol?.name ?? null,
          wasLocked,
        });
      }

      if (validOps.length === 0) continue;

      // Simulate operations on a copy of assignments and validate deterministically
      const simMap = new Map<string, Assignment>();
      for (const a of data.assignments) {
        simMap.set(`${a.shift_id}:${a.post_id}`, { ...a });
      }
      for (const op of validOps) {
        const key = `${op.shift_id}:${op.post_id}`;
        const prev = simMap.get(key);
        simMap.set(key, {
          id: prev?.id ?? `sim-${key}`,
          assembly_id: assemblyId,
          shift_id: op.shift_id,
          post_id: op.post_id,
          volunteer_id: op.volunteer_id,
          is_locked: prev?.is_locked ?? false,
          changed_since_publish: prev?.changed_since_publish ?? false,
        });
      }

      const simAssignments = Array.from(simMap.values());
      const errors: string[] = [];
      const warnings: string[] = [];

      if (touchesLockedCount > 0) {
        warnings.push(
          `Esta sugestão altera ${touchesLockedCount} posto(s) que estava(m) travado(s).`
        );
      }

      for (const op of validOps) {
        if (!op.volunteer_id) continue;
        const vol = volunteerMap.get(op.volunteer_id);
        const post = postMap.get(op.post_id);
        const shift = shiftMap.get(op.shift_id);
        if (!vol || !post || !shift) continue;

        const check = validateVolunteerForSlot(
          vol,
          post,
          shift,
          simAssignments,
          sortedShifts,
          new Set([`${op.shift_id}:${op.post_id}`])
        );
        for (const e of check.errors) {
          if (!errors.includes(e)) errors.push(e);
        }
        for (const w of check.warnings) {
          if (!warnings.includes(w)) warnings.push(w);
        }
      }

      validatedProposals.push({
        id: `prop-${Date.now()}-${idx}`,
        title:
          typeof rp.title === "string" && rp.title.trim()
            ? rp.title.trim()
            : `Opção ${validatedProposals.length + 1}`,
        summary: typeof rp.summary === "string" ? rp.summary.trim() : "",
        operations: validOps,
        errors,
        warnings,
        touchesLockedCount,
      });
    }

    return NextResponse.json({
      reply,
      proposals: validatedProposals,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Erro inesperado ao consultar assistente de IA.",
      },
      { status: 500 }
    );
  }
}
