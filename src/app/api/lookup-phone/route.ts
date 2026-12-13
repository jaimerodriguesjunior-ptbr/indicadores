import { NextResponse } from "next/server";
import { fetchAssemblies, pickDefaultAssembly } from "@/lib/assemblies";
import { getSupabaseClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

function stripCountryCode(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("55") && digits.length >= 12) {
    return digits.slice(2);
  }
  return digits;
}

function phoneMatches(storedPhone: string, inputPhone: string): boolean {
  const a = stripCountryCode(storedPhone);
  const b = stripCountryCode(inputPhone);
  if (!a || !b || b.length < 8) return false;
  if (a === b) return true;

  // Handle Brazilian 8-digit vs 9-digit mobile numbers with same DDD
  if (a.length >= 10 && b.length >= 10) {
    const aDdd = a.slice(0, 2);
    const bDdd = b.slice(0, 2);
    const aLast8 = a.slice(-8);
    const bLast8 = b.slice(-8);
    if (aDdd === bDdd && aLast8 === bLast8) return true;
  }

  // If user typed only 8 or 9 digits without DDD, match exact tail
  if (b.length <= 9 && a.endsWith(b)) return true;

  return false;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { phone?: string };
    const phone = String(body.phone ?? "").trim();
    const digits = stripCountryCode(phone);

    if (digits.length < 8) {
      return NextResponse.json(
        { error: "Digite seu número completo com DDD (mínimo 8 dígitos)." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseClient();
    const assemblies = await fetchAssemblies(supabase);
    const targetAssembly = pickDefaultAssembly(assemblies);

    if (!targetAssembly) {
      return NextResponse.json(
        { error: "Nenhuma assembleia ativa encontrada." },
        { status: 404 }
      );
    }

    const [volRes, mesaRes] = await Promise.all([
      supabase
        .from("volunteers")
        .select("id, name, congregation, city_name, phone, access_token")
        .eq("assembly_id", targetAssembly.id),
      supabase
        .from("mesa_members")
        .select("id, name, role, phone")
        .eq("assembly_id", targetAssembly.id),
    ]);

    if (volRes.error) throw volRes.error;
    if (mesaRes.error) throw mesaRes.error;

    const volunteerMatches = (volRes.data ?? [])
      .filter((v) => phoneMatches(v.phone ?? "", phone))
      .map((v) => ({
        id: v.id as string,
        name: v.name as string,
        congregation: (v.congregation as string) ?? "",
        city_name: (v.city_name as string) ?? "",
        access_token: v.access_token as string,
      }));

    const mesaMatches = (mesaRes.data ?? [])
      .filter((m) => (m.name ?? "").trim().length > 0 && phoneMatches(m.phone ?? "", phone))
      .map((m) => ({
        id: m.id as string,
        name: m.name as string,
        role: m.role as string,
      }));

    return NextResponse.json({
      assembly: {
        id: targetAssembly.id,
        name: targetAssembly.name,
        event_date: targetAssembly.event_date,
        location: targetAssembly.location,
      },
      volunteers: volunteerMatches,
      mesaMatches,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Erro ao localizar seu cadastro.",
      },
      { status: 500 }
    );
  }
}
