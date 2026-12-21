import { create } from 'zustand';
import { createClient } from '@/lib/supabase/client';

const supabase = createClient();

export type EmployeeStatus = 'ativo' | 'inativo' | 'aviso_previo';

export interface Employee {
  id: string;
  name: string;
  cpf: string;
  phone: string;
  role: string;
  admission_date: string;
  status: EmployeeStatus;
  team: string;
  // Novos campos — todos opcionais
  employee_number?: number | string | null;
  nickname?: string;
  salary?: number;
  pagador?: 'BUDDY' | 'CASANA';
  employment_type?: 'CLT' | 'PJ' | 'MEI' | 'Avulso';
  pix_type?: 'CPF' | 'CNPJ' | 'Telefone' | 'Email' | 'Aleatoria';
  pix_key?: string;
  dismissal_date?: string;
  notice_start_date?: string;
  notice_end_date?: string;
  last_work_date?: string;
  dismissal_type?: 'pedido_com' | 'pedido_sem' | 'empresa_com' | 'empresa_sem';
  salary_family?: boolean;
  recebe_vr?: boolean;
  photo_url?: string | null;
  birth_date?: string | null;
}

export type Status = "presence" | "absence" | "justified_absence" | "half_presence" | "suspension" | "holiday" | null;

export interface AttendanceRecord {
  status: Status;
  observation?: string;
  discount_dsr?: boolean;
}

const DSR_TAG = "[DSR]";
const HOLIDAY_TAG = "[FERIADO]";
const BIRTH_DATE_CACHE_KEY = "ponto_emp_birth_dates_v1";

function getBirthDateCache(): Record<string, string | null> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(BIRTH_DATE_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function setBirthDateCacheEntry(empId: string, birthDate?: string | null) {
  if (typeof window === "undefined") return;
  try {
    const cache = getBirthDateCache();
    if (birthDate) {
      cache[empId] = birthDate;
    } else {
      delete cache[empId];
    }
    localStorage.setItem(BIRTH_DATE_CACHE_KEY, JSON.stringify(cache));
  } catch {}
}

function isMissingBirthDateColumnError(error: any): boolean {
  const msg = `${error?.message || ""} ${error?.details || ""} ${error?.hint || ""}`.toLowerCase();
  return msg.includes("birth_date") && (error?.code === "PGRST204" || error?.code === "42703" || msg.includes("column"));
}

export function parseAttendanceObservation(rawObs?: string | null, rawDsr?: boolean): {
  observation?: string;
  discount_dsr: boolean;
  is_holiday: boolean;
} {
  const str = (rawObs || "").trim();
  const hasDsrTag = str.startsWith(DSR_TAG) || str.includes(DSR_TAG);
  const hasHolidayTag = str.startsWith(HOLIDAY_TAG) || str.includes(HOLIDAY_TAG);
  const cleanObs = str
    .replace(/\[DSR\]\s*/g, "")
    .replace(/\[FERIADO\]\s*/g, "")
    .trim();
  return {
    observation: cleanObs || undefined,
    discount_dsr: Boolean(rawDsr) || hasDsrTag,
    is_holiday: hasHolidayTag,
  };
}

export function serializeAttendanceObservation(
  observation?: string,
  discount_dsr?: boolean,
  is_holiday?: boolean
): string | null {
  const cleanObs = (observation || "")
    .replace(/\[DSR\]\s*/g, "")
    .replace(/\[FERIADO\]\s*/g, "")
    .trim();
  const tags: string[] = [];
  if (is_holiday) tags.push(HOLIDAY_TAG);
  if (discount_dsr) tags.push(DSR_TAG);
  if (tags.length > 0) {
    return cleanObs ? `${tags.join(" ")} ${cleanObs}` : tags.join(" ");
  }
  return cleanObs || null;
}

export interface MonthDsrResult {
  totalDsr: number;
  dsrQ1: number;
  dsrQ2: number;
  saturdayToTriggerDays: Record<number, number[]>;
  triggerDayToSaturday: Record<number, number>;
}

export function calculateMonthDsr(
  attendance: Record<string, Record<string, AttendanceRecord | Status>>,
  employeeId: string,
  year: number,
  month1Indexed: number
): MonthDsrResult {
  const month0 = month1Indexed - 1;
  const daysInMonth = new Date(year, month1Indexed, 0).getDate();
  const weekTriggers: Record<number, number[]> = {};
  const triggerDayToSaturday: Record<number, number> = {};

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${String(month1Indexed).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const record = attendance[dateStr]?.[employeeId];
    if (!record || typeof record === "string") continue;

    const hasDsrFlag =
      Boolean(record.discount_dsr) ||
      Boolean(record.observation && record.observation.includes(DSR_TAG));

    if (
      hasDsrFlag &&
      (record.status === "absence" ||
        record.status === "half_presence" ||
        record.status === "suspension")
    ) {
      const dObj = new Date(year, month0, day);
      const dow = dObj.getDay(); // 0 (Sun) .. 6 (Sat)
      const saturdayDay = day + (6 - dow);
      if (!weekTriggers[saturdayDay]) {
        weekTriggers[saturdayDay] = [];
      }
      weekTriggers[saturdayDay].push(day);
      triggerDayToSaturday[day] = saturdayDay;
    }
  }

  let totalDsr = 0;
  let dsrQ1 = 0;
  let dsrQ2 = 0;
  const saturdayToTriggerDays: Record<number, number[]> = {};

  Object.entries(weekTriggers).forEach(([satStr, triggers]) => {
    const satDay = Number(satStr);
    totalDsr += 1;
    const firstTrigger = triggers[0];
    if (firstTrigger <= 15) {
      dsrQ1 += 1;
    } else {
      dsrQ2 += 1;
    }
    if (satDay >= 1 && satDay <= daysInMonth) {
      saturdayToTriggerDays[satDay] = triggers;
    }
  });

  return {
    totalDsr,
    dsrQ1,
    dsrQ2,
    saturdayToTriggerDays,
    triggerDayToSaturday,
  };
}

export interface Payment {
  id: string;
  employee_id: string;
  period_month: number;
  period_year: number;
  payment_type: 'quinzena1' | 'quinzena2' | 'mensal';
  gross_amount: number;
  net_amount: number;
  paid: boolean;
  paid_at?: string;
  receipt_url?: string;
  created_at?: string;
}

export interface Tax {
  id: string;
  name: string;
  company: 'BUDDY' | 'CASANA';
  amount: number;
  due_date: string;
  paid_at?: string;
  competence_month: number;
  competence_year: number;
  created_at?: string;
}

export interface SalaryHistory {
  id: string;
  employee_id: string;
  old_salary: number;
  new_salary: number;
  effective_date: string;
  notes?: string;
  created_at?: string;
}

interface AppState {
  employees: Employee[];
  attendance: Record<string, Record<string, AttendanceRecord | Status>>;
  draftAttendance: Record<string, Record<string, AttendanceRecord>>;
  isLoading: boolean;
  payments: Payment[];
  taxes: Tax[];
  salaryHistory: SalaryHistory[];

  fetchData: () => Promise<void>;
  addEmployee: (emp: Omit<Employee, 'id'>) => Promise<void>;
  updateEmployee: (id: string, data: Partial<Employee>) => Promise<void>;
  deleteEmployee: (id: string) => Promise<void>;
  saveAttendance: (date: string, data: Record<string, AttendanceRecord>) => Promise<boolean>;
  setDraftAttendance: (date: string, data: Record<string, AttendanceRecord>) => void;

  fetchPayments: () => Promise<void>;
  addPayment: (p: Omit<Payment, 'id' | 'created_at'>) => Promise<void>;
  updatePayment: (id: string, data: Partial<Payment>) => Promise<void>;
  deletePayment: (id: string) => Promise<void>;

  fetchTaxes: () => Promise<void>;
  addTax: (t: Omit<Tax, 'id' | 'created_at'>) => Promise<void>;
  updateTax: (id: string, data: Partial<Tax>) => Promise<void>;
  deleteTax: (id: string) => Promise<void>;

  addSalaryHistory: (s: Omit<SalaryHistory, 'id' | 'created_at'>) => Promise<void>;
}

export const useStore = create<AppState>()((set, get) => ({
  employees: [],
  attendance: {},
  draftAttendance: {},
  isLoading: true,
  payments: [],
  taxes: [],
  salaryHistory: [],

  fetchData: async () => {
    set({ isLoading: true });

    // Fetch employees
    const { data: empData, error: empError } = await supabase.from('employees').select('*').order('employee_number', { ascending: true, nullsFirst: false });
    if (empError) console.error("Error fetching employees:", empError);

    // Fetch attendance (paginated to handle >1000 rows)
    let allAttData: any[] = [];
    let hasMore = true;
    let page = 0;
    while (hasMore) {
      const { data: attData, error: attError } = await supabase
        .from('attendance')
        .select('*')
        .range(page * 1000, (page + 1) * 1000 - 1);
        
      if (attError) {
        console.error("Error fetching attendance:", attError);
        break;
      }
      
      if (attData && attData.length > 0) {
        allAttData = [...allAttData, ...attData];
        if (attData.length < 1000) {
          hasMore = false;
        } else {
          page++;
        }
      } else {
        hasMore = false;
      }
    }

    // Transform attendance data
    const attendanceRecord: Record<string, Record<string, AttendanceRecord>> = {};
    if (allAttData.length > 0) {
      allAttData.forEach(item => {
        if (!attendanceRecord[item.date]) {
          attendanceRecord[item.date] = {};
        }
        const parsed = parseAttendanceObservation(item.observation, item.discount_dsr);
        const resolvedStatus: Status =
          item.status === 'holiday' || parsed.is_holiday ? 'holiday' : (item.status as Status);
        attendanceRecord[item.date][item.employee_id] = {
          status: resolvedStatus,
          observation: parsed.observation,
          discount_dsr: resolvedStatus === 'holiday' ? false : parsed.discount_dsr
        };
      });
    }

    const birthCache = getBirthDateCache();
    const mergedEmployees = (empData || []).map((e: Employee) => ({
      ...e,
      birth_date: e.birth_date || birthCache[e.id] || null,
    }));

    set({
      employees: mergedEmployees,
      attendance: attendanceRecord,
      isLoading: false
    });
  },

  addEmployee: async (emp) => {
    const { data, error } = await supabase.from('employees').insert([emp]).select().single();
    if (error) {
      if (isMissingBirthDateColumnError(error) && 'birth_date' in emp) {
        const { birth_date, ...rest } = emp;
        const fallback = await supabase.from('employees').insert([rest]).select().single();
        if (fallback.error) {
          console.error("Error adding employee:", fallback.error);
          return;
        }
        if (fallback.data) {
          if (birth_date) setBirthDateCacheEntry(fallback.data.id, birth_date);
          set((state) => ({
            employees: [...state.employees, { ...fallback.data, birth_date: birth_date || null }]
          }));
        }
        return;
      }
      console.error("Error adding employee:", error);
      return;
    }
    if (data) {
      if (emp.birth_date !== undefined) setBirthDateCacheEntry(data.id, emp.birth_date);
      set((state) => ({ employees: [...state.employees, data] }));
    }
  },

  updateEmployee: async (id, data) => {
    const { error } = await supabase.from('employees').update(data).eq('id', id);
    if (error) {
      if (isMissingBirthDateColumnError(error) && 'birth_date' in data) {
        const { birth_date, ...rest } = data;
        setBirthDateCacheEntry(id, birth_date);
        if (Object.keys(rest).length > 0) {
          const fallback = await supabase.from('employees').update(rest).eq('id', id);
          if (fallback.error) {
            console.error("Error updating employee:", fallback.error);
            return;
          }
        }
        set((state) => ({
          employees: state.employees.map(e => e.id === id ? { ...e, ...data } : e)
        }));
        return;
      }
      console.error("Error updating employee:", error);
      return;
    }
    if ('birth_date' in data) setBirthDateCacheEntry(id, data.birth_date);
    set((state) => ({
      employees: state.employees.map(e => e.id === id ? { ...e, ...data } : e)
    }));
  },

  deleteEmployee: async (id) => {
    const { error } = await supabase.from('employees').delete().eq('id', id);
    if (error) {
      console.error("Error deleting employee:", error);
      return;
    }
    set((state) => ({
      employees: state.employees.filter(e => e.id !== id)
    }));
  },

  saveAttendance: async (date, data) => {
    const normalizedData: Record<string, AttendanceRecord> = {};
    const upserts = Object.keys(data).map(employeeId => {
      const rec = data[employeeId];
      const isHoliday = rec.status === 'holiday';
      const canHaveDsr = rec.status === 'absence' || rec.status === 'half_presence' || rec.status === 'suspension';
      const discountDsr = canHaveDsr ? Boolean(rec.discount_dsr) : false;
      const parsed = parseAttendanceObservation(rec.observation, discountDsr);
      normalizedData[employeeId] = {
        status: rec.status,
        observation: parsed.observation,
        discount_dsr: discountDsr
      };
      return {
        date,
        employee_id: employeeId,
        // Mantém compatibilidade com o ENUM attendance_status do Supabase sem exigir migração SQL
        status: isHoliday ? 'justified_absence' : rec.status,
        observation: serializeAttendanceObservation(parsed.observation, discountDsr, isHoliday)
      };
    });

    if (upserts.length === 0) return true;

    const { error } = await supabase
      .from('attendance')
      .upsert(upserts, { onConflict: 'date,employee_id' });

    if (error) {
      console.error("Error saving attendance:", error);
      return false;
    }

    set((state) => ({
      attendance: { ...state.attendance, [date]: { ...state.attendance[date], ...normalizedData } },
      draftAttendance: { ...state.draftAttendance, [date]: {} }
    }));
    return true;
  },

  setDraftAttendance: (date, data) => set((state) => ({
    draftAttendance: { ...state.draftAttendance, [date]: { ...state.draftAttendance[date], ...data } }
  })),

  // ─── Payments ───────────────────────────────

  fetchPayments: async () => {
    const { data, error } = await supabase
      .from('payments')
      .select('*')
      .order('period_year', { ascending: false })
      .order('period_month', { ascending: false });
    if (error) {
      console.error("Error fetching payments:", error);
      return;
    }
    set({ payments: data || [] });
  },

  addPayment: async (p) => {
    const { data, error } = await supabase.from('payments').insert([p]).select().single();
    if (error) {
      console.error("Error adding payment:", error);
      return;
    }
    if (data) {
      set((state) => ({ payments: [data, ...state.payments] }));
    }
  },

  updatePayment: async (id, data) => {
    const { error } = await supabase.from('payments').update(data).eq('id', id);
    if (error) {
      console.error("Error updating payment:", error);
      return;
    }
    set((state) => ({
      payments: state.payments.map(p => p.id === id ? { ...p, ...data } : p)
    }));
  },

  deletePayment: async (id) => {
    const { error } = await supabase.from('payments').delete().eq('id', id);
    if (error) {
      console.error("Error deleting payment:", error);
      return;
    }
    set((state) => ({
      payments: state.payments.filter(p => p.id !== id)
    }));
  },

  // ─── Taxes ──────────────────────────────────

  fetchTaxes: async () => {
    const { data, error } = await supabase
      .from('taxes')
      .select('*')
      .order('due_date', { ascending: false });
    if (error) {
      console.error("Error fetching taxes:", error);
      return;
    }
    set({ taxes: data || [] });
  },

  addTax: async (t) => {
    const { data, error } = await supabase.from('taxes').insert([t]).select().single();
    if (error) {
      console.error("Error adding tax:", error);
      return;
    }
    if (data) {
      set((state) => ({ taxes: [data, ...state.taxes] }));
    }
  },

  updateTax: async (id, data) => {
    const { error } = await supabase.from('taxes').update(data).eq('id', id);
    if (error) {
      console.error("Error updating tax:", error);
      return;
    }
    set((state) => ({
      taxes: state.taxes.map(t => t.id === id ? { ...t, ...data } : t)
    }));
  },

  deleteTax: async (id) => {
    const { error } = await supabase.from('taxes').delete().eq('id', id);
    if (error) {
      console.error("Error deleting tax:", error);
      return;
    }
    set((state) => ({
      taxes: state.taxes.filter(t => t.id !== id)
    }));
  },

  // ─── Salary History ─────────────────────────

  addSalaryHistory: async (s) => {
    const { data, error } = await supabase.from('salary_history').insert([s]).select().single();
    if (error) {
      console.error("Error adding salary history:", error);
      return;
    }
    if (data) {
      set((state) => ({ salaryHistory: [data, ...state.salaryHistory] }));
    }
  },
}));
