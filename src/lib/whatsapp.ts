export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("55") && digits.length >= 12) {
    return digits;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

export function buildWhatsAppUrl(phone: string, text?: string): string {
  const normalized = normalizePhone(phone);
  if (!normalized) return "";
  const base = `https://wa.me/${normalized}`;
  if (!text) return base;
  return `${base}?text=${encodeURIComponent(text)}`;
}

export function buildTelUrl(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  return `tel:${digits}`;
}

export function formatEventDate(dateStr: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

export function buildVolunteerLinkMessage(
  volunteerName: string,
  assemblyName: string,
  eventDate: string,
  url: string
): string {
  const formattedDate = formatEventDate(eventDate);
  return (
    `Olá, ${volunteerName}! Tudo bem?\n\n` +
    `Segue o seu link individual com a escala de indicadores para a *${assemblyName}* (${formattedDate}):\n` +
    `${url}\n\n` +
    `Lá você encontra seu(s) turno(s), bloco/posto, capitão, companheiros de grupo e os contatos da Mesa para qualquer necessidade.`
  );
}

export function buildUpdateNoticeMessage(
  volunteerName: string,
  assemblyName: string,
  url: string
): string {
  return (
    `Olá, ${volunteerName}! Tudo bem?\n\n` +
    `Houve uma atualização na sua designação de indicadores para a *${assemblyName}*.\n` +
    `Confira os detalhes atualizados no seu link:\n${url}`
  );
}

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildAttendanceShareMessage(total: number): string {
  return `A assistência dessa sessão foi de ${total} presentes`;
}

export function buildUniversalAccessMessage(
  assemblyName: string,
  eventDate: string,
  url: string
): string {
  const formattedDate = formatEventDate(eventDate);
  return (
    `Olá irmãos! Segue o link único para consultar a escala de indicadores da *${assemblyName}* (${formattedDate}):\n` +
    `${url}\n\n` +
    `Basta abrir o link e digitar seu número de WhatsApp (com DDD) para ver seu turno, bloco, capitão e colegas.`
  );
}

export function buildMesaLinkMessage(
  memberName: string,
  assemblyName: string,
  eventDate: string,
  url: string
): string {
  const formattedDate = formatEventDate(eventDate);
  const greeting = memberName.trim() ? `Olá, ${memberName.trim()}!` : "Olá!";
  return (
    `${greeting} Tudo bem?\n\n` +
    `Segue o link do *Painel da Mesa* (Assistência e Voluntários) para a *${assemblyName}* (${formattedDate}):\n` +
    `${url}`
  );
}
