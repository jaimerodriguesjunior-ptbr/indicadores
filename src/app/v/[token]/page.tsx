import {
  Calendar,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  Shield,
  Users,
} from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase";
import { CaptainAttendanceButton } from "@/components/CaptainAttendanceButton";
import { isAttendanceShift } from "@/lib/attendance";
import {
  Assembly,
  Assignment,
  AttendanceCount,
  Group,
  MesaMember,
  Post,
  Qualification,
  Shift,
  Volunteer,
} from "@/lib/types";
import { buildTelUrl, buildWhatsAppUrl, formatEventDate } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

const QUAL_LABELS: Record<Qualification, string> = {
  A: "Ancião",
  SM: "Servo Ministerial",
  PE: "Publicador Exemplar",
};

function ContactAction({
  phone,
  hasWhatsapp,
  label,
  prominent = false,
}: {
  phone: string;
  hasWhatsapp: boolean;
  label?: string;
  prominent?: boolean;
}) {
  if (!phone) return null;
  if (hasWhatsapp) {
    const url = buildWhatsAppUrl(phone);
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={`btn text-xs ${prominent ? "btn-whatsapp" : "btn-secondary"}`}
      >
        <MessageCircle
          className="w-3.5 h-3.5"
          style={prominent ? undefined : { color: "var(--color-whatsapp)" }}
        />
        <span>{label ?? "WhatsApp"}</span>
      </a>
    );
  }
  const tel = buildTelUrl(phone);
  return (
    <a href={tel} className="btn btn-secondary text-xs">
      <Phone className="w-3.5 h-3.5" />
      <span>Ligar</span>
    </a>
  );
}

export default async function VolunteerPersonalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = getSupabaseClient();

  const { data: volunteerRaw, error: volErr } = await supabase
    .from("volunteers")
    .select("*")
    .eq("access_token", token)
    .maybeSingle();

  if (volErr || !volunteerRaw) {
    return (
      <main className="min-h-dvh flex items-center justify-center px-4 py-10">
        <div className="panel p-6 max-w-md w-full text-center">
          <h1 className="text-lg font-semibold">Link não encontrado</h1>
          <p className="text-sm mt-2" style={{ color: "var(--color-ink-muted)" }}>
            Este link individual de escala não existe ou foi substituído. Solicite um
            novo link ao responsável pela Mesa dos Indicadores.
          </p>
        </div>
      </main>
    );
  }

  const volunteer = volunteerRaw as Volunteer;

  const [assemblyRes, mesaRes, shiftsRes, groupsRes, allVolsRes, assignmentsRes, attendanceRes] =
    await Promise.all([
      supabase
        .from("assemblies")
        .select("*")
        .eq("id", volunteer.assembly_id)
        .single(),
      supabase
        .from("mesa_members")
        .select("*")
        .eq("assembly_id", volunteer.assembly_id)
        .order("sort_order", { ascending: true }),
      supabase
        .from("shifts")
        .select("*")
        .eq("assembly_id", volunteer.assembly_id)
        .order("sort_order", { ascending: true }),
      supabase
        .from("groups")
        .select("*")
        .eq("assembly_id", volunteer.assembly_id)
        .order("sort_order", { ascending: true }),
      supabase
        .from("volunteers")
        .select("*")
        .eq("assembly_id", volunteer.assembly_id),
      supabase
        .from("assignments")
        .select("*")
        .eq("assembly_id", volunteer.assembly_id),
      supabase
        .from("attendance_counts")
        .select("*")
        .eq("assembly_id", volunteer.assembly_id),
    ]);

  const assembly = assemblyRes.data as Assembly;
  const mesa = ((mesaRes.data ?? []) as MesaMember[]).filter(
    (m) => m.name.trim().length > 0
  );
  const shifts = (shiftsRes.data ?? []) as Shift[];
  const groups = (groupsRes.data ?? []) as Group[];
  const allVols = (allVolsRes.data ?? []) as Volunteer[];
  const assignments = (assignmentsRes.data ?? []) as Assignment[];
  const attendanceCounts = (
    attendanceRes.error ? [] : attendanceRes.data ?? []
  ) as AttendanceCount[];
  const attendanceMap = new Map(
    attendanceCounts.map((ac) => [`${ac.shift_id}:${ac.group_id}`, ac])
  );

  const groupIds = groups.map((g) => g.id);
  const postsRes =
    groupIds.length > 0
      ? await supabase
          .from("posts")
          .select("*")
          .in("group_id", groupIds)
          .order("sort_order", { ascending: true })
      : { data: [] };
  const posts = (postsRes.data ?? []) as Post[];

  const shiftMap = new Map(shifts.map((s) => [s.id, s]));
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const postMap = new Map(posts.map((p) => [p.id, p]));
  const volMap = new Map(allVols.map((v) => [v.id, v]));

  const myAssignments = assignments
    .filter((a) => a.volunteer_id === volunteer.id)
    .map((a) => {
      const shift = shiftMap.get(a.shift_id);
      const post = postMap.get(a.post_id);
      const group = post ? groupMap.get(post.group_id) : undefined;
      return { assignment: a, shift, post, group };
    })
    .filter(
      (item): item is {
        assignment: Assignment;
        shift: Shift;
        post: Post;
        group: Group;
      } => Boolean(item.shift && item.post && item.group)
    )
    .sort((a, b) => a.shift.sort_order - b.shift.sort_order);

  return (
    <main className="min-h-dvh py-5 px-4">
      <div className="max-w-xl mx-auto space-y-5">
        {/* Event Header */}
        <header
          className="panel p-5"
          style={{
            borderTop: "4px solid var(--color-accent)",
          }}
        >
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt=""
              className="w-7 h-7 rounded-md object-cover shrink-0"
            />
            <p className="text-xs font-semibold" style={{ color: "var(--color-accent)" }}>
              Escala de Indicadores
            </p>
          </div>
          <h1 className="text-xl font-semibold mt-1">{assembly.name}</h1>

          <div
            className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm mt-2"
            style={{ color: "var(--color-ink-muted)" }}
          >
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Calendar className="w-4 h-4" />
              {formatEventDate(assembly.event_date)}
            </span>
            {assembly.location ? (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-4 h-4" />
                {assembly.location}
              </span>
            ) : null}
          </div>

          <div
            className="mt-4 pt-3.5 border-t flex flex-wrap items-center justify-between gap-2"
            style={{ borderColor: "var(--color-border)" }}
          >
            <div>
              <p className="text-base font-semibold">{volunteer.name}</p>
              <p className="text-xs" style={{ color: "var(--color-ink-muted)" }}>
                {QUAL_LABELS[volunteer.qualification]}
                {volunteer.congregation ? ` · Congr. ${volunteer.congregation}` : ""}
                {volunteer.city_name ? ` (${volunteer.city_name})` : ""}
              </p>
            </div>
            <span
              className="text-xs font-semibold px-2.5 py-1 rounded-full tabular-nums"
              style={{
                backgroundColor: "var(--color-accent-soft)",
                color: "var(--color-accent)",
              }}
            >
              {myAssignments.length === 1
                ? "1 turno designado"
                : `${myAssignments.length} turnos designados`}
            </span>
          </div>
        </header>

        {/* Assignments */}
        {myAssignments.length === 0 ? (
          <section className="panel p-5 text-center">
            <p className="text-sm font-semibold">Nenhuma designação no momento</p>
            <p className="text-xs mt-1" style={{ color: "var(--color-ink-muted)" }}>
              Sua escala ainda está sendo finalizada ou você está de reserva. Em caso
              de dúvida, fale com a Mesa abaixo.
            </p>
          </section>
        ) : (
          <section className="space-y-4" aria-label="Suas designações">
            {myAssignments.map(({ shift, post, group }) => {
              // Find all group posts & teammates in this same shift + group
              const groupPosts = posts
                .filter((p) => p.group_id === group.id)
                .sort((a, b) => a.sort_order - b.sort_order);

              const teammates = groupPosts
                .map((gp) => {
                  const a = assignments.find(
                    (x) => x.shift_id === shift.id && x.post_id === gp.id
                  );
                  const teammateVol = a?.volunteer_id
                    ? volMap.get(a.volunteer_id) ?? null
                    : null;
                  return { post: gp, volunteer: teammateVol };
                })
                .filter((t) => t.volunteer !== null);

              const captainEntry = teammates.find((t) => t.post.is_captain);
              const colleagues = teammates.filter(
                (t) =>
                  !t.post.is_captain && t.volunteer?.id !== volunteer.id
              );
              const existingAttendance = attendanceMap.get(
                `${shift.id}:${group.id}`
              );

              return (
                <article key={`${shift.id}:${post.id}`} className="panel p-5 space-y-4">
                  {/* Shift + Post highlight */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: "var(--color-accent)" }}>
                        <Clock className="w-3.5 h-3.5" />
                        <span className="tabular-nums">
                          {shift.name} · {shift.start_time} às {shift.end_time}
                        </span>
                      </div>
                      <h2 className="text-lg font-semibold mt-1">{post.name}</h2>
                      <p className="text-xs mt-0.5" style={{ color: "var(--color-ink-muted)" }}>
                        {group.name}
                        {group.description ? ` — ${group.description}` : ""}
                      </p>
                    </div>

                    {post.is_captain ? (
                      <span
                        className="text-xs font-semibold px-2.5 py-1 rounded-full"
                        style={{
                          backgroundColor: "var(--color-accent)",
                          color: "var(--color-accent-ink)",
                        }}
                      >
                        Você é o Capitão
                      </span>
                    ) : null}
                  </div>

                  {/* Captain attendance reporting button */}
                  {post.is_captain && isAttendanceShift(shift) ? (
                    <CaptainAttendanceButton
                      assemblyId={volunteer.assembly_id}
                      shiftId={shift.id}
                      shiftLabel={`${shift.name} (${shift.start_time}–${shift.end_time})`}
                      groupId={group.id}
                      groupName={group.name}
                      groupDescription={group.description}
                      volunteerId={volunteer.id}
                      initialCount={existingAttendance?.count ?? null}
                      initialUpdatedAt={existingAttendance?.updated_at ?? null}
                    />
                  ) : null}

                  {/* Captain block */}
                  {captainEntry?.volunteer &&
                  captainEntry.volunteer.id !== volunteer.id ? (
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
                          Capitão do grupo
                        </p>
                        <p className="text-sm font-semibold truncate">
                          {captainEntry.volunteer.name}
                        </p>
                        {captainEntry.volunteer.congregation ? (
                          <p
                            className="text-xs truncate"
                            style={{ color: "var(--color-ink-muted)" }}
                          >
                            Congr. {captainEntry.volunteer.congregation}
                          </p>
                        ) : null}
                      </div>
                      <ContactAction
                        phone={captainEntry.volunteer.phone}
                        hasWhatsapp={captainEntry.volunteer.has_whatsapp}
                        prominent
                      />
                    </div>
                  ) : null}

                  {/* Teammates */}
                  <div>
                    <h3
                      className="text-xs font-semibold flex items-center gap-1.5 mb-2"
                      style={{ color: "var(--color-ink-muted)" }}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Companheiros de bloco neste turno</span>
                    </h3>

                    {colleagues.length === 0 ? (
                      <p className="text-xs" style={{ color: "var(--color-ink-muted)" }}>
                        Nenhum outro companheiro alocado ainda neste grupo.
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {colleagues.map((item) => {
                          const colVol = item.volunteer!;
                          return (
                            <li
                              key={item.post.id}
                              className="panel-subtle px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-medium truncate">
                                  {colVol.name}
                                </p>
                                <p
                                  className="text-xs truncate"
                                  style={{ color: "var(--color-ink-muted)" }}
                                >
                                  {item.post.name}
                                  {colVol.congregation
                                    ? ` · ${colVol.congregation}`
                                    : ""}
                                </p>
                              </div>
                              <ContactAction
                                phone={colVol.phone}
                                hasWhatsapp={colVol.has_whatsapp}
                              />
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {/* Mesa dos Indicadores */}
        <section className="panel p-5 space-y-3">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Shield className="w-4 h-4" style={{ color: "var(--color-accent)" }} />
              <span>Mesa dos Indicadores</span>
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--color-ink-muted)" }}>
              Se houver problemas maiores, fale com seu capitão ou procure a mesa se
              necessário nos contatos abaixo
            </p>
          </div>

          {mesa.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--color-ink-muted)" }}>
              Contatos da Mesa ainda não cadastrados para esta assembleia.
            </p>
          ) : (
            <ul className="space-y-2">
              {mesa.map((m) => (
                <li
                  key={m.id}
                  className="panel-subtle px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span
                      className="text-[11px] font-semibold px-2 py-0.5 rounded-full inline-block mb-0.5"
                      style={{
                        backgroundColor:
                          m.role === "responsavel"
                            ? "var(--color-accent-soft)"
                            : "var(--color-surface)",
                        color:
                          m.role === "responsavel"
                            ? "var(--color-accent)"
                            : "var(--color-ink-muted)",
                        border:
                          m.role === "responsavel"
                            ? "none"
                            : "1px solid var(--color-border)",
                      }}
                    >
                      {m.role === "responsavel" ? "Responsável da Mesa" : "Ajudante da Mesa"}
                    </span>
                    <p className="text-sm font-semibold truncate">{m.name}</p>
                    {m.phone ? (
                      <p
                        className="text-xs tabular-nums"
                        style={{ color: "var(--color-ink-muted)" }}
                      >
                        {m.phone}
                      </p>
                    ) : null}
                  </div>

                  <ContactAction
                    phone={m.phone}
                    hasWhatsapp={m.has_whatsapp}
                    prominent={m.role === "responsavel"}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
