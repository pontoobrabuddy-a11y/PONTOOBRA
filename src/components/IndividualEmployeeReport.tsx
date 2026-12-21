"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useStore, Employee, calculateMonthDsr } from "@/store/useStore";
import { useDailyTeams } from "@/store/useDailyTeams";
import {
  evaluateEmployee,
  formatTenure,
  ReportPeriodType,
  FieldEvaluation,
  DEFAULT_FIELD_EVALUATION,
} from "@/lib/employeeEvaluation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import {
  User,
  Printer,
  Share2,
  Check,
  Award,
  AlertTriangle,
  Calendar,
  TrendingUp,
  ClipboardCheck,
  ShieldAlert,
  Sparkles,
  Flame,
  Briefcase,
  Sliders,
  MessageSquare,
  CheckCircle2,
  XCircle,
  Clock,
  FileCheck2,
  UserX,
  Search,
  X,
} from "lucide-react";

interface IndividualEmployeeReportProps {
  selectedEmployeeId: string;
  onSelectEmployee: (id: string) => void;
  monthStr: string;
  onChangeMonthStr: (m: string) => void;
  initialPeriodType?: ReportPeriodType;
}

const GRADE_STYLES = {
  A: {
    ring: "ring-emerald-500/30 border-emerald-300 dark:border-emerald-800",
    bg: "bg-emerald-50/70 dark:bg-emerald-950/30",
    badge: "bg-emerald-600 text-white",
    text: "text-emerald-700 dark:text-emerald-400",
    bar: "bg-emerald-500",
    hex: "#059669",
    hexLight: "#ecfdf5",
  },
  B: {
    ring: "ring-blue-500/30 border-blue-300 dark:border-blue-800",
    bg: "bg-blue-50/70 dark:bg-blue-950/30",
    badge: "bg-blue-600 text-white",
    text: "text-blue-700 dark:text-blue-400",
    bar: "bg-blue-500",
    hex: "#2563eb",
    hexLight: "#eff6ff",
  },
  C: {
    ring: "ring-amber-500/30 border-amber-300 dark:border-amber-800",
    bg: "bg-amber-50/70 dark:bg-amber-950/30",
    badge: "bg-amber-500 text-white",
    text: "text-amber-700 dark:text-amber-400",
    bar: "bg-amber-500",
    hex: "#d97706",
    hexLight: "#fffbeb",
  },
  D: {
    ring: "ring-red-500/30 border-red-300 dark:border-red-800",
    bg: "bg-red-50/70 dark:bg-red-950/30",
    badge: "bg-red-600 text-white",
    text: "text-red-700 dark:text-red-400",
    bar: "bg-red-500",
    hex: "#dc2626",
    hexLight: "#fef2f2",
  },
};

function getBarColor(score: number): string {
  if (score >= 9) return "bg-emerald-500";
  if (score >= 7.5) return "bg-blue-500";
  if (score >= 6) return "bg-amber-500";
  return "bg-red-500";
}

function getBarHex(score: number): string {
  if (score >= 9) return "#10b981";
  if (score >= 7.5) return "#3b82f6";
  if (score >= 6) return "#f59e0b";
  return "#ef4444";
}

function formatDateBr(iso?: string): string {
  if (!iso) return "—";
  const parts = iso.slice(0, 10).split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatNumBr(val: number): string {
  return val.toFixed(1).replace(".", ",");
}

export function IndividualEmployeeReport({
  selectedEmployeeId,
  onSelectEmployee,
  monthStr,
  onChangeMonthStr,
  initialPeriodType = "all",
}: IndividualEmployeeReportProps) {
  const { employees, attendance } = useStore();
  const { historyTeams, fetchAllHistoryTeams } = useDailyTeams();

  const [periodType, setPeriodType] = useState<ReportPeriodType>(initialPeriodType);

  useEffect(() => {
    setPeriodType(initialPeriodType);
  }, [initialPeriodType, selectedEmployeeId]);
  const [empSearch, setEmpSearch] = useState("");
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [copiedWpp, setCopiedWpp] = useState(false);

  // Field evaluation (persisted in localStorage per employee)
  const [fieldEval, setFieldEval] = useState<FieldEvaluation>(DEFAULT_FIELD_EVALUATION);

  useEffect(() => {
    fetchAllHistoryTeams();
  }, [fetchAllHistoryTeams]);

  const sortedEmployees = useMemo(() => {
    return [...employees].sort((a, b) => {
      if (a.status === "ativo" && b.status !== "ativo") return -1;
      if (a.status !== "ativo" && b.status === "ativo") return 1;
      return a.name.localeCompare(b.name, "pt-BR");
    });
  }, [employees]);

  const filteredEmployeesList = useMemo(() => {
    if (!empSearch.trim()) return sortedEmployees;
    const q = empSearch.toLowerCase();
    return sortedEmployees.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.nickname?.toLowerCase().includes(q) ||
        e.role?.toLowerCase().includes(q) ||
        String(e.employee_number || "").includes(q)
    );
  }, [sortedEmployees, empSearch]);

  const selectedEmp: Employee | undefined = useMemo(() => {
    if (selectedEmployeeId) {
      const found = employees.find((e) => e.id === selectedEmployeeId);
      if (found) return found;
    }
    return sortedEmployees[0];
  }, [employees, selectedEmployeeId, sortedEmployees]);

  // Auto-select first employee if none selected
  useEffect(() => {
    if (!selectedEmployeeId && sortedEmployees.length > 0) {
      onSelectEmployee(sortedEmployees[0].id);
    }
  }, [selectedEmployeeId, sortedEmployees, onSelectEmployee]);

  // Load persisted field evaluation for selected employee
  useEffect(() => {
    if (!selectedEmp || typeof window === "undefined") return;
    const storageKey = `ponto_field_eval_${selectedEmp.id}_${periodType === "month" ? monthStr : periodType}`;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        setFieldEval({ ...DEFAULT_FIELD_EVALUATION, ...JSON.parse(raw) });
      } else {
        setFieldEval(DEFAULT_FIELD_EVALUATION);
      }
    } catch {
      setFieldEval(DEFAULT_FIELD_EVALUATION);
    }
  }, [selectedEmp?.id, periodType, monthStr]);

  const updateFieldEval = (patch: Partial<FieldEvaluation>) => {
    setFieldEval((prev) => {
      const next = { ...prev, ...patch };
      if (selectedEmp && typeof window !== "undefined") {
        const storageKey = `ponto_field_eval_${selectedEmp.id}_${periodType === "month" ? monthStr : periodType}`;
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  };

  // Run evaluation engine
  const evaluation = useMemo(() => {
    if (!selectedEmp) return null;
    return evaluateEmployee(selectedEmp, attendance, periodType, monthStr, fieldEval);
  }, [selectedEmp, attendance, periodType, monthStr, fieldEval]);

  // Team tasks stats for selected employee in this period
  const employeeTasksStats = useMemo(() => {
    if (!selectedEmp || !evaluation) return { total: 0, completed: 0, recentTasks: [] as typeof historyTeams };
    const matched = historyTeams.filter(
      (t) =>
        t.employee_ids.includes(selectedEmp.id) &&
        t.date >= evaluation.startDate &&
        t.date <= evaluation.endDate
    );
    return {
      total: matched.length,
      completed: matched.filter((t) => t.status === "concluida").length,
      recentTasks: matched.slice(0, 6),
    };
  }, [selectedEmp, evaluation, historyTeams]);

  // Calendar grid for single-month view
  const monthCalendar = useMemo(() => {
    if (!selectedEmp || periodType !== "month") return [];
    const [yy, mm] = monthStr.split("-").map(Number);
    const daysInMonth = new Date(yy, mm, 0).getDate();
    const dsrInfo = calculateMonthDsr(attendance, selectedEmp.id, yy, mm);
    const dayNames = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

    return Array.from({ length: daysInMonth }, (_, i) => {
      const day = i + 1;
      const dObj = new Date(yy, mm - 1, day);
      const dow = dObj.getDay();
      const dateStr = `${yy}-${String(mm).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const raw = attendance[dateStr]?.[selectedEmp.id];
      const status = typeof raw === "string" ? raw : raw?.status || null;
      const observation = typeof raw === "object" && raw?.observation ? raw.observation.trim() : "";
      const isDsrSat = Boolean(dsrInfo.saturdayToTriggerDays[day]?.length);
      return {
        day,
        dow,
        dowName: dayNames[dow],
        dateStr,
        status,
        observation,
        isDsrSat,
        isWeekend: dow === 0 || dow === 6,
      };
    });
  }, [selectedEmp, periodType, monthStr, attendance]);

  if (!selectedEmp || !evaluation) {
    return (
      <Card className="p-8 text-center text-muted-foreground">
        Nenhum funcionário cadastrado para gerar o relatório individual.
      </Card>
    );
  }

  const gradeStyle = GRADE_STYLES[evaluation.grade];

  // ── Copy WhatsApp Executive Summary ────────────────────────────────────────
  const handleCopyWhatsApp = () => {
    let text = `📊 *RELATÓRIO INDIVIDUAL DE AVALIAÇÃO*\n`;
    text += `━━━━━━━━━━━━━━━━━━━━━\n`;
    text += `👷 *Colaborador:* ${selectedEmp.name}\n`;
    text += `🔧 *Cargo:* ${selectedEmp.role || "—"} | *Equipe:* ${selectedEmp.team || "Geral"}\n`;
    text += `📅 *Período:* ${evaluation.periodLabel}\n`;
    text += `⏱️ *Tempo de Casa:* ${formatTenure(selectedEmp.admission_date)}\n\n`;

    text += `🏆 *NOTA GERAL:* *${formatNumBr(evaluation.finalScore)} / 10,0* — Conceito *${evaluation.grade} (${evaluation.classificationLabel})*\n`;
    text += `• Assiduidade: ${formatNumBr(evaluation.pillars[0].score)}/10 (${evaluation.attendanceRate.toFixed(1).replace(".", ",")}%)\n`;
    text += `• Compromisso (Faltas): ${formatNumBr(evaluation.pillars[1].score)}/10\n`;
    text += `• Disciplina & Conduta: ${formatNumBr(evaluation.pillars[2].score)}/10\n`;
    text += `• Pontualidade/Regularidade: ${formatNumBr(evaluation.pillars[3].score)}/10\n`;
    if (evaluation.fieldScore !== null) {
      text += `• Avaliação de Campo (Gestor): ${formatNumBr(evaluation.fieldScore)}/10\n`;
    }

    text += `\n📈 *INDICADORES DO PERÍODO:*\n`;
    text += `✅ Presenças: ${evaluation.totalPresencesWeighted.toString().replace(".", ",")}\n`;
    text += `❌ Faltas Totais: ${evaluation.absencesTotal.toString().replace(".", ",")} (${evaluation.absencesUnexcused} s/ aviso | ${evaluation.absencesExcused} avisadas)\n`;
    text += `🏥 Atestados (FJ): ${evaluation.justifiedAbsences}${evaluation.justifiedAbsences > 0 ? ` (${evaluation.monFriJustifiedRatio}% em Seg/Sex)` : ""}\n`;
    text += `⚠️ Descontos DSR: ${evaluation.dsrCount}\n`;
    text += `📋 Advertências: ${evaluation.warningsCount} | ⛔ Suspensões: ${evaluation.suspensions}\n`;
    if (evaluation.justifiedAlertText) {
      text += `\n🚨 *RASTREAMENTO DE ATESTADOS:* ${evaluation.justifiedAlertText}\n`;
    }

    if (fieldEval.managerNotes.trim()) {
      text += `\n💬 *Parecer do Gestor:* ${fieldEval.managerNotes.trim()}\n`;
    }

    text += `\n📌 *Recomendação:* ${evaluation.recommendation}\n`;

    navigator.clipboard.writeText(text).then(() => {
      setCopiedWpp(true);
      setTimeout(() => setCopiedWpp(false), 3000);
    });
  };

  // ── Emit Executive A4 PDF / Print Report ───────────────────────────────────
  const handlePrintPdf = () => {
    const todayStr = new Date().toLocaleDateString("pt-BR");
    const companyName =
      selectedEmp.pagador === "BUDDY"
        ? "GENECY CONSTRUÇÕES E SERVIÇOS LTDA"
        : "BUDDY & GENECY CONSTRUTORA LTDA";
    const companyCnpj =
      selectedEmp.pagador === "BUDDY" ? "45.689.000/0001-89" : "50.251.097/0001-83";

    const pillarsHtml = evaluation.pillars
      .map(
        (p) => `
      <div class="pillar-row">
        <div class="pillar-header">
          <span class="pillar-title">${p.label} <small>(Peso ${p.weight}%)</small></span>
          <span class="pillar-score" style="color:${getBarHex(p.score)}">${formatNumBr(p.score)} / 10</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${Math.round(p.score * 10)}%; background:${getBarHex(p.score)}"></div>
        </div>
        <div class="pillar-detail">${p.detail}</div>
      </div>`
      )
      .join("");

    const fieldEvalHtml = fieldEval.enabled
      ? `
      <div class="section">
        <div class="section-title">AVALIAÇÃO QUALITATIVA DE CAMPO (GESTOR / ENCARREGADO) — Nota ${formatNumBr(evaluation.fieldScore || 0)} / 10</div>
        <div class="field-grid">
          <div class="field-item"><span>Produtividade / Rendimento</span><strong>${formatNumBr(fieldEval.productivity)} / 10</strong></div>
          <div class="field-item"><span>Qualidade do Serviço</span><strong>${formatNumBr(fieldEval.quality)} / 10</strong></div>
          <div class="field-item"><span>Segurança &amp; Uso de EPI</span><strong>${formatNumBr(fieldEval.safety)} / 10</strong></div>
          <div class="field-item"><span>Trabalho em Equipe</span><strong>${formatNumBr(fieldEval.teamwork)} / 10</strong></div>
        </div>
      </div>`
      : "";

    const monthlyHtml =
      evaluation.monthlyBreakdown.length > 1
        ? `
      <div class="section">
        <div class="section-title">EVOLUÇÃO MÊS A MÊS NO PERÍODO</div>
        <table class="data-table">
          <thead>
            <tr>
              <th>Mês</th>
              <th style="text-align:center">Presenças</th>
              <th style="text-align:center">Faltas</th>
              <th style="text-align:center">Justificadas</th>
              <th style="text-align:center">DSR</th>
              <th style="text-align:center">Suspensões</th>
              <th style="text-align:right">Assiduidade</th>
            </tr>
          </thead>
          <tbody>
            ${evaluation.monthlyBreakdown
              .map(
                (m) => `
              <tr>
                <td><strong>${m.label}</strong></td>
                <td style="text-align:center">${m.presences.toString().replace(".", ",")}</td>
                <td style="text-align:center; color:${m.absences > 0 ? "#dc2626" : "#334155"}; font-weight:${m.absences > 0 ? "700" : "400"}">${m.absences.toString().replace(".", ",")}</td>
                <td style="text-align:center">${m.justified}</td>
                <td style="text-align:center">${m.dsrCount}</td>
                <td style="text-align:center">${m.suspensions}</td>
                <td style="text-align:right; font-weight:700">${m.attendanceRate.toFixed(1).replace(".", ",")}%</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>`
        : "";

    const occurrencesRowsHtml =
      evaluation.occurrences.length === 0
        ? `<tr><td colspan="4" style="text-align:center; padding:12px; color:#64748b; font-style:italic;">Nenhuma falta, suspensão ou ocorrência registrada neste período.</td></tr>`
        : evaluation.occurrences
            .slice(0, 35)
            .map((o) => {
              const tags: string[] = [];
              if (o.isDsrTrigger) tags.push(`<span class="tag tag-dsr">DSR</span>`);
              if (o.isExcusedAbsence) tags.push(`<span class="tag tag-excused">Falta Avisada</span>`);
              if (o.isWarning) tags.push(`<span class="tag tag-warn">Advertência</span>`);
              if (o.isSuspension) tags.push(`<span class="tag tag-susp">Suspensão</span>`);

              return `
              <tr>
                <td style="white-space:nowrap"><strong>${formatDateBr(o.date)}</strong> (${o.dayOfWeek})</td>
                <td style="white-space:nowrap"><strong>${o.statusLabel}</strong> (${o.statusShort})</td>
                <td>${tags.join(" ") || "—"}</td>
                <td>${o.observation || "<span style='color:#94a3b8'>Sem observação registrada</span>"}</td>
              </tr>`;
            })
            .join("");

    const insightsHtml = evaluation.insights.map((ins) => `<li>${ins}</li>`).join("");

    const atestadoAlertPdfHtml =
      evaluation.justifiedAbsences > 0
        ? `
      <div class="section">
        <div class="section-title" style="background:${evaluation.justifiedAlertLevel === "alto" ? "#b91c1c" : "#b45309"}">RASTREAMENTO DE ATESTADOS MÉDICOS (FJ) — ${evaluation.justifiedAbsences} NO PERÍODO</div>
        <div class="insights-box" style="border-left-color:${evaluation.justifiedAlertLevel === "alto" ? "#dc2626" : "#d97706"}; background:${evaluation.justifiedAlertLevel === "alto" ? "#fef2f2" : "#fffbeb"}">
          <div><strong>Resumo de Atestados:</strong> ${evaluation.justifiedAbsences} dia(s) (média ${evaluation.avgJustifiedPerMonth.toFixed(1).replace(".", ",")}/mês) &nbsp;|&nbsp; <strong>Seg/Sex:</strong> ${evaluation.monFriJustifiedRatio}% &nbsp;|&nbsp; Seg: ${evaluation.weekdayJustified.Seg} • Ter: ${evaluation.weekdayJustified.Ter} • Qua: ${evaluation.weekdayJustified.Qua} • Qui: ${evaluation.weekdayJustified.Qui} • Sex: ${evaluation.weekdayJustified.Sex}</div>
          ${evaluation.justifiedAlertText ? `<div style="margin-top:4px; color:#b91c1c; font-weight:700;">⚠️ ${evaluation.justifiedAlertText}</div>` : ""}
        </div>
      </div>`
        : "";

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Relatório Individual - ${selectedEmp.name}</title>
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; font-family: "Montserrat", sans-serif; }
    body { margin: 0; padding: 0; background: #fff; color: #0f172a; }
    .page { width: 210mm; min-height: 297mm; margin: 0 auto; padding: 16mm 16mm; background: #fff; }
    .top-header {
      display: flex; justify-content: space-between; align-items: center;
      border-bottom: 3px solid #0f172a; padding-bottom: 12px; margin-bottom: 14px;
    }
    .top-header img { max-height: 46px; width: auto; }
    .header-title { text-align: right; }
    .header-title h1 { margin: 0; font-size: 16px; font-weight: 800; letter-spacing: 0.4px; text-transform: uppercase; color: #0f172a; }
    .header-title p { margin: 3px 0 0; font-size: 10px; color: #475569; }
    .hero-box {
      display: flex; justify-content: space-between; align-items: stretch; gap: 14px;
      border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px; margin-bottom: 14px;
      background: #f8fafc; -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .emp-info { flex: 1; font-size: 11px; line-height: 1.55; }
    .emp-name { font-size: 15px; font-weight: 800; color: #0f172a; margin-bottom: 4px; text-transform: uppercase; }
    .emp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 14px; margin-top: 4px; color: #334155; }
    .score-card {
      width: 155px; border-radius: 10px; padding: 12px; text-align: center;
      border: 2px solid ${gradeStyle.hex}; background: ${gradeStyle.hexLight};
      display: flex; flex-direction: column; justify-content: center; align-items: center;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .score-label { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #475569; letter-spacing: 0.5px; }
    .score-value { font-size: 30px; font-weight: 800; color: ${gradeStyle.hex}; line-height: 1.1; margin: 4px 0; }
    .score-badge {
      font-size: 10px; font-weight: 700; color: #fff; background: ${gradeStyle.hex};
      padding: 3px 10px; border-radius: 999px; text-transform: uppercase;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .kpi-grid {
      display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 14px;
    }
    .kpi-card {
      border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 6px; text-align: center; background: #fff;
    }
    .kpi-card .k-lbl { font-size: 8.5px; color: #64748b; text-transform: uppercase; font-weight: 600; }
    .kpi-card .k-val { font-size: 15px; font-weight: 800; margin-top: 3px; color: #0f172a; }
    .section { margin-bottom: 14px; }
    .section-title {
      font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px;
      background: #0f172a; color: #fff; padding: 5px 10px; border-radius: 5px; margin-bottom: 8px;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .pillars-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 18px; }
    .pillar-row { margin-bottom: 2px; }
    .pillar-header { display: flex; justify-content: space-between; font-size: 10.5px; font-weight: 700; margin-bottom: 3px; }
    .pillar-header small { font-weight: 500; color: #64748b; }
    .bar-track { height: 7px; background: #e2e8f0; border-radius: 999px; overflow: hidden; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .bar-fill { height: 100%; border-radius: 999px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .pillar-detail { font-size: 9px; color: #475569; margin-top: 2px; }
    .field-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    .field-item { border: 1px solid #cbd5e1; border-radius: 6px; padding: 7px; font-size: 9.5px; display: flex; flex-direction: column; align-items: center; text-align: center; }
    .field-item strong { font-size: 13px; color: #0f172a; margin-top: 3px; }
    .insights-box {
      border: 1px solid #cbd5e1; border-left: 4px solid ${gradeStyle.hex}; border-radius: 6px;
      padding: 9px 12px; font-size: 10.5px; line-height: 1.45; background: #f8fafc;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .insights-box ul { margin: 4px 0 0; padding-left: 16px; }
    .insights-box li { margin-bottom: 2px; }
    .data-table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
    .data-table th {
      background: #f1f5f9; border: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; font-weight: 700; color: #334155;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .data-table td { border: 1px solid #e2e8f0; padding: 5px 6px; vertical-align: top; }
    .tag { display: inline-block; font-size: 8px; font-weight: 700; padding: 1px 5px; border-radius: 4px; margin-right: 3px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .tag-dsr { background: #ffe4e6; color: #be123c; border: 1px solid #fda4af; }
    .tag-excused { background: #ccfbf1; color: #0f766e; border: 1px solid #5eead4; }
    .tag-warn { background: #fef3c7; color: #b45309; border: 1px solid #fcd34d; }
    .tag-susp { background: #1e293b; color: #fff; }
    .notes-box { border: 1px dashed #94a3b8; border-radius: 6px; padding: 10px; min-height: 46px; font-size: 10.5px; color: #1e293b; line-height: 1.45; }
    .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-top: 34px; }
    .sig-line { border-top: 1px solid #64748b; padding-top: 5px; text-align: center; font-size: 10px; color: #475569; }
    .footer-meta { margin-top: 16px; text-align: center; font-size: 8.5px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 6px; }
    @page { size: A4; margin: 0; }
  </style>
</head>
<body>
  <div class="page">
    <div class="top-header">
      <img src="https://i.postimg.cc/vDR995Gc/LOGO-BUDDY-TO-WEB-DESIGN.jpg" alt="Logo" />
      <div class="header-title">
        <h1>Relatório Individual de Desempenho &amp; Ponto</h1>
        <p>${companyName} • CNPJ: ${companyCnpj}</p>
        <p><strong>Período Analisado:</strong> ${evaluation.periodLabel} &nbsp;|&nbsp; <strong>Emissão:</strong> ${todayStr}</p>
      </div>
    </div>

    <div class="hero-box">
      <div class="emp-info">
        <div class="emp-name">${selectedEmp.name}</div>
        <div class="emp-grid">
          <div><strong>Cargo:</strong> ${selectedEmp.role || "—"}</div>
          <div><strong>Equipe:</strong> ${selectedEmp.team || "Geral"}</div>
          <div><strong>Vínculo / Pagador:</strong> ${selectedEmp.employment_type || "—"} / ${selectedEmp.pagador || "—"}</div>
          <div><strong>Admissão:</strong> ${formatDateBr(selectedEmp.admission_date)} (${formatTenure(selectedEmp.admission_date)})</div>
          <div><strong>CPF:</strong> ${selectedEmp.cpf || "—"}</div>
          ${selectedEmp.birth_date ? `<div><strong>Nascimento:</strong> ${formatDateBr(selectedEmp.birth_date)}</div>` : ""}
          <div><strong>Status:</strong> ${(selectedEmp.status || "ativo").toUpperCase()}</div>
        </div>
      </div>
      <div class="score-card">
        <div class="score-label">Nota de Avaliação</div>
        <div class="score-value">${formatNumBr(evaluation.finalScore)}</div>
        <div class="score-badge">Conceito ${evaluation.grade} • ${evaluation.classificationLabel}</div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="k-lbl">Assiduidade</div>
        <div class="k-val" style="color:${gradeStyle.hex}">${evaluation.attendanceRate.toFixed(1).replace(".", ",")}%</div>
      </div>
      <div class="kpi-card">
        <div class="k-lbl">Presenças</div>
        <div class="k-val" style="color:#059669">${evaluation.totalPresencesWeighted.toString().replace(".", ",")}</div>
      </div>
      <div class="kpi-card">
        <div class="k-lbl">Faltas Totais</div>
        <div class="k-val" style="color:#dc2626">${evaluation.absencesTotal.toString().replace(".", ",")}</div>
      </div>
      <div class="kpi-card">
        <div class="k-lbl">Justificadas</div>
        <div class="k-val" style="color:#d97706">${evaluation.justifiedAbsences}</div>
      </div>
      <div class="kpi-card">
        <div class="k-lbl">Descontos DSR</div>
        <div class="k-val" style="color:#be123c">${evaluation.dsrCount}</div>
      </div>
      <div class="kpi-card">
        <div class="k-lbl">Adv. / Susp.</div>
        <div class="k-val">${evaluation.warningsCount} / ${evaluation.suspensions}</div>
      </div>
    </div>

    <div class="section">
      <div class="section-title">PILARES DA NOTA DE AVALIAÇÃO — Ponto &amp; Disciplina (${formatNumBr(evaluation.autoScore)} / 10)</div>
      <div class="pillars-grid">${pillarsHtml}</div>
    </div>

    ${fieldEvalHtml}

    <div class="section">
      <div class="section-title">DIAGNÓSTICO &amp; RECOMENDAÇÃO DE RH</div>
      <div class="insights-box">
        <div><strong>Parecer Automático (${evaluation.classificationLabel}):</strong> ${evaluation.classificationSummary}</div>
        <div style="margin-top:4px;"><strong>Recomendação:</strong> ${evaluation.recommendation}</div>
        <ul>${insightsHtml}</ul>
      </div>
    </div>

    ${atestadoAlertPdfHtml}

    ${monthlyHtml}

    <div class="section">
      <div class="section-title">HISTÓRICO DE FALTAS, DSR, SUSPENSÕES E OBSERVAÇÕES (${evaluation.occurrences.length})</div>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:115px">Data</th>
            <th style="width:125px">Status</th>
            <th style="width:125px">Marcadores</th>
            <th>Motivo / Observação</th>
          </tr>
        </thead>
        <tbody>${occurrencesRowsHtml}</tbody>
      </table>
    </div>

    <div class="section">
      <div class="section-title">PARECER DO ENCARREGADO / RH (FEEDBACK)</div>
      <div class="notes-box">
        ${fieldEval.managerNotes.trim() ? fieldEval.managerNotes.trim().replace(/\n/g, "<br/>") : "<span style='color:#94a3b8'>Espaço reservado para anotações da reunião de feedback com o colaborador.</span>"}
      </div>
    </div>

    <div class="signatures">
      <div class="sig-line">
        <strong>${selectedEmp.name}</strong><br/>Assinatura do Colaborador (Ciente)
      </div>
      <div class="sig-line">
        <strong>RH / Engenheiro / Encarregado</strong><br/>${companyName}
      </div>
    </div>

    <div class="footer-meta">
      Documento gerado eletronicamente pelo Sistema PontoObra em ${todayStr}.
    </div>
  </div>
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 350);
    };
  </script>
</body>
</html>`;

    const win = window.open("", "_blank", "width=950,height=900");
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
    } else {
      alert("Permita pop-ups no navegador para abrir o PDF de impressão.");
    }
  };

  return (
    <div className="space-y-6">
      {/* ── Barra de Seleção de Funcionário, Período e Exportação ────────────── */}
      <Card className="border-primary/20 bg-slate-50/60 dark:bg-slate-900/40">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            {/* Buscador interativo + Seletor de Funcionário */}
            <div className="lg:col-span-5 space-y-1.5">
              <Label className="text-xs font-semibold text-muted-foreground">
                Procurar ou Selecionar Colaborador
              </Label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  placeholder={`Buscar funcionário... (atual: ${selectedEmp.name})`}
                  value={empSearch}
                  onFocus={() => setSearchDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setSearchDropdownOpen(false), 180)}
                  onChange={(e) => {
                    setEmpSearch(e.target.value);
                    setSearchDropdownOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && filteredEmployeesList.length > 0) {
                      onSelectEmployee(filteredEmployeesList[0].id);
                      setEmpSearch("");
                      setSearchDropdownOpen(false);
                    } else if (e.key === "Escape") {
                      setSearchDropdownOpen(false);
                    }
                  }}
                  className="pl-8 pr-8 h-9 text-xs bg-background font-medium"
                />
                {empSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmpSearch("");
                      setSearchDropdownOpen(false);
                    }}
                    className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                    title="Limpar busca"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}

                {searchDropdownOpen && (
                  <div className="absolute z-40 mt-1 w-full max-h-64 overflow-y-auto rounded-lg border bg-popover shadow-lg divide-y">
                    {filteredEmployeesList.length === 0 ? (
                      <div className="p-3 text-xs text-muted-foreground text-center">
                        Nenhum colaborador encontrado para &ldquo;{empSearch}&rdquo;.
                      </div>
                    ) : (
                      filteredEmployeesList.slice(0, 25).map((e) => {
                        const isSelected = e.id === selectedEmp.id;
                        return (
                          <button
                            key={e.id}
                            type="button"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              onSelectEmployee(e.id);
                              setEmpSearch("");
                              setSearchDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-muted/70 transition-colors cursor-pointer ${
                              isSelected ? "bg-primary/10 font-bold text-primary" : ""
                            }`}
                          >
                            <div className="min-w-0 truncate">
                              <span className="font-semibold">
                                {e.employee_number ? `#${e.employee_number} - ` : ""}
                                {e.name}
                              </span>
                              {e.nickname && (
                                <span className="text-muted-foreground ml-1">({e.nickname})</span>
                              )}
                              <span className="text-[10px] text-muted-foreground block">
                                {e.role || "Sem cargo"} • {e.pagador || "—"}
                              </span>
                            </div>
                            {e.status !== "ativo" && (
                              <Badge variant="outline" className="text-[9px] shrink-0">
                                {e.status.toUpperCase()}
                              </Badge>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Período de Análise */}
            <div className="lg:col-span-4 space-y-1.5">
              <Label className="text-xs font-semibold text-muted-foreground">
                Período da Avaliação
              </Label>
              <div className="flex gap-2">
                <select
                  value={periodType}
                  onChange={(e) => setPeriodType(e.target.value as ReportPeriodType)}
                  className="flex-1 h-9 px-2.5 rounded-md border border-input bg-background text-xs font-medium cursor-pointer"
                >
                  <option value="month">Mês Específico</option>
                  <option value="last_3m">Últimos 3 Meses</option>
                  <option value="last_6m">Últimos 6 Meses</option>
                  <option value="all">Histórico Completo</option>
                </select>
                {periodType === "month" && (
                  <Input
                    type="month"
                    value={monthStr}
                    onChange={(e) => onChangeMonthStr(e.target.value)}
                    className="w-36 h-9 text-xs bg-background"
                  />
                )}
              </div>
            </div>

            {/* Botões de Emissão */}
            <div className="lg:col-span-3 flex items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopyWhatsApp}
                className="h-9 text-xs gap-1.5"
              >
                {copiedWpp ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copiado!
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5 text-emerald-600" />
                    WhatsApp
                  </>
                )}
              </Button>
              <Button
                size="sm"
                onClick={handlePrintPdf}
                className="h-9 text-xs font-semibold bg-primary hover:bg-primary/90 gap-1.5 shadow-xs"
              >
                <Printer className="h-3.5 w-3.5" />
                Emitir PDF / Imprimir
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── HERO: Perfil do Funcionário + Nota de Avaliação Geral ──────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Perfil & Dados */}
        <Card className="lg:col-span-8 shadow-xs">
          <CardContent className="p-5 flex flex-col sm:flex-row gap-5 items-start sm:items-center">
            <div className="size-20 rounded-2xl border-2 border-primary/20 bg-muted flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
              {selectedEmp.photo_url ? (
                <img
                  src={selectedEmp.photo_url}
                  alt={selectedEmp.name}
                  className="size-full object-cover"
                />
              ) : (
                <User className="size-10 text-muted-foreground" />
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-foreground leading-tight">
                  {selectedEmp.name}
                </h2>
                {selectedEmp.nickname && (
                  <Badge variant="secondary" className="text-xs">
                    {selectedEmp.nickname}
                  </Badge>
                )}
                <Badge
                  className={
                    selectedEmp.pagador === "BUDDY"
                      ? "bg-blue-600 text-white"
                      : "bg-emerald-600 text-white"
                  }
                >
                  {selectedEmp.pagador || "N/A"}
                </Badge>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-1.5 gap-x-4 text-xs text-muted-foreground">
                <div>
                  <span className="font-semibold text-foreground">Cargo:</span>{" "}
                  {selectedEmp.role || "—"}
                </div>
                <div>
                  <span className="font-semibold text-foreground">Equipe:</span>{" "}
                  {selectedEmp.team || "Geral"}
                </div>
                <div>
                  <span className="font-semibold text-foreground">Vínculo:</span>{" "}
                  {selectedEmp.employment_type || "—"}
                </div>
                <div>
                  <span className="font-semibold text-foreground">Admissão:</span>{" "}
                  {formatDateBr(selectedEmp.admission_date)}
                </div>
                {selectedEmp.birth_date && (
                  <div>
                    <span className="font-semibold text-foreground">Nascimento:</span>{" "}
                    {formatDateBr(selectedEmp.birth_date)}
                  </div>
                )}
                <div>
                  <span className="font-semibold text-foreground">Tempo de Casa:</span>{" "}
                  {formatTenure(selectedEmp.admission_date)}
                </div>
                <div>
                  <span className="font-semibold text-foreground">Benefícios:</span>{" "}
                  {selectedEmp.recebe_vr ? "VR ✓" : "Sem VR"}
                  {selectedEmp.salary_family ? " • Sal. Família ✓" : ""}
                </div>
              </div>

              <div className="pt-1 flex items-center gap-2 text-xs text-primary font-medium">
                <Calendar className="h-3.5 w-3.5 shrink-0" />
                <span>Período analisado: {evaluation.periodLabel}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Cartão da Nota Final de Avaliação (0 a 10) */}
        <Card className={`lg:col-span-4 border-2 ring-2 ${gradeStyle.ring} ${gradeStyle.bg} shadow-sm`}>
          <CardContent className="p-5 flex flex-col justify-between h-full">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Award className="h-4 w-4 text-primary" />
                  Nota de Avaliação
                </p>
                <div className="flex items-baseline gap-1.5 mt-1">
                  <span className={`text-4xl font-extrabold tracking-tight ${gradeStyle.text}`}>
                    {formatNumBr(evaluation.finalScore)}
                  </span>
                  <span className="text-sm font-semibold text-muted-foreground">/ 10,0</span>
                </div>
              </div>
              <Badge className={`text-xs font-bold px-3 py-1 ${gradeStyle.badge}`}>
                Conceito {evaluation.grade}
              </Badge>
            </div>

            <div className="mt-3 space-y-1">
              <p className={`text-sm font-bold ${gradeStyle.text}`}>
                {evaluation.classificationLabel}
              </p>
              <p className="text-xs text-muted-foreground leading-snug">
                {evaluation.classificationSummary}
              </p>
              {evaluation.fieldScore !== null && (
                <p className="text-[10px] font-medium text-muted-foreground pt-1">
                  Composição: 60% Ponto ({formatNumBr(evaluation.autoScore)}) + 40% Campo (
                  {formatNumBr(evaluation.fieldScore)})
                </p>
              )}
              {evaluation.finalScore < 6.0 && selectedEmp.status === "ativo" && (
                <div className="pt-2.5 mt-2 border-t border-red-200 dark:border-red-900/60 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-red-700 dark:text-red-400">
                    🚨 Sugestão: Avaliar Desligamento
                  </span>
                  <Link
                    href={`/funcionarios?fireEmpId=${selectedEmp.id}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold shadow-xs transition-colors shrink-0"
                  >
                    <UserX className="h-3.5 w-3.5" />
                    Demitir
                  </Link>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ── KPIs de Métricas do Colaborador ────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <Card className="shadow-xs">
          <CardContent className="p-3.5">
            <p className="text-[11px] text-muted-foreground font-medium">Assiduidade</p>
            <p className={`text-xl font-extrabold mt-1 ${gradeStyle.text}`}>
              {evaluation.attendanceRate.toFixed(1).replace(".", ",")}%
            </p>
            <p className="text-[10px] text-muted-foreground mt-0.5">
              {evaluation.totalRecordedDays} dia(s) apontado(s)
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardContent className="p-3.5">
            <p className="text-[11px] text-muted-foreground font-medium">Presenças</p>
            <p className="text-xl font-extrabold mt-1 text-emerald-600">
              {evaluation.totalPresencesWeighted.toString().replace(".", ",")}
            </p>
            <p className="text-[10px] text-muted-foreground mt-0.5">
              {evaluation.presences} int. • {evaluation.halfPresences} meia(s)
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardContent className="p-3.5">
            <p className="text-[11px] text-muted-foreground font-medium">Faltas Totais</p>
            <p className="text-xl font-extrabold mt-1 text-red-600">
              {evaluation.absencesTotal.toString().replace(".", ",")}
            </p>
            <p className="text-[10px] text-muted-foreground mt-0.5">
              {evaluation.absencesUnexcused} s/ aviso • {evaluation.absencesExcused} avisada(s)
            </p>
          </CardContent>
        </Card>

        <Card className={`shadow-xs ${evaluation.justifiedAlertLevel === "alto" ? "border-red-300 bg-red-50/40 dark:border-red-900 dark:bg-red-950/20" : evaluation.justifiedAlertLevel === "atencao" ? "border-amber-300 bg-amber-50/40 dark:border-amber-900" : ""}`}>
          <CardContent className="p-3.5">
            <p className="text-[11px] text-muted-foreground font-medium">Atestados (FJ)</p>
            <p className={`text-xl font-extrabold mt-1 ${evaluation.justifiedAlertLevel === "alto" ? "text-red-600" : "text-amber-600"}`}>
              {evaluation.justifiedAbsences}
            </p>
            <p className="text-[10px] text-muted-foreground mt-0.5">
              {evaluation.justifiedAbsences > 0
                ? `${evaluation.monFriJustifiedRatio}% em Seg/Sex`
                : "Nenhum no período"}
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardContent className="p-3.5">
            <p className="text-[11px] text-muted-foreground font-medium">Descontos DSR</p>
            <p className="text-xl font-extrabold mt-1 text-rose-600">{evaluation.dsrCount}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Sábados descontados</p>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardContent className="p-3.5">
            <p className="text-[11px] text-muted-foreground font-medium">Adv. / Susp.</p>
            <p className="text-xl font-extrabold mt-1 text-slate-800 dark:text-slate-200">
              {evaluation.warningsCount} / {evaluation.suspensions}
            </p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Medidas disciplinares</p>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardContent className="p-3.5">
            <p className="text-[11px] text-muted-foreground font-medium flex items-center gap-1">
              <Flame className="h-3 w-3 text-orange-500" />
              Maior Sequência
            </p>
            <p className="text-xl font-extrabold mt-1 text-orange-600">
              {evaluation.longestPresenceStreak}d
            </p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Presenças seguidas</p>
          </CardContent>
        </Card>
      </div>

      {/* ── Banner de Alerta de Rastreamento de Atestados (FJ) ─────────────── */}
      {evaluation.justifiedAlertLevel !== "none" && evaluation.justifiedAlertText && (
        <div
          className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            evaluation.justifiedAlertLevel === "alto"
              ? "bg-red-50 border-red-300 text-red-900 dark:bg-red-950/40 dark:border-red-900 dark:text-red-200"
              : "bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/40 dark:border-amber-900 dark:text-amber-200"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className={`h-5 w-5 shrink-0 mt-0.5 ${
                evaluation.justifiedAlertLevel === "alto" ? "text-red-600" : "text-amber-600"
              }`}
            />
            <div className="space-y-1 text-xs">
              <p className="font-bold text-sm">
                Rastreamento de Atestados (FJ) —{" "}
                {evaluation.justifiedAlertLevel === "alto" ? "Risco / Padrão Suspeito" : "Monitoramento"}
              </p>
              <p>{evaluation.justifiedAlertText}</p>
              {evaluation.justifiedOccurrences.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {evaluation.justifiedOccurrences.slice(0, 8).map((occ) => (
                    <Badge
                      key={occ.date}
                      variant="outline"
                      className="text-[10px] bg-white/80 dark:bg-slate-900 border-amber-400 text-amber-900 dark:text-amber-200"
                    >
                      {formatDateBr(occ.date)} ({occ.dayOfWeek})
                      {occ.observation ? `: ${occ.observation.slice(0, 28)}` : ""}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Detalhamento dos 4 Pilares + Avaliação Opcional de Campo ───────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 4 Pilares Automáticos (Ponto & Disciplina) */}
        <Card className="lg:col-span-7 shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-primary" />
                  Composição da Nota (Ponto &amp; Disciplina)
                </CardTitle>
                <CardDescription className="text-xs">
                  Cálculo objetivo automático baseado no histórico de apontamentos
                </CardDescription>
              </div>
              <Badge variant="outline" className="font-bold text-xs">
                Nota Ponto: {formatNumBr(evaluation.autoScore)} / 10
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {evaluation.pillars.map((pillar) => (
              <div key={pillar.key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">
                    {pillar.label}{" "}
                    <span className="text-muted-foreground font-normal">
                      (Peso {pillar.weight}%)
                    </span>
                  </span>
                  <span className="font-bold text-foreground">
                    {formatNumBr(pillar.score)} / 10
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${getBarColor(pillar.score)}`}
                    style={{ width: `${Math.round(pillar.score * 10)}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">{pillar.detail}</p>
              </div>
            ))}

            {/* Diagnóstico Automático de RH */}
            <div className="mt-4 pt-4 border-t space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                <Sparkles className="h-4 w-4 text-primary" />
                Diagnóstico &amp; Recomendação Automática de RH
              </div>
              <p className="text-xs bg-muted/50 border rounded-lg p-2.5 text-foreground leading-relaxed">
                <strong>Recomendação:</strong> {evaluation.recommendation}
              </p>
              <ul className="space-y-1 text-xs text-muted-foreground pl-4 list-disc">
                {evaluation.insights.map((ins, i) => (
                  <li key={i}>{ins}</li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>

        {/* Avaliação Qualitativa de Campo (Opcional — Encarregado / RH) */}
        <Card className="lg:col-span-5 shadow-xs flex flex-col justify-between">
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Sliders className="h-4 w-4 text-primary" />
                  Avaliação de Campo (Opcional)
                </CardTitle>
                <CardDescription className="text-xs">
                  Combine o ponto com a visão do encarregado/engenheiro
                </CardDescription>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer bg-muted/60 px-2.5 py-1 rounded-md border">
                <input
                  type="checkbox"
                  checked={fieldEval.enabled}
                  onChange={(e) => updateFieldEval({ enabled: e.target.checked })}
                  className="h-3.5 w-3.5 rounded text-primary cursor-pointer"
                />
                <span>Ativar (40%)</span>
              </label>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 flex-1 flex flex-col justify-between">
            <div className={`space-y-3.5 transition-opacity ${fieldEval.enabled ? "opacity-100" : "opacity-50 pointer-events-none"}`}>
              {[
                { key: "productivity", label: "Produtividade / Rendimento na Obra" },
                { key: "quality", label: "Qualidade & Acabamento do Serviço" },
                { key: "safety", label: "Segurança & Uso Correto de EPI" },
                { key: "teamwork", label: "Trabalho em Equipe & Postura" },
              ].map((crit) => {
                const val = fieldEval[crit.key as keyof FieldEvaluation] as number;
                return (
                  <div key={crit.key} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium">{crit.label}</span>
                      <span className="font-bold text-primary">{formatNumBr(val)} / 10</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={0.5}
                      value={val}
                      onChange={(e) =>
                        updateFieldEval({ [crit.key]: parseFloat(e.target.value) } as Partial<FieldEvaluation>)
                      }
                      className="w-full accent-primary cursor-pointer h-2"
                    />
                  </div>
                );
              })}
            </div>

            <div className="space-y-1.5 pt-3 border-t">
              <Label htmlFor="managerNotes" className="text-xs font-semibold flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5 text-primary" />
                Parecer do RH / Encarregado (sai no PDF)
              </Label>
              <textarea
                id="managerNotes"
                rows={3}
                value={fieldEval.managerNotes}
                onChange={(e) => updateFieldEval({ managerNotes: e.target.value })}
                placeholder="Ex: Excelente comprometimento nas frentes de reboco. Alinhado em reunião para evitar atrasos às segundas-feiras..."
                className="w-full rounded-md border border-input bg-background p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ── Visualização do Calendário (Mês) ou Gráfico de Evolução Mensal ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {periodType === "month" ? (
          <Card className="lg:col-span-8 shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Calendar className="h-4 w-4 text-primary" />
                Mapa Diário de Frequência — {evaluation.periodLabel}
              </CardTitle>
              <CardDescription className="text-xs">
                Visão completa dia a dia do colaborador (incluindo sábado DSR quando houver)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-7 gap-1.5">
                {monthCalendar.map((cell) => {
                  let boxClass = cell.isWeekend
                    ? "bg-muted/50 border-border/50 text-muted-foreground"
                    : "bg-background border-border text-muted-foreground";
                  let shortLabel = "—";

                  if (cell.isDsrSat) {
                    boxClass = "bg-rose-100 border-rose-300 text-rose-800 dark:bg-rose-950/50 dark:border-rose-800 dark:text-rose-300";
                    shortLabel = "DSR";
                  } else if (cell.status === "presence") {
                    boxClass = "bg-emerald-100/80 border-emerald-300 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300";
                    shortLabel = "P";
                  } else if (cell.status === "absence") {
                    boxClass = "bg-red-100 border-red-300 text-red-800 dark:bg-red-950/40 dark:border-red-800 dark:text-red-300";
                    shortLabel = "F";
                  } else if (cell.status === "justified_absence") {
                    boxClass = "bg-amber-100 border-amber-300 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300";
                    shortLabel = "FJ";
                  } else if (cell.status === "half_presence") {
                    boxClass = "bg-orange-100 border-orange-300 text-orange-800 dark:bg-orange-950/40 dark:border-orange-800 dark:text-orange-300";
                    shortLabel = "M";
                  } else if (cell.status === "suspension") {
                    boxClass = "bg-slate-800 border-slate-900 text-white";
                    shortLabel = "S";
                  } else if (cell.status === "holiday") {
                    boxClass = "bg-sky-100 border-sky-300 text-sky-800 dark:bg-sky-950/40 dark:border-sky-800 dark:text-sky-300";
                    shortLabel = "FE";
                  }

                  return (
                    <div
                      key={cell.dateStr}
                      title={
                        cell.observation
                          ? `${formatDateBr(cell.dateStr)} (${cell.dowName}): ${shortLabel} — ${cell.observation}`
                          : `${formatDateBr(cell.dateStr)} (${cell.dowName}): ${shortLabel}`
                      }
                      className={`p-1.5 rounded-lg border text-center relative transition-transform hover:scale-[1.03] ${boxClass}`}
                    >
                      <div className="text-[10px] opacity-75 leading-none">
                        {String(cell.day).padStart(2, "0")} {cell.dowName}
                      </div>
                      <div className="text-xs font-extrabold mt-1">{shortLabel}</div>
                      {cell.observation && (
                        <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-blue-600" />
                      )}
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card className="lg:col-span-8 shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" />
                Evolução Mensal (Presenças x Faltas)
              </CardTitle>
              <CardDescription className="text-xs">
                Acompanhe a tendência de frequência do colaborador ao longo dos meses
              </CardDescription>
            </CardHeader>
            <CardContent className="h-[260px]">
              {evaluation.monthlyBreakdown.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                  Sem registros de ponto neste período.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={evaluation.monthlyBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="presences" name="Presenças" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="absences" name="Faltas" fill="#ef4444" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="justified" name="Justificadas" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        )}

        {/* Padrão de Faltas & Atestados por Dia da Semana + Atividades em Equipes */}
        <Card className="lg:col-span-4 shadow-xs flex flex-col justify-between">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-primary" />
              Rastreamento Semanal (Seg – Sex)
            </CardTitle>
            <CardDescription className="text-xs">
              Concentração de Faltas (F) e Atestados (FJ) por dia da semana
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-red-600">Faltas (F / Meias)</p>
              <div className="grid grid-cols-5 gap-1.5 text-center">
                {(["Seg", "Ter", "Qua", "Qui", "Sex"] as const).map((dayName) => {
                  const count = evaluation.weekdayAbsences[dayName] || 0;
                  const isHigh = count >= 2;
                  return (
                    <div
                      key={dayName}
                      className={`p-1.5 rounded-lg border ${
                        isHigh
                          ? "bg-red-50 border-red-300 text-red-700 dark:bg-red-950/30 dark:border-red-800"
                          : count > 0
                          ? "bg-orange-50 border-orange-200 text-orange-800 dark:bg-orange-950/20 dark:border-orange-800"
                          : "bg-muted/30 border-border text-muted-foreground"
                      }`}
                    >
                      <div className="text-[10px] font-semibold">{dayName}</div>
                      <div className="text-sm font-extrabold mt-0.5">
                        {count.toString().replace(".", ",")}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                Atestados / Justificadas (FJ)
              </p>
              <div className="grid grid-cols-5 gap-1.5 text-center">
                {(["Seg", "Ter", "Qua", "Qui", "Sex"] as const).map((dayName) => {
                  const count = evaluation.weekdayJustified[dayName] || 0;
                  const isMonFriAlert = (dayName === "Seg" || dayName === "Sex") && count >= 1;
                  return (
                    <div
                      key={dayName}
                      className={`p-1.5 rounded-lg border ${
                        count >= 2 || isMonFriAlert
                          ? "bg-amber-100 border-amber-400 text-amber-900 dark:bg-amber-950/40 dark:border-amber-700 dark:text-amber-300"
                          : count > 0
                          ? "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/20 dark:border-amber-800"
                          : "bg-muted/30 border-border text-muted-foreground"
                      }`}
                    >
                      <div className="text-[10px] font-semibold">{dayName}</div>
                      <div className="text-sm font-extrabold mt-0.5">{count}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            {(evaluation.absencesFull > 0 || evaluation.justifiedAbsences > 0) && (
              <div className="text-[11px] text-muted-foreground bg-muted/40 p-2.5 rounded-lg border space-y-1">
                {evaluation.absencesFull > 0 && (
                  <div>
                    <strong>Faltas em Seg/Sex:</strong>{" "}
                    <strong className={evaluation.monFriAbsenceRatio >= 65 ? "text-red-600" : "text-foreground"}>
                      {evaluation.monFriAbsenceRatio}%
                    </strong>{" "}
                    das faltas úteis.
                  </div>
                )}
                {evaluation.justifiedAbsences > 0 && (
                  <div>
                    <strong>Atestados em Seg/Sex:</strong>{" "}
                    <strong className={evaluation.monFriJustifiedRatio >= 60 ? "text-red-600" : "text-amber-700"}>
                      {evaluation.monFriJustifiedRatio}%
                    </strong>{" "}
                    dos atestados ({evaluation.avgJustifiedPerMonth.toFixed(1).replace(".", ",")}/mês).
                  </div>
                )}
              </div>
            )}

            {/* Resumo de Tarefas no módulo Equipes & Tarefas */}
            <div className="pt-3 border-t space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Briefcase className="h-3.5 w-3.5 text-primary" />
                  Participação em Equipes &amp; Tarefas
                </span>
                <Badge variant="secondary" className="text-[10px]">
                  {employeeTasksStats.total} alocação(ões)
                </Badge>
              </div>
              {employeeTasksStats.total === 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  Nenhuma tarefa registrada no módulo de Equipes neste período.
                </p>
              ) : (
                <div className="space-y-1">
                  <p className="text-[11px] text-muted-foreground">
                    <strong>{employeeTasksStats.completed}</strong> de{" "}
                    <strong>{employeeTasksStats.total}</strong> tarefas concluídas.
                  </p>
                  {employeeTasksStats.recentTasks.slice(0, 3).map((t) => (
                    <div
                      key={t.id}
                      className="text-[11px] p-1.5 rounded bg-muted/40 border truncate"
                      title={`${formatDateBr(t.date)} - ${t.task_description}`}
                    >
                      <span className="font-semibold">{formatDateBr(t.date)}:</span>{" "}
                      {t.task_description || t.name}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ── Histórico Detalhado de Faltas, DSR, Advertências e Observações ─── */}
      <Card className="shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-primary" />
                Histórico Detalhado de Faltas &amp; Ocorrências ({evaluation.occurrences.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Todas as faltas, meias presenças, justificadas, suspensões, descontos DSR e anotações do período
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {evaluation.occurrences.length === 0 ? (
            <div className="py-8 text-center rounded-lg border border-dashed bg-emerald-50/40 dark:bg-emerald-950/20 text-xs text-emerald-800 dark:text-emerald-300 space-y-1">
              <CheckCircle2 className="h-6 w-6 mx-auto text-emerald-600" />
              <p className="font-bold">Ficha Limpa no Período!</p>
              <p className="text-muted-foreground">
                Nenhuma falta, suspensão ou ocorrência negativa registrada para {selectedEmp.name}.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-muted/70 border-b text-muted-foreground font-semibold">
                    <th className="py-2.5 px-3 w-36">Data</th>
                    <th className="py-2.5 px-3 w-40">Status</th>
                    <th className="py-2.5 px-3 w-44">Marcadores</th>
                    <th className="py-2.5 px-3">Motivo / Observação Registrada</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {evaluation.occurrences.map((occ) => (
                    <tr key={occ.date} className="hover:bg-muted/30">
                      <td className="py-2.5 px-3 whitespace-nowrap font-semibold">
                        {formatDateBr(occ.date)}{" "}
                        <span className="text-muted-foreground font-normal">({occ.dayOfWeek})</span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <Badge
                          variant="outline"
                          className={
                            occ.status === "absence"
                              ? "bg-red-50 text-red-700 border-red-300"
                              : occ.status === "justified_absence"
                              ? "bg-amber-50 text-amber-800 border-amber-300"
                              : occ.status === "half_presence"
                              ? "bg-orange-50 text-orange-700 border-orange-300"
                              : occ.status === "suspension"
                              ? "bg-slate-900 text-white border-slate-900"
                              : "bg-emerald-50 text-emerald-700 border-emerald-300"
                          }
                        >
                          {occ.statusLabel} ({occ.statusShort})
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap gap-1">
                          {occ.isDsrTrigger && (
                            <Badge className="bg-rose-600 text-white text-[10px] py-0">DSR</Badge>
                          )}
                          {occ.isExcusedAbsence && (
                            <Badge className="bg-teal-600 text-white text-[10px] py-0">
                              Falta Avisada
                            </Badge>
                          )}
                          {occ.isWarning && (
                            <Badge className="bg-amber-500 text-white text-[10px] py-0">
                              Advertência
                            </Badge>
                          )}
                          {occ.isSuspension && (
                            <Badge className="bg-slate-800 text-white text-[10px] py-0">
                              Suspensão
                            </Badge>
                          )}
                          {occ.isLateOrEarly && (
                            <Badge variant="outline" className="text-[10px] py-0 border-orange-300 text-orange-700">
                              Horário
                            </Badge>
                          )}
                          {!occ.isDsrTrigger &&
                            !occ.isExcusedAbsence &&
                            !occ.isWarning &&
                            !occ.isSuspension &&
                            !occ.isLateOrEarly && (
                              <span className="text-muted-foreground">—</span>
                            )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-foreground">
                        {occ.observation ? (
                          <span>{occ.observation}</span>
                        ) : (
                          <span className="text-muted-foreground italic">
                            Sem observação informada
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
