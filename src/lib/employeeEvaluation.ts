import { AttendanceRecord, Employee, Status, calculateMonthDsr } from "@/store/useStore";

export type ReportPeriodType = "month" | "last_3m" | "last_6m" | "all";

export interface FieldEvaluation {
  enabled: boolean;
  productivity: number; // 0..10
  quality: number;      // 0..10
  safety: number;       // 0..10
  teamwork: number;     // 0..10
  managerNotes: string;
}

export const DEFAULT_FIELD_EVALUATION: FieldEvaluation = {
  enabled: false,
  productivity: 8,
  quality: 8,
  safety: 8,
  teamwork: 8,
  managerNotes: "",
};

export interface OccurrenceItem {
  date: string;
  dayOfWeek: string;
  status: Status;
  statusLabel: string;
  statusShort: string;
  observation: string;
  isDsrTrigger: boolean;
  isExcusedAbsence: boolean;
  isWarning: boolean;
  isSuspension: boolean;
  isLateOrEarly: boolean;
}

export interface MonthlyBreakdown {
  monthKey: string; // YYYY-MM
  label: string;    // e.g. Set/26
  presences: number;
  halfPresences: number;
  absences: number;
  justified: number;
  suspensions: number;
  dsrCount: number;
  attendanceRate: number;
}

export interface ScorePillar {
  key: string;
  label: string;
  weight: number;
  score: number; // 0..10
  detail: string;
}

export interface EmployeeEvaluationResult {
  startDate: string;
  endDate: string;
  periodLabel: string;
  totalRecordedDays: number;
  presences: number;
  halfPresences: number;
  totalPresencesWeighted: number;
  absencesTotal: number;          // absence + 0.5 * half_presence
  absencesFull: number;           // status === 'absence'
  absencesUnexcused: number;      // absence sem aviso
  absencesExcused: number;        // falta avisada
  justifiedAbsences: number;      // atestado / FJ
  suspensions: number;
  dsrCount: number;
  warningsCount: number;
  lateOrEarlyCount: number;
  daysWorked: number;             // presences + 0.5*half + justified
  attendanceRate: number;         // 0..100 (Presença efetiva em obra)
  longestPresenceStreak: number;
  weekdayAbsences: Record<string, number>;  // faltas seg..sex
  weekdayJustified: Record<string, number>; // atestados (FJ) seg..sex
  monFriAbsenceRatio: number;     // % of absences on Monday or Friday
  monFriJustifiedRatio: number;   // % of atestados (FJ) on Monday or Friday
  avgJustifiedPerMonth: number;   // média mensal de atestados
  justifiedAlertLevel: "none" | "atencao" | "alto";
  justifiedAlertText: string | null;
  justifiedOccurrences: OccurrenceItem[];
  occurrences: OccurrenceItem[];
  monthlyBreakdown: MonthlyBreakdown[];
  pillars: ScorePillar[];
  autoScore: number;              // 0..10 (Ponto & Disciplina)
  fieldScore: number | null;      // 0..10 (if enabled)
  finalScore: number;             // 0..10
  grade: "A" | "B" | "C" | "D";
  classificationLabel: string;
  classificationSummary: string;
  recommendation: string;
  insights: string[];
}

const WEEKDAY_NAMES = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MONTH_SHORT = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const MONTH_FULL = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];

export function isExcusedAbsenceText(obs?: string): boolean {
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

export function isLateOrEarlyText(obs?: string): boolean {
  if (!obs) return false;
  const lower = obs.toLowerCase();
  return (
    lower.includes("atras") ||
    lower.includes("mais cedo") ||
    lower.includes("não voltou") ||
    lower.includes("nao voltou")
  );
}

export function isWarningText(obs?: string): boolean {
  if (!obs) return false;
  const lower = obs.toLowerCase();
  return (
    (lower.includes("advertência") || lower.includes("advertencia")) &&
    !isExcusedAbsenceText(obs)
  );
}

export function formatTenure(admissionDate?: string): string {
  if (!admissionDate) return "Não informada";
  const clean = admissionDate.slice(0, 10);
  const parts = clean.split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return "Não informada";

  const start = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  if (start > now) return "Recém-admitido";

  let years = now.getFullYear() - start.getFullYear();
  let months = now.getMonth() - start.getMonth();
  let days = now.getDate() - start.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonthLastDay = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    days += prevMonthLastDay;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const segments: string[] = [];
  if (years > 0) segments.push(`${years} ${years === 1 ? "ano" : "anos"}`);
  if (months > 0) segments.push(`${months} ${months === 1 ? "mês" : "meses"}`);
  if (years === 0 && days > 0) segments.push(`${days} ${days === 1 ? "dia" : "dias"}`);

  return segments.length > 0 ? segments.join(" e ") : "Menos de 1 dia";
}

function getStatusInfo(status: Status): { label: string; short: string } {
  switch (status) {
    case "presence":
      return { label: "Presença", short: "P" };
    case "absence":
      return { label: "Falta", short: "F" };
    case "justified_absence":
      return { label: "Falta Justificada", short: "FJ" };
    case "half_presence":
      return { label: "Meia Presença", short: "M" };
    case "suspension":
      return { label: "Suspensão", short: "S" };
    case "holiday":
      return { label: "Feriado", short: "FE" };
    default:
      return { label: "Sem registro", short: "-" };
  }
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function evaluateEmployee(
  emp: Employee,
  attendance: Record<string, Record<string, AttendanceRecord | Status>>,
  periodType: ReportPeriodType,
  referenceMonthStr: string, // YYYY-MM
  fieldEval?: FieldEvaluation
): EmployeeEvaluationResult {
  const [refYear, refMonth] = referenceMonthStr.split("-").map(Number);

  // Determine startDate and endDate for the chosen period
  let startDate = "";
  let endDate = "";
  let periodLabel = "";

  const lastDayOfRefMonth = new Date(refYear, refMonth, 0).getDate();
  const refEnd = `${refYear}-${String(refMonth).padStart(2, "0")}-${String(lastDayOfRefMonth).padStart(2, "0")}`;

  if (periodType === "month") {
    startDate = `${refYear}-${String(refMonth).padStart(2, "0")}-01`;
    endDate = refEnd;
    periodLabel = `${MONTH_FULL[refMonth - 1]} de ${refYear}`;
  } else if (periodType === "last_3m") {
    const startObj = new Date(refYear, refMonth - 3, 1);
    startDate = `${startObj.getFullYear()}-${String(startObj.getMonth() + 1).padStart(2, "0")}-01`;
    endDate = refEnd;
    periodLabel = `Últimos 3 Meses (${MONTH_SHORT[startObj.getMonth()]}/${String(startObj.getFullYear()).slice(2)} a ${MONTH_SHORT[refMonth - 1]}/${String(refYear).slice(2)})`;
  } else if (periodType === "last_6m") {
    const startObj = new Date(refYear, refMonth - 6, 1);
    startDate = `${startObj.getFullYear()}-${String(startObj.getMonth() + 1).padStart(2, "0")}-01`;
    endDate = refEnd;
    periodLabel = `Últimos 6 Meses (${MONTH_SHORT[startObj.getMonth()]}/${String(startObj.getFullYear()).slice(2)} a ${MONTH_SHORT[refMonth - 1]}/${String(refYear).slice(2)})`;
  } else {
    // all history: incluir 100% dos registros de ponto do funcionário (independente do mês selecionado no filtro)
    const allEmpDates = Object.keys(attendance)
      .filter(d => attendance[d]?.[emp.id] != null)
      .sort();
    const adDate = emp.admission_date ? emp.admission_date.slice(0, 10) : "";
    if (allEmpDates.length > 0) {
      startDate = adDate && adDate < allEmpDates[0] ? adDate : allEmpDates[0];
      endDate = allEmpDates[allEmpDates.length - 1];
    } else {
      startDate = adDate || `${refYear}-01-01`;
      endDate = refEnd;
    }
    periodLabel = `Histórico Completo (${startDate.split("-").reverse().join("/")} a ${endDate.split("-").reverse().join("/")})`;
  }

  // Collect all recorded dates for this employee inside [startDate, endDate]
  const matchingDates = Object.keys(attendance)
    .filter(d => d >= startDate && d <= endDate && attendance[d]?.[emp.id] != null)
    .sort();

  let presences = 0;
  let halfPresences = 0;
  let absencesFull = 0;
  let absencesUnexcused = 0;
  let absencesExcused = 0;
  let justifiedAbsences = 0;
  let suspensions = 0;
  let warningsCount = 0;
  let lateOrEarlyCount = 0;

  let currentStreak = 0;
  let longestPresenceStreak = 0;

  const weekdayAbsences: Record<string, number> = {
    Seg: 0,
    Ter: 0,
    Qua: 0,
    Qui: 0,
    Sex: 0,
  };

  const weekdayJustified: Record<string, number> = {
    Seg: 0,
    Ter: 0,
    Qua: 0,
    Qui: 0,
    Sex: 0,
  };

  const occurrences: OccurrenceItem[] = [];
  const monthMap: Record<string, {
    presences: number;
    halfPresences: number;
    absences: number;
    justified: number;
    suspensions: number;
    totalDays: number;
  }> = {};

  const monthsSeen = new Set<string>();

  matchingDates.forEach(dateStr => {
    const raw = attendance[dateStr]?.[emp.id];
    if (!raw) return;
    const status: Status = typeof raw === "string" ? (raw as Status) : raw.status;
    if (!status || status === "holiday") return;

    const obs = typeof raw === "object" && raw.observation ? raw.observation.trim() : "";
    const isDsrTrigger = typeof raw === "object" ? Boolean(raw.discount_dsr) : false;

    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    const dowIdx = dt.getDay();
    const dowName = WEEKDAY_NAMES[dowIdx];
    const mKey = `${y}-${String(m).padStart(2, "0")}`;
    monthsSeen.add(mKey);

    if (!monthMap[mKey]) {
      monthMap[mKey] = { presences: 0, halfPresences: 0, absences: 0, justified: 0, suspensions: 0, totalDays: 0 };
    }
    monthMap[mKey].totalDays += 1;

    const excused = isExcusedAbsenceText(obs);
    const warning = isWarningText(obs);
    const lateOrEarly = isLateOrEarlyText(obs);

    if (warning) warningsCount += 1;
    if (lateOrEarly) lateOrEarlyCount += 1;

    if (status === "presence") {
      presences += 1;
      monthMap[mKey].presences += 1;
      currentStreak += 1;
      if (currentStreak > longestPresenceStreak) longestPresenceStreak = currentStreak;
    } else if (status === "half_presence") {
      halfPresences += 1;
      monthMap[mKey].halfPresences += 1;
      currentStreak = 0;
      if (dowName in weekdayAbsences) weekdayAbsences[dowName] += 0.5;
    } else if (status === "absence") {
      absencesFull += 1;
      monthMap[mKey].absences += 1;
      if (excused) {
        absencesExcused += 1;
      } else {
        absencesUnexcused += 1;
      }
      currentStreak = 0;
      if (dowName in weekdayAbsences) weekdayAbsences[dowName] += 1;
    } else if (status === "justified_absence") {
      justifiedAbsences += 1;
      monthMap[mKey].justified += 1;
      currentStreak = 0;
      if (dowName in weekdayJustified) weekdayJustified[dowName] += 1;
    } else if (status === "suspension") {
      suspensions += 1;
      monthMap[mKey].suspensions += 1;
      currentStreak = 0;
    }

    // Add to occurrence timeline if it's not a plain uneventful presence
    if (status !== "presence" || Boolean(obs) || isDsrTrigger) {
      const meta = getStatusInfo(status);
      occurrences.push({
        date: dateStr,
        dayOfWeek: dowName,
        status,
        statusLabel: meta.label,
        statusShort: meta.short,
        observation: obs,
        isDsrTrigger,
        isExcusedAbsence: excused,
        isWarning: warning,
        isSuspension: status === "suspension",
        isLateOrEarly: lateOrEarly,
      });
    }
  });

  // Calculate DSR per month across all months in period
  let dsrCount = 0;
  const monthlyDsr: Record<string, number> = {};
  Array.from(monthsSeen).forEach(mKey => {
    const [yy, mm] = mKey.split("-").map(Number);
    const dsr = calculateMonthDsr(attendance, emp.id, yy, mm).totalDsr;
    monthlyDsr[mKey] = dsr;
    dsrCount += dsr;
  });

  // Monthly breakdown sorted chronologically
  const monthlyBreakdown: MonthlyBreakdown[] = Object.keys(monthMap)
    .sort()
    .map(mKey => {
      const [yy, mm] = mKey.split("-").map(Number);
      const st = monthMap[mKey];
      const weightedPres = st.presences + st.halfPresences * 0.5;
      const rate = st.totalDays > 0 ? Math.round((weightedPres / st.totalDays) * 1000) / 10 : 100;
      return {
        monthKey: mKey,
        label: `${MONTH_SHORT[mm - 1]}/${String(yy).slice(2)}`,
        presences: st.presences + st.halfPresences * 0.5,
        halfPresences: st.halfPresences,
        absences: st.absences + st.halfPresences * 0.5,
        justified: st.justified,
        suspensions: st.suspensions,
        dsrCount: monthlyDsr[mKey] || 0,
        attendanceRate: rate,
      };
    });

  const totalRecordedDays = matchingDates.length;
  const totalPresencesWeighted = presences + halfPresences * 0.5;
  const absencesTotal = absencesFull + halfPresences * 0.5;
  const daysWorked = totalPresencesWeighted + justifiedAbsences;

  // Taxa de Presença Efetiva em Obra (atestados reduzem a presença real na obra para rastreamento)
  const attendanceRate =
    totalRecordedDays > 0
      ? Math.round((totalPresencesWeighted / totalRecordedDays) * 1000) / 10
      : 100;

  // Mon/Fri absence & justified (atestado) concentration
  const totalWeekdayAbsences = Object.values(weekdayAbsences).reduce((a, b) => a + b, 0);
  const monFriAbsences = (weekdayAbsences["Seg"] || 0) + (weekdayAbsences["Sex"] || 0);
  const monFriAbsenceRatio =
    totalWeekdayAbsences > 0 ? Math.round((monFriAbsences / totalWeekdayAbsences) * 100) : 0;

  const totalWeekdayJustified = Object.values(weekdayJustified).reduce((a, b) => a + b, 0);
  const monFriJustified = (weekdayJustified["Seg"] || 0) + (weekdayJustified["Sex"] || 0);
  const monFriJustifiedRatio =
    totalWeekdayJustified > 0 ? Math.round((monFriJustified / totalWeekdayJustified) * 100) : 0;

  const monthsFactor = Math.max(1, monthlyBreakdown.length);
  const avgJustifiedPerMonth = Math.round((justifiedAbsences / monthsFactor) * 10) / 10;

  // Alerta de Rastreamento de Atestados (FJ)
  let justifiedAlertLevel: "none" | "atencao" | "alto" = "none";
  let justifiedAlertText: string | null = null;

  if (avgJustifiedPerMonth >= 3 || justifiedAbsences >= 4) {
    justifiedAlertLevel = "alto";
    justifiedAlertText =
      justifiedAbsences >= 2 && monFriJustifiedRatio >= 60
        ? `Alerta Crítico de Atestados: ${justifiedAbsences} atestado(s) no período (média ${avgJustifiedPerMonth.toFixed(1).replace(".", ",")}/mês) com ${monFriJustifiedRatio}% concentrados em Segundas ou Sextas.`
        : `Alerta Crítico de Atestados: Alta recorrência de ${justifiedAbsences} atestado(s) no período (média ${avgJustifiedPerMonth.toFixed(1).replace(".", ",")}/mês). Recomenda-se auditoria/verificação pelo RH.`;
  } else if (justifiedAbsences >= 2 && monFriJustifiedRatio >= 60) {
    justifiedAlertLevel = "alto";
    justifiedAlertText = `Padrão Suspeito de Atestados: ${monFriJustifiedRatio}% dos ${justifiedAbsences} atestado(s) ocorreram em Segundas ou Sextas-feiras ("emenda" de fim de semana).`;
  } else if (justifiedAbsences >= 2 || avgJustifiedPerMonth >= 1.5) {
    justifiedAlertLevel = "atencao";
    justifiedAlertText = `Atenção a Atestados: ${justifiedAbsences} atestado(s) registrado(s) no período (média ${avgJustifiedPerMonth.toFixed(1).replace(".", ",")}/mês). Acompanhar recorrência.`;
  }

  // ── SCORING ENGINE (0.0 to 10.0) ───────────────────────────────────────────
  // Pillar 1: Assiduidade Efetiva em Obra (40%)
  // Atestados contam apenas 0,35 (em vez de 1,0), pois a frente de obra ficou desfalcada
  const effectiveAttendanceForScore =
    totalRecordedDays > 0
      ? ((presences + halfPresences * 0.5 + justifiedAbsences * 0.35) / totalRecordedDays) * 10
      : 10;
  const scoreAssiduidade = clamp(Math.round(effectiveAttendanceForScore * 10) / 10, 0, 10);

  // Pillar 2: Compromisso — Faltas & Atestados (25%)
  // Falta s/ aviso (-2.0), Atestado/FJ (-1.4 cada + agravante de recorrência), Falta avisada (-0.75), Meia (-0.5)
  let absencePenaltyRaw =
    absencesUnexcused * 2.0 +
    justifiedAbsences * 1.4 +
    absencesExcused * 0.75 +
    halfPresences * 0.5;
  if (avgJustifiedPerMonth >= 3) {
    absencePenaltyRaw += 1.2 * Math.sqrt(monthsFactor);
  }
  const scaledAbsencePenalty = absencePenaltyRaw / Math.sqrt(monthsFactor);
  const scoreCompromisso = clamp(Math.round((10 - scaledAbsencePenalty) * 10) / 10, 0, 10);

  // Pillar 3: Disciplina & Conduta (20%)
  let disciplinePenaltyRaw =
    warningsCount * 2.2 + suspensions * 3.8 + dsrCount * 1.4;
  if (avgJustifiedPerMonth >= 3) {
    disciplinePenaltyRaw += 1.5 * Math.sqrt(monthsFactor);
  }
  const scaledDisciplinePenalty = disciplinePenaltyRaw / Math.sqrt(monthsFactor);
  const scoreDisciplina = clamp(Math.round((10 - scaledDisciplinePenalty) * 10) / 10, 0, 10);

  // Pillar 4: Pontualidade & Regularidade (15%)
  let regularityPenalty = (lateOrEarlyCount * 1.0 + halfPresences * 0.6) / Math.sqrt(monthsFactor);
  if (absencesFull >= 2 && monFriAbsenceRatio >= 65) {
    regularityPenalty += 1.2; // Padrão recorrente de faltas em segundas/sextas
  }
  if (justifiedAbsences >= 2 && monFriJustifiedRatio >= 60) {
    regularityPenalty += 1.6; // Padrão suspeito de atestados em segundas/sextas
  }
  const scoreRegularidade = clamp(Math.round((10 - regularityPenalty) * 10) / 10, 0, 10);

  const pillars: ScorePillar[] = [
    {
      key: "assiduidade",
      label: "Assiduidade Efetiva",
      weight: 40,
      score: scoreAssiduidade,
      detail: `${attendanceRate.toFixed(1).replace(".", ",")}% de presença real em obra (${totalRecordedDays} dia(s) apontado(s))`,
    },
    {
      key: "compromisso",
      label: "Compromisso (Faltas & Atestados)",
      weight: 25,
      score: scoreCompromisso,
      detail:
        absencesTotal === 0 && justifiedAbsences === 0
          ? "Nenhuma falta ou atestado registrado no período"
          : `${absencesUnexcused} falta(s) s/ aviso • ${justifiedAbsences} atestado(s) • ${absencesExcused} avisada(s) • ${halfPresences} meia(s)`,
    },
    {
      key: "disciplina",
      label: "Disciplina & Conduta",
      weight: 20,
      score: scoreDisciplina,
      detail:
        warningsCount === 0 && suspensions === 0 && dsrCount === 0 && avgJustifiedPerMonth < 3
          ? "Histórico disciplinar limpo (sem advertências/suspensões)"
          : `${warningsCount} adv. • ${suspensions} susp. • ${dsrCount} DSR${avgJustifiedPerMonth >= 3 ? " • Excesso de atestados" : ""}`,
    },
    {
      key: "regularidade",
      label: "Pontualidade & Regularidade",
      weight: 15,
      score: scoreRegularidade,
      detail:
        lateOrEarlyCount === 0 &&
        halfPresences === 0 &&
        !(justifiedAbsences >= 2 && monFriJustifiedRatio >= 60)
          ? "Jornada cumprida regularmente sem padrão atípico"
          : `${lateOrEarlyCount} atraso/saída • ${halfPresences} meia(s)${
              justifiedAbsences >= 2 && monFriJustifiedRatio >= 60
                ? ` • ${monFriJustifiedRatio}% atestados em Seg/Sex`
                : ""
            }`,
    },
  ];

  const autoScore = clamp(
    Math.round(
      (scoreAssiduidade * 0.4 +
        scoreCompromisso * 0.25 +
        scoreDisciplina * 0.2 +
        scoreRegularidade * 0.15) *
        10
    ) / 10,
    0,
    10
  );

  let fieldScore: number | null = null;
  let finalScore = autoScore;

  if (fieldEval?.enabled) {
    fieldScore =
      Math.round(
        ((fieldEval.productivity + fieldEval.quality + fieldEval.safety + fieldEval.teamwork) / 4) *
          10
      ) / 10;
    finalScore = clamp(Math.round((autoScore * 0.6 + fieldScore * 0.4) * 10) / 10, 0, 10);
  }

  // Classification
  let grade: "A" | "B" | "C" | "D" = "A";
  let classificationLabel = "Excelente";
  let classificationSummary = "Colaborador de alta confiabilidade, assíduo e disciplinado.";
  let recommendation =
    "Manter reconhecimento positivo. Perfil apto para bonificações, promoções ou liderança de frente.";

  if (finalScore >= 9.0) {
    grade = "A";
    classificationLabel = "Excelente";
    classificationSummary = "Colaborador exemplar em frequência, compromisso e conduta na obra.";
    recommendation =
      "Reconhecer positivamente em feedback. Perfil indicado para retenção, bônus ou promoção.";
  } else if (finalScore >= 7.5) {
    grade = "B";
    classificationLabel = "Bom";
    classificationSummary = "Bom desempenho geral, com ocorrências pontuais dentro do aceitável.";
    recommendation =
      "Manter acompanhamento de rotina e reforçar pontos de melhoria pontuais em conversa rápida.";
  } else if (finalScore >= 6.0) {
    grade = "C";
    classificationLabel = "Regular — Atenção";
    classificationSummary = "Frequência ou disciplina abaixo da meta esperada para a equipe.";
    recommendation =
      "Realizar feedback estruturado com o encarregado/RH, alinhar metas de assiduidade e monitorar nos próximos 30 dias.";
  } else {
    grade = "D";
    classificationLabel = "Crítico";
    classificationSummary = "Alto índice de faltas e/ou ocorrências disciplinares impactando a produtividade da obra.";
    recommendation =
      "Ação corretiva imediata recomendada: reunião formal de alinhamento, aplicação rigorosa da escala disciplinar ou revisão de permanência.";
  }

  // Automatic smart insights for HR
  const insights: string[] = [];
  if (totalRecordedDays === 0) {
    insights.push("Ainda não há apontamentos registrados para este colaborador no período selecionado.");
  } else {
    if (absencesTotal === 0 && justifiedAbsences === 0 && suspensions === 0) {
      insights.push(`100% de presença efetiva sem faltas nem atestados no período (${longestPresenceStreak} dias seguidos).`);
    }
    if (justifiedAlertText) {
      insights.push(justifiedAlertText);
    } else if (justifiedAbsences > 0) {
      insights.push(
        `Apresentou ${justifiedAbsences} atestado(s) / falta(s) justificada(s) no período (${monFriJustifiedRatio}% em Seg/Sex).`
      );
    }
    if (absencesUnexcused > 0) {
      insights.push(
        `Registrou ${absencesUnexcused} falta(s) sem aviso prévio no período${dsrCount > 0 ? `, resultando em ${dsrCount} desconto(s) de DSR` : ""}.`
      );
    }
    if (absencesExcused > 0) {
      insights.push(
        `Teve ${absencesExcused} falta(s) avisada(s) previamente (sem aplicação de advertência, porém com desconto da diária).`
      );
    }
    if (warningsCount > 0 || suspensions > 0) {
      insights.push(
        `Histórico disciplinar no período: ${warningsCount} advertência(s) e ${suspensions} dia(s) de suspensão.`
      );
    }
    if (absencesFull >= 2 && monFriAbsenceRatio >= 65) {
      insights.push(
        `Ponto de atenção: ${monFriAbsenceRatio}% das faltas concentraram-se em segundas ou sextas-feiras.`
      );
    }
    if (lateOrEarlyCount > 0) {
      insights.push(
        `Foram observadas ${lateOrEarlyCount} anotação(ões) relacionadas a atraso ou saída antecipada.`
      );
    }
    if (longestPresenceStreak >= 15) {
      insights.push(`Destaque de constância: sequência máxima de ${longestPresenceStreak} presenças consecutivas.`);
    }
  }

  const reversedOccurrences = occurrences.reverse();
  const justifiedOccurrences = reversedOccurrences.filter(o => o.status === "justified_absence");

  return {
    startDate,
    endDate,
    periodLabel,
    totalRecordedDays,
    presences,
    halfPresences,
    totalPresencesWeighted,
    absencesTotal,
    absencesFull,
    absencesUnexcused,
    absencesExcused,
    justifiedAbsences,
    suspensions,
    dsrCount,
    warningsCount,
    lateOrEarlyCount,
    daysWorked,
    attendanceRate,
    longestPresenceStreak,
    weekdayAbsences,
    weekdayJustified,
    monFriAbsenceRatio,
    monFriJustifiedRatio,
    avgJustifiedPerMonth,
    justifiedAlertLevel,
    justifiedAlertText,
    justifiedOccurrences,
    occurrences: reversedOccurrences, // most recent first
    monthlyBreakdown,
    pillars,
    autoScore,
    fieldScore,
    finalScore,
    grade,
    classificationLabel,
    classificationSummary,
    recommendation,
    insights,
  };
}
