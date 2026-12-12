export type Proximity = "local" | "media" | "distante";
export type Qualification = "A" | "SM" | "PE";
export type Availability = "todos" | "manha" | "almoco_tarde" | "tarde";
export type AssemblyStatus = "draft" | "published";
export type MesaRole = "responsavel" | "ajudante";

export interface City {
  id: string;
  name: string;
  proximity: Proximity;
  created_at?: string;
}

export interface Assembly {
  id: string;
  name: string;
  event_date: string; // YYYY-MM-DD
  location: string | null;
  status: AssemblyStatus;
  published_at: string | null;
  created_at?: string;
}

export interface MesaMember {
  id: string;
  assembly_id: string;
  role: MesaRole;
  name: string;
  phone: string;
  has_whatsapp: boolean;
  sort_order: number;
}

export interface Shift {
  id: string;
  assembly_id: string;
  name: string;
  start_time: string;
  end_time: string;
  is_early_morning: boolean;
  sort_order: number;
}

export interface Group {
  id: string;
  assembly_id: string;
  name: string;
  description: string;
  sort_order: number;
}

export interface Post {
  id: string;
  group_id: string;
  name: string;
  is_captain: boolean;
  sort_order: number;
}

export interface Volunteer {
  id: string;
  assembly_id: string;
  name: string;
  qualification: Qualification;
  can_be_captain: boolean;
  phone: string;
  has_whatsapp: boolean;
  congregation: string;
  city_id: string | null;
  city_name: string;
  availability: Availability;
  notes: string;
  access_token: string;
}

export interface Assignment {
  id: string;
  assembly_id: string;
  shift_id: string;
  post_id: string;
  volunteer_id: string | null;
  is_locked: boolean;
  changed_since_publish: boolean;
  updated_at?: string;
}

export interface SwapLog {
  id: string;
  assembly_id: string;
  description: string;
  affected_volunteer_ids: string[];
  created_at: string;
}

export interface AttendanceCount {
  id: string;
  assembly_id: string;
  shift_id: string;
  group_id: string;
  count: number;
  reported_by_volunteer_id: string | null;
  updated_at: string;
}

export interface AssemblyFullData {
  assembly: Assembly;
  mesa: MesaMember[];
  shifts: Shift[];
  groups: Group[];
  posts: Post[];
  volunteers: Volunteer[];
  assignments: Assignment[];
  cities: City[];
  swapLogs: SwapLog[];
}

export interface AiOperation {
  shift_id: string;
  post_id: string;
  volunteer_id: string | null;
  shiftName: string;
  groupName: string;
  postName: string;
  fromVolunteerId: string | null;
  fromVolunteerName: string | null;
  toVolunteerId: string | null;
  toVolunteerName: string | null;
  wasLocked: boolean;
}

export interface AiProposal {
  id: string;
  title: string;
  summary: string;
  operations: AiOperation[];
  errors: string[];
  warnings: string[];
  touchesLockedCount: number;
}

