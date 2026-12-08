"use client";

import { useState, useMemo } from "react";
import { cn } from "@/lib/utils";
import { useStore, Employee, Status, AttendanceRecord } from "@/store/useStore";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  MessageSquare,
  User,
  AlertTriangle,
  Check,
  FileText,
  Printer,
  ShieldAlert,
  Ban,
  CheckCircle2,
  X
} from "lucide-react";

const statusConfig = {
  presence: { label: "Presença", short: "P", color: "bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-600", dot: "bg-emerald-500" },
  absence: { label: "Falta", short: "F", color: "bg-red-500 hover:bg-red-600 text-white border-red-600", dot: "bg-red-500" },
  justified_absence: { label: "Justificada", short: "FJ", color: "bg-yellow-500 hover:bg-yellow-600 text-white border-yellow-600", dot: "bg-yellow-500" },
  half_presence: { label: "Meia Pres.", short: "M", color: "bg-orange-500 hover:bg-orange-600 text-white border-orange-600", dot: "bg-orange-500" },
  suspension: { label: "Suspensão", short: "S", color: "bg-gray-800 hover:bg-gray-900 text-white border-gray-900 dark:bg-gray-700 dark:hover:bg-gray-600", dot: "bg-gray-800 dark:bg-gray-400" },
  holiday: { label: "Feriado", short: "FE", color: "bg-sky-500 hover:bg-sky-600 text-white border-sky-600", dot: "bg-sky-500" },
};

function formatDateBr(isoDate?: string): string {
  if (!isoDate) return "___/___/____";
  const parts = isoDate.slice(0, 10).split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatShortDateBr(isoDate?: string): string {
  if (!isoDate) return "--/--";
  const parts = isoDate.slice(0, 10).split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

function addDaysIso(isoDate: string, daysToAdd: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + daysToAdd);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function getNextWorkDayIso(isoDate: string): string {
  let next = addDaysIso(isoDate, 1);
  const [y, m, d] = next.split("-").map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  if (dow === 6) next = addDaysIso(next, 2); // Sábado -> Segunda
  if (dow === 0) next = addDaysIso(next, 1); // Domingo -> Segunda
  return next;
}

function numberToExtenso(num: number): string {
  const extenso = [
    "zero", "um", "dois", "três", "quatro", "cinco",
    "seis", "sete", "oito", "nove", "dez",
    "onze", "doze", "treze", "quatorze", "quinze"
  ];
  if (num > 0 && num < 16) return extenso[num];
  return String(num);
}

export type DocType = "advertencia" | "suspensao";
export type ReasonType = "falta" | "celular" | "atraso" | "insubordinacao" | "outro";

const FALTA_AVISADA_TAG = "Falta avisada (Sem advertência)";

function isExcusedAbsenceObs(obs?: string): boolean {
  if (!obs) return false;
  const lower = obs.toLowerCase();
  return (
    lower.includes("falta avisada") ||
    lower.includes("sem advertência") ||
    lower.includes("sem advertencia") ||
    lower.includes("avisou que iria faltar") ||
    lower.includes("isento de advertência") ||
    lower.includes("isento de advertencia")
  );
}

interface DisciplinarySuggestion {
  level: "none" | "excused_absence" | "advertencia" | "suspensao_1d" | "suspensao_3d" | "history_adv" | "history_susp1" | "history_susp3" | "serving_suspension";
  badgeText: string;
  subText?: string;
  actionLabel: string;
  badgeClass: string;
  suggestedDocType: DocType;
  suggestedDuration: number;
  faltaDate: string;
  emissionDate: string;
  suspensionStartDate: string;
  isPendingFromRecentAbsence?: boolean;
}

export default function ApontamentoPage() {
  const { employees, attendance, draftAttendance, setDraftAttendance, saveAttendance } = useStore();
  const [searchTerm, setSearchTerm] = useState("");
  const [date, setDate] = useState<string>(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().split('T')[0];
  });
  
  // Observation Dialog
  const [obsDialogOpen, setObsDialogOpen] = useState(false);
  const [activeEmpId, setActiveEmpId] = useState<string | null>(null);
  const [tempObs, setTempObs] = useState("");
  const [tempExcusedWarning, setTempExcusedWarning] = useState(false);
  const [zoomedPhotoId, setZoomedPhotoId] = useState<string | null>(null);

  // Disciplinary Generator Modal State (Advertência & Suspensão)
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docEmpId, setDocEmpId] = useState<string | null>(null);
  const [docType, setDocType] = useState<DocType>("advertencia");
  const [docNumber, setDocNumber] = useState("001");
  const [docEmissionDate, setDocEmissionDate] = useState(date);
  const [docEmpName, setDocEmpName] = useState("");
  const [docEmpRole, setDocEmpRole] = useState("");
  const [docReasonType, setDocReasonType] = useState<ReasonType>("falta");
  const [docFaltaDate, setDocFaltaDate] = useState(date);
  const [docCustomReason, setDocCustomReason] = useState("");
  const [docDurationNum, setDocDurationNum] = useState<number>(1);
  const [docSuspensionStart, setDocSuspensionStart] = useState(date);
  const [docSuspensionEnd, setDocSuspensionEnd] = useState(date);
  const [autoRecordInAttendance, setAutoRecordInAttendance] = useState(true);

  const isWithinLast7DaysOfNotice = (emp: Employee, dateStr: string): boolean => {
    if (emp.dismissal_type !== "empresa_com" || !emp.notice_end_date) return false;
    const end = new Date(emp.notice_end_date + "T00:00:00");
    const current = new Date(dateStr + "T00:00:00");
    const start = new Date(end);
    start.setDate(end.getDate() - 6);
    return current >= start && current <= end;
  };

  const currentAttendance = useMemo(() => {
    const loaded: Record<string, AttendanceRecord> = {};
    if (attendance[date]) {
      Object.entries(attendance[date]).forEach(([id, record]) => {
        if (typeof record === 'string') {
          loaded[id] = { status: record as Status };
        } else {
          loaded[id] = record as AttendanceRecord;
        }
      });
    }

    employees.forEach(emp => {
      if (emp.status !== "inativo" && isWithinLast7DaysOfNotice(emp, date)) {
        if (emp.admission_date) {
          const adDateStr = emp.admission_date.slice(0, 10);
          if (adDateStr > date) return;
        }
        const currentDay = new Date(date + "T00:00:00");
        const dayOfWeek = currentDay.getDay();
        const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;
        
        if (!loaded[emp.id]) {
          loaded[emp.id] = { 
            status: isWeekday ? 'presence' : 'absence',
            observation: isWeekday ? "Aviso Prévio (Dispensa de Trabalho)" : "Sábado/Domingo"
          };
        }
      }
    });

    if (draftAttendance[date]) {
      Object.entries(draftAttendance[date]).forEach(([id, record]) => {
        loaded[id] = { ...loaded[id], ...record };
      });
    }
    return loaded;
  }, [date, attendance, draftAttendance, employees]);

  // Helper to get combined attendance record for any employee on any date (merging saved + draft)
  const getMergedRecord = (empId: string, dStr: string): AttendanceRecord | undefined => {
    const saved = attendance[dStr]?.[empId];
    const base: AttendanceRecord | undefined =
      typeof saved === "string" ? { status: saved as Status } : saved ? { ...saved } : undefined;
    const draft = draftAttendance[dStr]?.[empId];
    if (draft) {
      return { ...(base || { status: null }), ...draft };
    }
    return base;
  };

  // Compute automatic disciplinary suggestion for an employee on the selected `date`
  // Rules:
  // 1) 1 Falta sem justificativa -> ADVERTÊNCIA ("Deve-se aplicar Advertência")
  // 2) Levou Advertência + 1 falta sem justificativa -> Suspensão de 1 dia ("Deve-se aplicar Suspensão de 1 dia")
  // 3) Suspendeu 1 dia + 1 falta sem justificativa -> Suspensão de 3 dias ("Deve-se aplicar Suspensão de 3 dias")
  const getDisciplinarySuggestion = (emp: Employee): DisciplinarySuggestion => {
    const allDatesSet = new Set<string>([
      ...Object.keys(attendance),
      ...Object.keys(draftAttendance),
      date,
    ]);
    const sortedDates = Array.from(allDatesSet).sort();

    // Baseline cycle start date for automatic absence counting (2026-11-30 onwards, plus any explicit disciplinary observation/suspension on any date)
    const CYCLE_START = "2026-11-30";

    let priorUnjustifiedAbsences: string[] = [];
    let hasReceivedAdvertencia = false;
    let lastAdvertenciaDate = "";
    let hasReceivedSuspensao1d = false;
    let lastSuspensao1dDate = "";
    let hasReceivedSuspensao3d = false;

    for (const dStr of sortedDates) {
      if (dStr >= date) break;
      const rec = getMergedRecord(emp.id, dStr);
      if (!rec) continue;
      const obsLower = (rec.observation || "").toLowerCase();

      if (
        (obsLower.includes("advertência") || obsLower.includes("advertencia")) &&
        !isExcusedAbsenceObs(rec.observation)
      ) {
        hasReceivedAdvertencia = true;
        lastAdvertenciaDate = dStr;
      }
      if (rec.status === "suspension" || obsLower.includes("suspensão") || obsLower.includes("suspensao")) {
        if (obsLower.includes("3 dias") || obsLower.includes("três dias")) {
          hasReceivedSuspensao3d = true;
        } else {
          hasReceivedSuspensao1d = true;
          lastSuspensao1dDate = dStr;
        }
      }
      if (rec.status === "absence" && dStr >= CYCLE_START && !isExcusedAbsenceObs(rec.observation)) {
        priorUnjustifiedAbsences.push(dStr);
      }
    }

    // Determine the employee's disciplinary stage prior to `date`:
    // Stage 0: No prior Advertência / 0 prior unjustified absences -> Next absence = Advertência
    // Stage 1: Has Advertência (or 1 prior unjustified absence) -> Next absence = Suspensão de 1 dia
    // Stage 2: Has Suspensão 1 dia (or 2+ prior unjustified absences) -> Next absence = Suspensão de 3 dias
    const effectivePriorStage =
      hasReceivedSuspensao1d || hasReceivedSuspensao3d || priorUnjustifiedAbsences.length >= 2
        ? 2
        : hasReceivedAdvertencia || priorUnjustifiedAbsences.length === 1
        ? 1
        : 0;

    const todayRec = currentAttendance[emp.id] || { status: null };
    const todayObsLower = (todayRec.observation || "").toLowerCase();

    // Case A: Employee is marked with Suspensão today
    if (todayRec.status === "suspension") {
      const lastAbs = priorUnjustifiedAbsences[priorUnjustifiedAbsences.length - 1] || addDaysIso(date, -1);
      const is3Days = todayObsLower.includes("3 dias");
      return {
        level: "serving_suspension",
        badgeText: is3Days ? "⛔ Cumprindo Suspensão (3 dias)" : "⛔ Cumprindo Suspensão (1 dia)",
        subText: `Ref. falta ${formatShortDateBr(lastAbs)}`,
        actionLabel: "Imprimir PDF",
        badgeClass: "bg-slate-900 text-white border-slate-800 hover:bg-slate-800",
        suggestedDocType: "suspensao",
        suggestedDuration: is3Days ? 3 : 1,
        faltaDate: lastAbs,
        emissionDate: date,
        suspensionStartDate: date,
      };
    }

    // Case B: Employee is marked with FALTA (unjustified absence) TODAY (`date`)
    if (todayRec.status === "absence") {
      if (isExcusedAbsenceObs(todayRec.observation)) {
        return {
          level: "excused_absence",
          badgeText: "🤝 Falta Avisada (Sem Advertência)",
          subText: "Desconta o dia, mas não gera advertência/suspensão",
          actionLabel: "Remover Isenção",
          badgeClass: "bg-teal-50 text-teal-800 border-teal-300 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800",
          suggestedDocType: "advertencia",
          suggestedDuration: 1,
          faltaDate: date,
          emissionDate: date,
          suspensionStartDate: date,
        };
      }

      const nextWorkDay = getNextWorkDayIso(date);
      if (effectivePriorStage === 0) {
        return {
          level: "advertencia",
          badgeText: "⚠️ Deve-se aplicar Advertência",
          subText: "1ª Falta s/ justificativa",
          actionLabel: "Gerar Advertência",
          badgeClass: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-400 hover:bg-amber-500/25",
          suggestedDocType: "advertencia",
          suggestedDuration: 1,
          faltaDate: date,
          emissionDate: nextWorkDay,
          suspensionStartDate: nextWorkDay,
        };
      } else if (effectivePriorStage === 1) {
        return {
          level: "suspensao_1d",
          badgeText: "🚨 Deve-se aplicar Suspensão de 1 dia",
          subText: "Adv. + 1 Falta s/ justificativa",
          actionLabel: "Gerar Suspensão (1d)",
          badgeClass: "bg-red-500/15 text-red-800 dark:text-red-300 border-red-400 hover:bg-red-500/25",
          suggestedDocType: "suspensao",
          suggestedDuration: 1,
          faltaDate: date,
          emissionDate: nextWorkDay,
          suspensionStartDate: nextWorkDay,
        };
      } else {
        return {
          level: "suspensao_3d",
          badgeText: "⛔ Deve-se aplicar Suspensão de 3 dias",
          subText: "Susp. 1d + 1 Falta s/ justificativa",
          actionLabel: "Gerar Suspensão (3d)",
          badgeClass: "bg-purple-600/15 text-purple-900 dark:text-purple-300 border-purple-400 hover:bg-purple-600/25",
          suggestedDocType: "suspensao",
          suggestedDuration: 3,
          faltaDate: date,
          emissionDate: nextWorkDay,
          suspensionStartDate: nextWorkDay,
        };
      }
    }

    // Case C: Employee is NOT absent today (e.g., returned to work on 01/12 after missing 30/11, or it's 14/12 after missing 13/12)
    // Check if the most recent prior unjustified absence hasn't been punished yet!
    const lastAbsenceDate = priorUnjustifiedAbsences[priorUnjustifiedAbsences.length - 1];
    if (lastAbsenceDate) {
      const penalizedToday =
        todayObsLower.includes("advertência") ||
        todayObsLower.includes("advertencia") ||
        todayObsLower.includes("suspensão") ||
        todayObsLower.includes("suspensao");
      const penalizedAfterLastAbsence =
        (lastAdvertenciaDate && lastAdvertenciaDate >= lastAbsenceDate) ||
        (lastSuspensao1dDate && lastSuspensao1dDate >= lastAbsenceDate) ||
        penalizedToday;

      if (!penalizedAfterLastAbsence) {
        // How many absences up to lastAbsenceDate?
        const countUpToLast = priorUnjustifiedAbsences.length;
        if (countUpToLast === 1 && !hasReceivedAdvertencia && !hasReceivedSuspensao1d) {
          return {
            level: "advertencia",
            badgeText: `⚠️ Faltou em ${formatShortDateBr(lastAbsenceDate)}: Deve-se aplicar Advertência`,
            subText: "Aplicar no retorno hoje",
            actionLabel: "Aplicar Advertência (PDF)",
            badgeClass: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-400 hover:bg-amber-500/25",
            suggestedDocType: "advertencia",
            suggestedDuration: 1,
            faltaDate: lastAbsenceDate,
            emissionDate: date,
            suspensionStartDate: date,
            isPendingFromRecentAbsence: true,
          };
        } else if (countUpToLast === 2 || (hasReceivedAdvertencia && !hasReceivedSuspensao1d)) {
          return {
            level: "suspensao_1d",
            badgeText: `🚨 Faltou em ${formatShortDateBr(lastAbsenceDate)}: Deve-se aplicar Suspensão de 1 dia`,
            subText: "Suspender hoje",
            actionLabel: "Suspender 1 Dia (PDF)",
            badgeClass: "bg-red-500/15 text-red-800 dark:text-red-300 border-red-400 hover:bg-red-500/25",
            suggestedDocType: "suspensao",
            suggestedDuration: 1,
            faltaDate: lastAbsenceDate,
            emissionDate: date,
            suspensionStartDate: date,
            isPendingFromRecentAbsence: true,
          };
        } else {
          return {
            level: "suspensao_3d",
            badgeText: `⛔ Faltou em ${formatShortDateBr(lastAbsenceDate)}: Deve-se aplicar Suspensão de 3 dias`,
            subText: "Suspender 3 dias",
            actionLabel: "Suspender 3 Dias (PDF)",
            badgeClass: "bg-purple-600/15 text-purple-900 dark:text-purple-300 border-purple-400 hover:bg-purple-600/25",
            suggestedDocType: "suspensao",
            suggestedDuration: 3,
            faltaDate: lastAbsenceDate,
            emissionDate: date,
            suspensionStartDate: date,
            isPendingFromRecentAbsence: true,
          };
        }
      }
    }

    // Case D: Employee already has disciplinary history recorded
    if (todayObsLower.includes("advertência") || todayObsLower.includes("advertencia") || effectivePriorStage === 1) {
      return {
        level: "history_adv",
        badgeText: "📋 Levou Advertência",
        subText: "Próx. falta s/ justif. = Susp. 1 dia",
        actionLabel: "Gerar Doc.",
        badgeClass: "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800",
        suggestedDocType: "advertencia",
        suggestedDuration: 1,
        faltaDate: lastAbsenceDate || date,
        emissionDate: date,
        suspensionStartDate: date,
      };
    }

    if (effectivePriorStage >= 2) {
      return {
        level: "history_susp1",
        badgeText: hasReceivedSuspensao3d ? "📋 Suspendeu 3 dias" : "📋 Suspendeu 1 dia",
        subText: "Próx. falta s/ justif. = Susp. 3 dias",
        actionLabel: "Gerar Doc.",
        badgeClass: "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800",
        suggestedDocType: "suspensao",
        suggestedDuration: 3,
        faltaDate: lastAbsenceDate || date,
        emissionDate: date,
        suspensionStartDate: date,
      };
    }

    // Case E: Clean record
    return {
      level: "none",
      badgeText: "1ª Falta = Advertência",
      actionLabel: "Adv. / Susp.",
      badgeClass: "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-800",
      suggestedDocType: "advertencia",
      suggestedDuration: 1,
      faltaDate: date,
      emissionDate: date,
      suspensionStartDate: date,
    };
  };

  const openDisciplinaryModal = (emp: Employee, suggestion: DisciplinarySuggestion) => {
    setDocEmpId(emp.id);
    setDocType(suggestion.suggestedDocType);
    setDocNumber("001");
    setDocEmissionDate(suggestion.emissionDate);
    setDocEmpName(emp.name);
    setDocEmpRole(emp.role || "Colaborador");
    setDocReasonType("falta");
    setDocFaltaDate(suggestion.faltaDate);
    setDocCustomReason("");
    const dur = suggestion.suggestedDuration || 1;
    setDocDurationNum(dur);
    setDocSuspensionStart(suggestion.suspensionStartDate);
    setDocSuspensionEnd(dur > 1 ? addDaysIso(suggestion.suspensionStartDate, dur - 1) : suggestion.suspensionStartDate);
    setAutoRecordInAttendance(true);
    setDocModalOpen(true);
  };

  const handleDurationChange = (newDur: number) => {
    const validDur = Math.max(1, Math.min(30, newDur || 1));
    setDocDurationNum(validDur);
    if (validDur > 1 && docSuspensionStart) {
      setDocSuspensionEnd(addDaysIso(docSuspensionStart, validDur - 1));
    } else {
      setDocSuspensionEnd(docSuspensionStart);
    }
  };

  const handleStartDateChange = (newStart: string) => {
    setDocSuspensionStart(newStart);
    if (docDurationNum > 1 && newStart) {
      setDocSuspensionEnd(addDaysIso(newStart, docDurationNum - 1));
    } else {
      setDocSuspensionEnd(newStart);
    }
  };

  // Compute the formatted texts for the Live A4 Preview & Print
  const docReasonFinalText = useMemo(() => {
    if (docReasonType === "falta") {
      if (docType === "advertencia") {
        return `falta ao trabalho no dia ${formatDateBr(docFaltaDate)} sem justificativa`;
      }
      return `falta ao trabalho no dia ${formatDateBr(docFaltaDate)} sem justificativa e descumprimento das orientações previamente repassadas verbalmente`;
    }
    if (docReasonType === "celular") {
      return "uso do celular em horário de trabalho sem justificativas e descumprimento das orientações previamente repassadas verbalmente";
    }
    if (docReasonType === "atraso") {
      return "atrasos frequentes sem justificativas";
    }
    if (docReasonType === "insubordinacao") {
      return "insubordinação, indisciplina e desrespeito a colegas/superiores";
    }
    return docCustomReason.trim() || "(Descreva o motivo aqui)";
  }, [docReasonType, docType, docFaltaDate, docCustomReason]);

  const docDurationFinalText = useMemo(() => {
    if (docDurationNum === 1) return "1 (um) dia";
    const ext = numberToExtenso(docDurationNum);
    return `${docDurationNum} (${ext}) dias`;
  }, [docDurationNum]);

  // Apply the disciplinary record in the attendance store (and Supabase)
  const recordDisciplinaryInAttendance = async () => {
    if (!docEmpId) return;

    if (docType === "advertencia") {
      // Record on emission date (and/or falta date) that Advertência was applied
      const targetDate = docEmissionDate || date;
      const existingRec = getMergedRecord(docEmpId, targetDate) || {
        status: targetDate === date ? (currentAttendance[docEmpId]?.status || "presence") : "presence",
      };
      const notePrefix = `Advertência Disciplinar aplicada em ${formatDateBr(docEmissionDate)} (ref. falta dia ${formatDateBr(docFaltaDate)})`;
      const existingObs = (existingRec.observation || "").replace(/Advertência Disciplinar aplicada[^;|]*/gi, "").trim();
      const newObs = existingObs ? `${notePrefix} | ${existingObs}` : notePrefix;

      const updatedForTarget: AttendanceRecord = {
        ...existingRec,
        status: existingRec.status || "presence",
        observation: newObs,
      };
      setDraftAttendance(targetDate, { [docEmpId]: updatedForTarget });
      await saveAttendance(targetDate, { [docEmpId]: updatedForTarget });
    } else {
      // Suspensão: mark the suspension day(s) as `status: 'suspension'`
      const daysCount = Math.max(1, docDurationNum);
      for (let i = 0; i < daysCount; i++) {
        const suspDayStr = addDaysIso(docSuspensionStart, i);
        const existingRec = getMergedRecord(docEmpId, suspDayStr) || { status: "suspension" };
        const labelDur = daysCount === 1 ? "1 dia" : `${daysCount} dias`;
        const noteText = `Suspensão Disciplinar de ${labelDur} (ref. falta dia ${formatDateBr(docFaltaDate)})`;
        const updatedRec: AttendanceRecord = {
          ...existingRec,
          status: "suspension",
          observation: noteText,
          discount_dsr: existingRec.discount_dsr,
        };
        setDraftAttendance(suspDayStr, { [docEmpId]: updatedRec });
        await saveAttendance(suspDayStr, { [docEmpId]: updatedRec });
      }
    }
  };

  // Open an isolated print window with the exact HTML/CSS of "Gerador de Suspensão - BUDDY GENECY.html"
  const handlePrintDisciplinaryPdf = async () => {
    if (autoRecordInAttendance && docEmpId) {
      await recordDisciplinaryInAttendance();
    }

    const titleHeader = docType === "advertencia" ? "ADVERTÊNCIA DISCIPLINAR" : "SUSPENSÃO DISCIPLINAR";
    const suspensionDatesHtml =
      docDurationNum > 1
        ? `a partir do dia <strong>${formatDateBr(docSuspensionStart)}</strong> até <strong>${formatDateBr(docSuspensionEnd)}</strong>`
        : `no dia <strong>${formatDateBr(docSuspensionStart)}</strong>`;

    const bodyParagraphsHtml =
      docType === "advertencia"
        ? `
      <p class="paragraph">
        Prezado Sr(a).
        <strong><span>${docEmpName}</span></strong>,
      </p>

      <p class="paragraph">
        Informamos que, em decorrência de
        <strong><span>${docReasonFinalText}</span></strong>,
        está sendo aplicada a presente
        <strong>ADVERTÊNCIA DISCIPLINAR POR ESCRITO</strong>.
      </p>

      <p class="paragraph">
        Esclarecemos que a ausência injustificada ao serviço constitui descumprimento das obrigações contratuais de trabalho,
        prejudicando o andamento das atividades da obra, além de ensejar o desconto salarial correspondente, conforme previsto na Consolidação
        das Leis do Trabalho (CLT).
      </p>

      <p class="paragraph">
        Ressaltamos que esta medida tem caráter educativo e orientador para que tal conduta não volte a ocorrer.
        A reincidência em faltas como esta poderá acarretar medidas disciplinares mais severas, incluindo suspensão disciplinar
        e demissão por justa causa (Art. 482 da CLT), caso necessário.
      </p>
      `
        : `
      <p class="paragraph">
        Prezado Sr(a).
        <strong><span>${docEmpName}</span></strong>,
      </p>

      <p class="paragraph">
        Informamos que, em decorrência de
        <strong><span>${docReasonFinalText}</span></strong>,
        será aplicada uma suspensão disciplinar de
        <strong><span>${docDurationFinalText}</span></strong>.
      </p>

      <p class="paragraph">
        O afastamento ocorrerá 
        <span>${suspensionDatesHtml}</span>,
        e durante este período não haverá pagamento de salário referente à data mencionada, conforme previsto na Consolidação
        das Leis do Trabalho (CLT), Art. 482.
      </p>

      <p class="paragraph">
        Ressaltamos que essa penalidade ocorre após advertência anterior, a qual não foi suficiente para corrigir a conduta.
        A reincidência em faltas como esta poderá acarretar medidas disciplinares mais severas, incluindo demissão por justa causa, caso necessário.
      </p>
      `;

    const htmlContent = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${titleHeader} - ${docEmpName}</title>
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    :root {
      --pdf-black: #000000;
      --pdf-text: #111111;
      --pdf-secondary: #333333;
      --pdf-muted: #555555;
      --pdf-line: #8c8c8c;
      --pdf-alert: #e53935;
    }
    * {
      box-sizing: border-box;
      font-family: "Montserrat", sans-serif;
    }
    body {
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    .page {
      width: 210mm;
      min-height: 297mm;
      background: #ffffff;
      padding: 25mm 22mm;
      margin: 0 auto;
    }
    .logo-wrapper { text-align: center; margin-bottom: 18px; }
    .logo-wrapper img { max-width: 140px; height: auto; }
    .header-bar {
      background: #000000 !important;
      color: #ffffff !important;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 16px;
      margin-bottom: 22px;
    }
    .header-bar-title { font-size: 18px; font-weight: 600; letter-spacing: 0.5px; text-transform: uppercase; }
    .header-bar-number { font-size: 15px; font-weight: 500; }
    .meta-block { font-size: 13px; color: var(--pdf-secondary); line-height: 1.4; margin-bottom: 18px; }
    .meta-block b { font-weight: 600; }
    .paragraph { font-size: 13px; color: var(--pdf-text); line-height: 1.45; text-align: justify; margin-bottom: 10px; }
    .paragraph strong { font-weight: 600; }
    .paragraph-emphasis { font-size: 13px; font-weight: 600; margin-top: 16px; margin-bottom: 16px; }
    .signature-block { margin-top: 22px; font-size: 12px; color: var(--pdf-muted); }
    .signature-line { border-top: 1px solid var(--pdf-line); margin-top: 50px; margin-bottom: 4px; }
    .signature-label { margin-bottom: 12px; }
    .refused-box { display: flex; align-items: center; gap: 8px; margin-top: 16px; margin-bottom: 16px; }
    .refused-square {
      width: 12px;
      height: 12px;
      border: 2px solid var(--pdf-alert);
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .refused-text { font-size: 12px; color: var(--pdf-alert); font-weight: 600; }
    @page { size: A4; margin: 0; }
  </style>
</head>
<body>
  <div class="page">
    <div class="logo-wrapper">
      <img src="https://i.postimg.cc/vDR995Gc/LOGO-BUDDY-TO-WEB-DESIGN.jpg" alt="Logo Buddy & Genecy Construtora LTDA" />
    </div>
    <div class="header-bar">
      <div class="header-bar-title">${titleHeader}</div>
      <div class="header-bar-number">Nº: <span>${docNumber}</span></div>
    </div>
    <div class="meta-block">
      <div><b>Empresa:</b> Buddy & Genecy Construtora LTDA</div>
      <div><b>CNPJ:</b> 50.251.097/0001-83</div>
      <div><b>Funcionário:</b> <span>${docEmpName}</span></div>
      <div><b>Cargo:</b> <span>${docEmpRole}</span></div>
      <div><b>Data de emissão:</b> <span>${formatDateBr(docEmissionDate)}</span></div>
    </div>
    ${bodyParagraphsHtml}
    <p class="paragraph-emphasis">
      Solicitamos que assine abaixo, ciente do conteúdo desta notificação.
    </p>
    <div class="signature-block">
      <div class="signature-line"></div>
      <div class="signature-label">Assinatura do colaborador (<span>${docEmpName}</span>)</div>
      <div class="signature-line"></div>
      <div class="signature-label">Assinatura do tomador dos serviços (Buddy & Genecy Construtora LTDA)</div>
      <div class="refused-box">
        <div class="refused-square"></div>
        <div class="refused-text">O funcionário se recusou a assinar.</div>
      </div>
      <div class="signature-line"></div>
      <div class="signature-label">Testemunha 1</div>
      <div class="signature-line"></div>
      <div class="signature-label">Testemunhas 2</div>
    </div>
  </div>
  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 350);
    };
  </script>
</body>
</html>`;

    const printWin = window.open("", "_blank", "width=900,height=900");
    if (printWin) {
      printWin.document.open();
      printWin.document.write(htmlContent);
      printWin.document.close();
    } else {
      alert("Permita pop-ups no navegador para abrir a folha de impressão em PDF.");
    }
  };

  const handleStatusChange = (id: string, newStatus: Status) => {
    const prev = currentAttendance[id] || { status: null };
    const canKeepDsr = newStatus === "absence" || newStatus === "half_presence" || newStatus === "suspension";
    setDraftAttendance(date, {
      [id]: {
        ...prev,
        status: newStatus,
        discount_dsr: canKeepDsr ? prev.discount_dsr : false,
      },
    });
  };

  const handleToggleDsr = (id: string) => {
    const prev = currentAttendance[id] || { status: null };
    const nextDsr = !prev.discount_dsr;
    const validDsrStatus =
      prev.status === "absence" || prev.status === "half_presence" || prev.status === "suspension";
    setDraftAttendance(date, {
      [id]: {
        ...prev,
        status: nextDsr && !validDsrStatus ? "absence" : prev.status,
        discount_dsr: nextDsr,
      },
    });
  };

  const markAllAs = (status: Status) => {
    const newDrafts: Record<string, AttendanceRecord> = {};
    const canKeepDsr = status === "absence" || status === "half_presence" || status === "suspension";
    employees.filter(emp => {
      if (emp.status === "inativo") return false;
      if (emp.admission_date) {
        const adDateStr = emp.admission_date.slice(0, 10);
        if (adDateStr > date) return false;
      }
      return true;
    }).forEach(emp => {
      const prev = currentAttendance[emp.id] || { status: null };
      newDrafts[emp.id] = {
        ...prev,
        status,
        discount_dsr: canKeepDsr ? prev.discount_dsr : false,
      };
    });
    setDraftAttendance(date, newDrafts);
  };

  const openObsDialog = (empId: string) => {
    setActiveEmpId(empId);
    const rawObs = currentAttendance[empId]?.observation || "";
    const excused = isExcusedAbsenceObs(rawObs);
    setTempExcusedWarning(excused);
    setTempObs(rawObs);
    setObsDialogOpen(true);
  };

  const handleToggleTempExcused = () => {
    const nextExcused = !tempExcusedWarning;
    setTempExcusedWarning(nextExcused);
    if (nextExcused) {
      if (!isExcusedAbsenceObs(tempObs)) {
        setTempObs(tempObs.trim() ? `${FALTA_AVISADA_TAG} - ${tempObs.trim()}` : FALTA_AVISADA_TAG);
      }
    } else {
      const cleaned = tempObs
        .replace(/Falta avisada \(Sem advertência\)\s*[-|:]?\s*/gi, "")
        .replace(/Falta avisada\s*[-|:]?\s*/gi, "")
        .replace(/Sem advertência\s*[-|:]?\s*/gi, "")
        .trim();
      setTempObs(cleaned);
    }
  };

  const handleToggleQuickExcusedOnRow = async (empId: string, targetFaltaDate: string) => {
    const rec = getMergedRecord(empId, targetFaltaDate) || { status: "absence" as Status };
    const currentlyExcused = isExcusedAbsenceObs(rec.observation);
    let newObs = rec.observation || "";
    if (currentlyExcused) {
      newObs = newObs
        .replace(/Falta avisada \(Sem advertência\)\s*[-|:]?\s*/gi, "")
        .replace(/Falta avisada\s*[-|:]?\s*/gi, "")
        .replace(/Sem advertência\s*[-|:]?\s*/gi, "")
        .trim();
    } else {
      newObs = newObs.trim() ? `${FALTA_AVISADA_TAG} - ${newObs.trim()}` : FALTA_AVISADA_TAG;
    }
    const updatedRec: AttendanceRecord = {
      ...rec,
      status: rec.status || "absence",
      observation: newObs || undefined,
    };
    setDraftAttendance(targetFaltaDate, { [empId]: updatedRec });
    if (targetFaltaDate !== date) {
      await saveAttendance(targetFaltaDate, { [empId]: updatedRec });
    }
  };

  const saveObservation = () => {
    if (activeEmpId) {
      let finalObs = tempObs.trim();
      if (tempExcusedWarning && !isExcusedAbsenceObs(finalObs)) {
        finalObs = finalObs ? `${FALTA_AVISADA_TAG} - ${finalObs}` : FALTA_AVISADA_TAG;
      }
      setDraftAttendance(date, {
        [activeEmpId]: { ...(currentAttendance[activeEmpId] || { status: null }), observation: finalObs }
      });
    }
    setObsDialogOpen(false);
  };

  const handleSave = async () => {
    const activeEmployees = employees.filter(emp => {
      if (emp.status === "inativo") return false;
      if (emp.admission_date) {
        const adDateStr = emp.admission_date.slice(0, 10);
        if (adDateStr > date) return false;
      }
      return true;
    });
    const unrecorded = activeEmployees.filter(e => !currentAttendance[e.id] || currentAttendance[e.id].status === null);
    
    const dataToSave = { ...currentAttendance };
    unrecorded.forEach(emp => {
      delete dataToSave[emp.id];
    });

    if (unrecorded.length > 0) {
      const names = unrecorded.slice(0, 5).map(e => e.name).join(', ');
      const more = unrecorded.length > 5 ? ` e mais ${unrecorded.length - 5}` : '';
      const confirmSave = confirm(`Atenção: ${unrecorded.length} funcionário(s) ainda não tiveram o apontamento preenchido.\n\nFalta marcar: ${names}${more}.\n\nDeseja salvar o apontamento mesmo assim (apenas os já preenchidos)?`);
      if (!confirmSave) return;
    }

    if (Object.keys(dataToSave).length === 0) {
      alert("Nenhum apontamento preenchido para salvar.");
      return;
    }
    
    const success = await saveAttendance(date, dataToSave);
    if (success) {
      alert("Apontamento salvo com sucesso!");
    } else {
      alert("Erro ao salvar o apontamento. Verifique sua conexão e tente novamente.");
    }
  };

  const filteredEmployees = employees.filter(emp => {
    const isActive = emp.status !== "inativo";
    const matchesSearch = emp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      emp.team.toLowerCase().includes(searchTerm.toLowerCase());
    
    if (!isActive || !matchesSearch) return false;

    if (emp.admission_date) {
      const adDateStr = emp.admission_date.slice(0, 10);
      if (adDateStr > date) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6" onClick={() => setZoomedPhotoId(null)}>
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-primary">Apontamento Diário</h1>
          <p className="text-muted-foreground mt-2">Registre a frequência de forma rápida.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-4 sm:items-end w-full md:w-auto mt-4 md:mt-0">
          <div className="grid gap-1.5 w-full sm:w-auto">
            <Label htmlFor="date">Data do Apontamento</Label>
            <Input 
              id="date" 
              type="date" 
              value={date} 
              onChange={(e) => setDate(e.target.value)} 
              className="w-full sm:w-40"
            />
          </div>
          <Button onClick={handleSave} className="w-full sm:w-auto h-10 bg-primary text-primary-foreground hover:bg-primary/90">
            Salvar Apontamento
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col md:flex-row justify-between md:items-center gap-4">
            <CardTitle>Lista de Funcionários</CardTitle>
            <div className="flex flex-wrap gap-2 items-center">
              <span className="text-sm text-muted-foreground mr-2">Ações em lote:</span>
              <Button variant="outline" size="sm" onClick={() => markAllAs('presence')} className="text-emerald-600 border-emerald-200 hover:bg-emerald-50">
                <div className="w-2 h-2 rounded-full bg-emerald-500 mr-2" />
                Todos Presentes
              </Button>
              <Button variant="outline" size="sm" onClick={() => markAllAs('holiday')} className="text-sky-600 border-sky-200 hover:bg-sky-50">
                <div className="w-2 h-2 rounded-full bg-sky-500 mr-2" />
                Todos Feriado
              </Button>
            </div>
          </div>

          {/* Barra informativa visível com a Regra Disciplinar Padrão */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-amber-200/80 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/20 px-3 py-2 text-xs text-slate-700 dark:text-slate-300">
            <span className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              Escala Disciplinar Padrão (Faltas s/ Justificativa):
            </span>
            <span className="inline-flex items-center gap-1">
              <Badge variant="outline" className="bg-amber-100/80 text-amber-800 border-amber-300 text-[10px] py-0">1ª Falta</Badge>
              <span>➔ <strong>Advertência</strong></span>
            </span>
            <span className="text-slate-400">•</span>
            <span className="inline-flex items-center gap-1">
              <Badge variant="outline" className="bg-red-100/80 text-red-800 border-red-300 text-[10px] py-0">Adv. + 1 Falta</Badge>
              <span>➔ <strong>Suspensão 1 dia</strong></span>
            </span>
            <span className="text-slate-400">•</span>
            <span className="inline-flex items-center gap-1">
              <Badge variant="outline" className="bg-purple-100/80 text-purple-900 border-purple-300 text-[10px] py-0">Susp. 1d + 1 Falta</Badge>
              <span>➔ <strong>Suspensão 3 dias</strong></span>
            </span>
          </div>

          <CardDescription>
            <Input 
              placeholder="Buscar por nome ou equipe..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="max-w-sm mt-3"
            />
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {filteredEmployees.map((employee) => {
              const record = currentAttendance[employee.id] || { status: null };
              const hasObs = !!record.observation;
              const hasDsr = !!record.discount_dsr;
              const suggestion = getDisciplinarySuggestion(employee);
              const isAlertSuggestion =
                suggestion.level === "advertencia" ||
                suggestion.level === "suspensao_1d" ||
                suggestion.level === "suspensao_3d";
              
              return (
                <div 
                  key={employee.id} 
                  className={cn(
                    "flex flex-col p-3 rounded-lg border bg-card hover:bg-muted/50 transition-colors gap-3",
                    hasDsr ? "border-rose-300 bg-rose-50/30 dark:border-rose-900 dark:bg-rose-950/20" : "",
                    isAlertSuggestion && !hasDsr ? "border-amber-300/90 dark:border-amber-800/80" : ""
                  )}
                >
                  <div className="flex flex-col lg:flex-row lg:justify-between lg:items-start gap-2.5">
                    <div className="flex items-center gap-3">
                      <div 
                        onClick={(e) => {
                          e.stopPropagation();
                          setZoomedPhotoId(zoomedPhotoId === employee.id ? null : employee.id);
                        }}
                        className={cn(
                          "relative size-12 rounded-full border bg-muted flex items-center justify-center overflow-hidden shrink-0 transition-transform duration-200 origin-left cursor-pointer shadow-sm hover:scale-[2.5] hover:z-20",
                          zoomedPhotoId === employee.id ? "scale-[2.5] z-20" : ""
                        )}
                      >
                        {employee.photo_url ? (
                          <img src={employee.photo_url} alt={employee.name} className="size-full object-cover" />
                        ) : (
                          <User className="size-6 text-muted-foreground" />
                        )}
                      </div>
                      <div className="flex flex-col">
                        <span className="font-medium text-foreground leading-tight">{employee.name}</span>
                        <span className="text-xs text-muted-foreground mt-0.5">{employee.role} • {employee.team}</span>
                        {hasObs && (
                          <span className="text-xs text-blue-600 mt-1 flex items-center">
                            <MessageSquare className="w-3 h-3 mr-1 shrink-0" />
                            {record.observation}
                          </span>
                        )}
                        {hasDsr && (
                          <span className="text-xs text-rose-600 dark:text-rose-400 font-semibold mt-1 flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            Desconto DSR ativo (contará 1 falta no sábado desta semana)
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Informação Disciplinar Visível AO LADO de "Descontar DSR" + Botão do Gerador PDF */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-end lg:self-start">
                      {/* Card/Pill de Sugestão Automática e Gerador de Advertência / Suspensão */}
                      <div
                        className={cn(
                          "flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs transition-all",
                          suggestion.badgeClass
                        )}
                      >
                        <div className="flex flex-col leading-tight">
                          <span className="font-bold">{suggestion.badgeText}</span>
                          {suggestion.subText && (
                            <span className="text-[10px] opacity-85">{suggestion.subText}</span>
                          )}
                        </div>
                        {suggestion.level === "excused_absence" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleToggleQuickExcusedOnRow(employee.id, suggestion.faltaDate)}
                            className="h-6 px-2 text-[11px] font-semibold border-teal-400 text-teal-800 hover:bg-teal-100 dark:text-teal-200"
                            title="Voltar a cobrar Advertência/Suspensão nesta falta"
                          >
                            Remover Isenção
                          </Button>
                        ) : (
                          <div className="flex items-center gap-1">
                            {isAlertSuggestion && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handleToggleQuickExcusedOnRow(employee.id, suggestion.faltaDate)}
                                className="h-6 px-2 text-[10px] font-semibold bg-white/90 hover:bg-teal-50 text-teal-700 border-teal-300 shrink-0"
                                title="Funcionário avisou que iria faltar: manter Falta (vermelha), mas NÃO aplicar advertência/suspensão"
                              >
                                🤝 Avisou (Sem Adv.)
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant={isAlertSuggestion ? "default" : "outline"}
                              onClick={() => openDisciplinaryModal(employee, suggestion)}
                              className={cn(
                                "h-6 px-2 text-[11px] font-semibold gap-1 shrink-0",
                                suggestion.level === "advertencia"
                                  ? "bg-amber-600 hover:bg-amber-700 text-white border-amber-700"
                                  : suggestion.level === "suspensao_1d"
                                  ? "bg-red-600 hover:bg-red-700 text-white border-red-700"
                                  : suggestion.level === "suspensao_3d"
                                  ? "bg-purple-700 hover:bg-purple-800 text-white border-purple-800"
                                  : "h-6 px-2 text-[11px]"
                              )}
                              title="Abrir Gerador de Advertência / Suspensão em PDF com folha de assinatura"
                            >
                              <FileText className="w-3 h-3" />
                              {suggestion.actionLabel}
                            </Button>
                          </div>
                        )}
                      </div>

                      {/* Botão Descontar DSR */}
                      <Button
                        type="button"
                        variant={hasDsr ? "default" : "outline"}
                        size="sm"
                        onClick={() => handleToggleDsr(employee.id)}
                        className={cn(
                          "h-8 px-2.5 text-xs font-semibold gap-1.5 transition-all",
                          hasDsr
                            ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-700 shadow-xs"
                            : "text-slate-600 dark:text-slate-400 border-slate-200 hover:border-rose-300 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        )}
                        title="Marcar para descontar o DSR (Descanso Semanal Remunerado) no sábado desta semana"
                      >
                        <div
                          className={cn(
                            "w-3.5 h-3.5 rounded-xs border flex items-center justify-center",
                            hasDsr ? "bg-white text-rose-600 border-white" : "border-slate-400"
                          )}
                        >
                          {hasDsr && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </div>
                        <span>Descontar DSR</span>
                      </Button>

                      {/* Botão de Observação */}
                      <Button 
                        variant="outline" 
                        size="icon" 
                        onClick={() => openObsDialog(employee.id)}
                        className={`shrink-0 h-8 w-8 ${hasObs ? 'bg-blue-50 border-blue-200 text-blue-600' : 'text-slate-400'}`}
                        title="Adicionar Observação"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                  
                  {/* Grid de botões mobile-first */}
                  <div className="grid grid-cols-6 gap-1 md:gap-2 w-full">
                    {(Object.keys(statusConfig) as Status[]).map((status) => {
                      if (!status) return null;
                      const config = statusConfig[status];
                      const isSelected = record.status === status;
                      
                      return (
                        <Button
                          key={status}
                          variant={isSelected ? "default" : "outline"}
                          size="sm"
                          onClick={() => handleStatusChange(employee.id, status)}
                          className={`transition-all h-10 md:h-9 px-0 flex items-center justify-center border font-bold text-sm md:font-medium ${
                            isSelected 
                              ? config.color 
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200'
                          }`}
                        >
                          {/* Exibe a sigla em telas pequenas, e texto completo em telas médias+ */}
                          <span className="md:hidden">{config.short}</span>
                          <span className="hidden md:inline-flex items-center">
                            {!isSelected && <div className={`w-2 h-2 rounded-full mr-1.5 ${config.dot}`} />}
                            {config.label}
                          </span>
                        </Button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Dialog de Observação Simples */}
      <Dialog open={obsDialogOpen} onOpenChange={setObsDialogOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Adicionar Observação</DialogTitle>
            <CardDescription>
              Insira uma nota rápida sobre a ocorrência deste funcionário hoje.
            </CardDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            {/* Opção de Falta Avisada (Isenta de Advertência/Suspensão, mantendo Falta vermelha) */}
            <div
              onClick={handleToggleTempExcused}
              className={cn(
                "flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-all select-none",
                tempExcusedWarning
                  ? "bg-teal-50 border-teal-400 text-teal-900 dark:bg-teal-950/40 dark:border-teal-700 dark:text-teal-200"
                  : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300"
              )}
            >
              <input
                type="checkbox"
                checked={tempExcusedWarning}
                onChange={() => {}}
                className="mt-0.5 h-4 w-4 rounded border-teal-500 text-teal-600 pointer-events-none"
              />
              <div className="flex-1 text-xs leading-snug">
                <div className="font-bold flex items-center gap-1.5">
                  🤝 Falta avisada (Não aplicar Advertência / Suspensão)
                </div>
                <p className="text-[11px] opacity-80 mt-0.5">
                  Continua como <strong>Falta (vermelha)</strong> para desconto da diária, mas informa ao sistema que o colaborador avisou previamente e <strong>não deve receber advertência</strong>.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 mb-2">
              <Badge
                variant="outline"
                className="cursor-pointer bg-teal-50 hover:bg-teal-100 border-teal-300 text-teal-800"
                onClick={() => {
                  setTempExcusedWarning(true);
                  setTempObs(FALTA_AVISADA_TAG);
                }}
              >
                🤝 Faltou mas avisou (Sem advertência)
              </Badge>
              <Badge variant="outline" className="cursor-pointer hover:bg-slate-100" onClick={() => setTempObs("Saiu no almoço e voltou")}>Saiu no almoço e voltou</Badge>
              <Badge variant="outline" className="cursor-pointer hover:bg-slate-100" onClick={() => setTempObs("Saiu no almoço (não voltou)")}>Saiu no almoço (não voltou)</Badge>
              <Badge variant="outline" className="cursor-pointer hover:bg-slate-100" onClick={() => setTempObs("Chegou atrasado")}>Chegou atrasado</Badge>
              <Badge variant="outline" className="cursor-pointer hover:bg-slate-100" onClick={() => setTempObs("Saiu mais cedo")}>Saiu mais cedo</Badge>
              <Badge variant="outline" className="cursor-pointer hover:bg-amber-50 border-amber-300 text-amber-800" onClick={() => setTempObs("Advertência Disciplinar aplicada")}>Advertência aplicada</Badge>
              <Badge variant="outline" className="cursor-pointer hover:bg-red-50 border-red-300 text-red-800" onClick={() => setTempObs("Suspensão Disciplinar de 1 dia")}>Suspensão 1 dia</Badge>
              <Badge variant="outline" className="cursor-pointer hover:bg-purple-50 border-purple-300 text-purple-800" onClick={() => setTempObs("Suspensão Disciplinar de 3 dias")}>Suspensão 3 dias</Badge>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="obs">Observação (Livre)</Label>
              <Input
                id="obs"
                value={tempObs}
                onChange={(e) => setTempObs(e.target.value)}
                placeholder="Ex: Foi ao médico às 10h"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setObsDialogOpen(false)}>Cancelar</Button>
            <Button onClick={saveObservation}>Salvar Nota</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ============================================================================
          MODAL GERADOR DE ADVERTÊNCIA & SUSPENSÃO (MODELO BUDDY & GENECY A4)
         ============================================================================ */}
      {docModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 md:p-6 overflow-y-auto"
          onClick={() => setDocModalOpen(false)}
        >
          <div
            className="bg-[#eef2f6] dark:bg-slate-900 w-full max-w-6xl h-[92vh] rounded-2xl shadow-2xl border overflow-hidden flex flex-col md:flex-row"
            onClick={(e) => e.stopPropagation()}
          >
            {/* LADO ESQUERDO: SIDEBAR DE EDIÇÃO (Design idêntico ao HTML modelo) */}
            <div className="w-full md:w-[390px] bg-slate-50 dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 flex flex-col h-full overflow-y-auto shrink-0">
              <div className="p-5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10 flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">
                    {docType === "advertencia" ? "Gerador de Advertência" : "Gerador de Suspensão"}
                  </h2>
                  <p className="text-xs text-slate-500">Buddy & Genecy Construtora LTDA</p>
                </div>
                <Button variant="ghost" size="icon" onClick={() => setDocModalOpen(false)} className="h-8 w-8">
                  <X className="w-4 h-4" />
                </Button>
              </div>

              <div className="p-5 space-y-4 flex-1 text-sm">
                {/* Seletor: Advertência vs Suspensão */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                    Tipo de Medida Disciplinar
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDocType("advertencia")}
                      className={cn(
                        "py-2 px-3 rounded-lg text-xs font-bold border transition-all cursor-pointer",
                        docType === "advertencia"
                          ? "bg-amber-600 text-white border-amber-700 shadow-xs"
                          : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:bg-amber-50"
                      )}
                    >
                      ⚠️ Advertência
                    </button>
                    <button
                      type="button"
                      onClick={() => setDocType("suspensao")}
                      className={cn(
                        "py-2 px-3 rounded-lg text-xs font-bold border transition-all cursor-pointer",
                        docType === "suspensao"
                          ? "bg-[#0f766e] text-white border-[#115e59] shadow-xs"
                          : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:bg-teal-50"
                      )}
                    >
                      🚨 Suspensão
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Nº da {docType === "advertencia" ? "Advertência" : "Suspensão"}
                    </label>
                    <Input
                      value={docNumber}
                      onChange={(e) => setDocNumber(e.target.value)}
                      className="bg-white dark:bg-slate-900 h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Data de Emissão
                    </label>
                    <Input
                      type="date"
                      value={docEmissionDate}
                      onChange={(e) => setDocEmissionDate(e.target.value)}
                      className="bg-white dark:bg-slate-900 h-9 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Nome do Funcionário
                  </label>
                  <Input
                    value={docEmpName}
                    onChange={(e) => setDocEmpName(e.target.value)}
                    className="bg-white dark:bg-slate-900 h-9 text-xs"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Cargo
                  </label>
                  <Input
                    value={docEmpRole}
                    onChange={(e) => setDocEmpRole(e.target.value)}
                    className="bg-white dark:bg-slate-900 h-9 text-xs"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Motivo da {docType === "advertencia" ? "Advertência" : "Suspensão"}
                  </label>
                  <select
                    value={docReasonType}
                    onChange={(e) => setDocReasonType(e.target.value as ReasonType)}
                    className="w-full h-9 px-3 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium"
                  >
                    <option value="falta">1. Falta sem justificativa</option>
                    <option value="celular">2. Uso de celular indevido</option>
                    <option value="atraso">3. Atrasos frequentes</option>
                    <option value="insubordinacao">4. Insubordinação / Indisciplina</option>
                    <option value="outro">5. Outro motivo (Manual)</option>
                  </select>

                  {docReasonType === "falta" && (
                    <div className="mt-2.5 p-3 rounded-lg bg-[#f0fdfa] dark:bg-teal-950/30 border border-dashed border-[#0f766e]">
                      <label className="text-xs font-semibold text-[#0f766e] dark:text-teal-300 block mb-1">
                        Data da Falta:
                      </label>
                      <Input
                        type="date"
                        value={docFaltaDate}
                        onChange={(e) => setDocFaltaDate(e.target.value)}
                        className="bg-white dark:bg-slate-900 h-8 text-xs"
                      />
                    </div>
                  )}

                  {docReasonType === "outro" && (
                    <div className="mt-2.5 p-3 rounded-lg bg-[#f0fdfa] dark:bg-teal-950/30 border border-dashed border-[#0f766e]">
                      <label className="text-xs font-semibold text-[#0f766e] dark:text-teal-300 block mb-1">
                        Descreva o motivo:
                      </label>
                      <textarea
                        value={docCustomReason}
                        onChange={(e) => setDocCustomReason(e.target.value)}
                        placeholder="Digite aqui o motivo detalhado..."
                        className="w-full min-h-[70px] p-2 rounded border bg-white dark:bg-slate-900 text-xs"
                      />
                    </div>
                  )}
                </div>

                {/* Campos exclusivos de Suspensão */}
                {docType === "suspensao" && (
                  <>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Duração (Dias)
                        </label>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => handleDurationChange(1)}
                            className={cn(
                              "px-2 py-0.5 rounded text-[11px] font-bold border cursor-pointer",
                              docDurationNum === 1
                                ? "bg-[#0f766e] text-white border-[#0f766e]"
                                : "bg-white text-slate-600 border-slate-200"
                            )}
                          >
                            1 Dia
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDurationChange(3)}
                            className={cn(
                              "px-2 py-0.5 rounded text-[11px] font-bold border cursor-pointer",
                              docDurationNum === 3
                                ? "bg-[#0f766e] text-white border-[#0f766e]"
                                : "bg-white text-slate-600 border-slate-200"
                            )}
                          >
                            3 Dias
                          </button>
                        </div>
                      </div>
                      <Input
                        type="number"
                        min={1}
                        max={30}
                        value={docDurationNum}
                        onChange={(e) => handleDurationChange(parseInt(e.target.value, 10) || 1)}
                        className="bg-white dark:bg-slate-900 h-9 text-xs"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                        Início do Afastamento
                      </label>
                      <Input
                        type="date"
                        value={docSuspensionStart}
                        onChange={(e) => handleStartDateChange(e.target.value)}
                        className="bg-white dark:bg-slate-900 h-9 text-xs"
                      />

                      {docDurationNum > 1 && (
                        <div className="mt-2.5 p-3 rounded-lg bg-[#f0fdfa] dark:bg-teal-950/30 border border-dashed border-[#0f766e]">
                          <label className="text-xs font-semibold text-[#0f766e] dark:text-teal-300 block mb-1">
                            Data Final do Afastamento:
                          </label>
                          <Input
                            type="date"
                            value={docSuspensionEnd}
                            onChange={(e) => setDocSuspensionEnd(e.target.value)}
                            className="bg-white dark:bg-slate-900 h-8 text-xs"
                          />
                        </div>
                      )}
                    </div>
                  </>
                )}

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Texto de Recusa (Fixo)
                  </label>
                  <Input
                    value="O funcionário se recusou a assinar."
                    readOnly
                    className="bg-slate-100 text-slate-500 h-9 text-xs cursor-not-allowed"
                  />
                </div>

                {/* Opção de registrar automaticamente no ponto */}
                <div className="p-3 rounded-lg border bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    id="autoRecordCheck"
                    checked={autoRecordInAttendance}
                    onChange={(e) => setAutoRecordInAttendance(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-emerald-400 text-emerald-600 cursor-pointer"
                  />
                  <label htmlFor="autoRecordCheck" className="text-xs text-slate-700 dark:text-slate-300 cursor-pointer leading-snug">
                    {docType === "advertencia" ? (
                      <>
                        <strong>Registrar Advertência no ponto</strong> (atualiza o histórico do funcionário para que a próxima falta sugira <em>Suspensão de 1 dia</em>).
                      </>
                    ) : (
                      <>
                        <strong>Lançar Suspensão no ponto</strong> (marca automaticamente o(s) dia(s) de afastamento como <em>Suspensão</em> no controle de diárias).
                      </>
                    )}
                  </label>
                </div>

                <div className="pt-2 space-y-2">
                  <button
                    type="button"
                    onClick={handlePrintDisciplinaryPdf}
                    className="w-full py-3.5 px-4 rounded-lg bg-[#0f766e] hover:bg-[#115e59] text-white font-bold text-sm uppercase tracking-wide shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    Gerar PDF / Imprimir
                  </button>

                  <Button
                    type="button"
                    variant="outline"
                    className="w-full text-xs h-9"
                    onClick={async () => {
                      await recordDisciplinaryInAttendance();
                      setDocModalOpen(false);
                    }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />
                    Apenas Registrar no Ponto e Fechar
                  </Button>
                </div>
              </div>
            </div>

            {/* LADO DIREITO: PREVIEW DA FOLHA A4 EM TEMPO REAL (Idêntico ao modelo HTML) */}
            <div className="flex-1 h-full overflow-y-auto p-4 md:p-8 flex justify-center items-start bg-[#eef2f6] dark:bg-slate-900">
              <div
                className="bg-white text-[#111111] shadow-2xl w-full max-w-[210mm] min-h-[297mm] p-8 md:p-[25mm_22mm]"
                style={{ fontFamily: "'Montserrat', sans-serif" }}
              >
                {/* Logo */}
                <div className="text-center mb-[18px]">
                  <img
                    src="https://i.postimg.cc/vDR995Gc/LOGO-BUDDY-TO-WEB-DESIGN.jpg"
                    alt="Logo Buddy & Genecy Construtora LTDA"
                    className="max-w-[140px] h-auto mx-auto"
                  />
                </div>

                {/* Tarja Preta do Cabeçalho */}
                <div className="bg-black text-white flex justify-between items-center px-4 py-2.5 mb-[22px]">
                  <div className="text-[18px] font-semibold tracking-wide uppercase">
                    {docType === "advertencia" ? "ADVERTÊNCIA DISCIPLINAR" : "SUSPENSÃO DISCIPLINAR"}
                  </div>
                  <div className="text-[15px] font-medium">
                    Nº: <span>{docNumber}</span>
                  </div>
                </div>

                {/* Bloco de Metadados */}
                <div className="text-[13px] text-[#333333] leading-[1.4] mb-[18px] space-y-0.5">
                  <div><b className="font-semibold">Empresa:</b> Buddy & Genecy Construtora LTDA</div>
                  <div><b className="font-semibold">CNPJ:</b> 50.251.097/0001-83</div>
                  <div>
                    <b className="font-semibold">Funcionário:</b>{" "}
                    <span className="bg-teal-700/10 px-1 rounded">{docEmpName}</span>
                  </div>
                  <div>
                    <b className="font-semibold">Cargo:</b>{" "}
                    <span className="bg-teal-700/10 px-1 rounded">{docEmpRole}</span>
                  </div>
                  <div>
                    <b className="font-semibold">Data de emissão:</b>{" "}
                    <span className="bg-teal-700/10 px-1 rounded">{formatDateBr(docEmissionDate)}</span>
                  </div>
                </div>

                {/* Corpo do Texto: Advertência vs Suspensão */}
                <p className="text-[13px] text-[#111111] leading-[1.45] text-justify mb-2.5">
                  Prezado Sr(a).{" "}
                  <strong className="font-semibold bg-teal-700/10 px-1 rounded">{docEmpName}</strong>,
                </p>

                {docType === "advertencia" ? (
                  <>
                    <p className="text-[13px] text-[#111111] leading-[1.45] text-justify mb-2.5">
                      Informamos que, em decorrência de{" "}
                      <strong className="font-semibold bg-teal-700/10 px-1 rounded">{docReasonFinalText}</strong>,
                      está sendo aplicada a presente{" "}
                      <strong className="font-semibold">ADVERTÊNCIA DISCIPLINAR POR ESCRITO</strong>.
                    </p>

                    <p className="text-[13px] text-[#111111] leading-[1.45] text-justify mb-2.5">
                      Esclarecemos que a ausência injustificada ao serviço constitui descumprimento das obrigações contratuais de trabalho,
                      prejudicando o andamento das atividades da obra, além de ensejar o desconto salarial correspondente, conforme previsto na Consolidação
                      das Leis do Trabalho (CLT).
                    </p>

                    <p className="text-[13px] text-[#111111] leading-[1.45] text-justify mb-2.5">
                      Ressaltamos que esta medida tem caráter educativo e orientador para que tal conduta não volte a ocorrer.
                      A reincidência em faltas como esta poderá acarretar medidas disciplinares mais severas, incluindo suspensão disciplinar
                      e demissão por justa causa (Art. 482 da CLT), caso necessário.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-[13px] text-[#111111] leading-[1.45] text-justify mb-2.5">
                      Informamos que, em decorrência de{" "}
                      <strong className="font-semibold bg-teal-700/10 px-1 rounded">{docReasonFinalText}</strong>,
                      será aplicada uma suspensão disciplinar de{" "}
                      <strong className="font-semibold bg-teal-700/10 px-1 rounded">{docDurationFinalText}</strong>.
                    </p>

                    <p className="text-[13px] text-[#111111] leading-[1.45] text-justify mb-2.5">
                      O afastamento ocorrerá{" "}
                      <span className="bg-teal-700/10 px-1 rounded">
                        {docDurationNum > 1 ? (
                          <>
                            a partir do dia <strong className="font-semibold">{formatDateBr(docSuspensionStart)}</strong> até{" "}
                            <strong className="font-semibold">{formatDateBr(docSuspensionEnd)}</strong>
                          </>
                        ) : (
                          <>
                            no dia <strong className="font-semibold">{formatDateBr(docSuspensionStart)}</strong>
                          </>
                        )}
                      </span>
                      , e durante este período não haverá pagamento de salário referente à data mencionada, conforme previsto na Consolidação
                      das Leis do Trabalho (CLT), Art. 482.
                    </p>

                    <p className="text-[13px] text-[#111111] leading-[1.45] text-justify mb-2.5">
                      Ressaltamos que essa penalidade ocorre após advertência anterior, a qual não foi suficiente para corrigir a conduta.
                      A reincidência em faltas como esta poderá acarretar medidas disciplinares mais severas, incluindo demissão por justa causa, caso necessário.
                    </p>
                  </>
                )}

                <p className="text-[13px] font-semibold my-4">
                  Solicitamos que assine abaixo, ciente do conteúdo desta notificação.
                </p>

                {/* Bloco de Assinaturas (Idêntico ao modelo HTML) */}
                <div className="mt-[22px] text-[12px] text-[#555555]">
                  <div className="border-t border-[#8c8c8c] mt-[50px] mb-1"></div>
                  <div className="mb-3">
                    Assinatura do colaborador (<span>{docEmpName}</span>)
                  </div>

                  <div className="border-t border-[#8c8c8c] mt-[50px] mb-1"></div>
                  <div className="mb-3">
                    Assinatura do tomador dos serviços (Buddy & Genecy Construtora LTDA)
                  </div>

                  <div className="flex items-center gap-2 my-4">
                    <div className="w-3 h-3 border-2 border-[#e53935] box-border"></div>
                    <div className="text-[12px] text-[#e53935] font-semibold">
                      O funcionário se recusou a assinar.
                    </div>
                  </div>

                  <div className="border-t border-[#8c8c8c] mt-[50px] mb-1"></div>
                  <div className="mb-3">Testemunha 1</div>

                  <div className="border-t border-[#8c8c8c] mt-[50px] mb-1"></div>
                  <div className="mb-3">Testemunhas 2</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
