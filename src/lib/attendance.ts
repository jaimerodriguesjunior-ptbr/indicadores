import { Shift } from "./types";

/**
 * Returns true for session shifts where attendance is counted (e.g. Matutino and Vespertino),
 * excluding lunch/break shifts.
 */
export function isAttendanceShift(shift: Shift): boolean {
  const norm = shift.name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
  if (norm.includes("almoco") || norm.includes("intervalo")) {
    return false;
  }
  return true;
}
