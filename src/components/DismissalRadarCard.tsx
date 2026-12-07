"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useStore } from "@/store/useStore";
import { evaluateEmployee } from "@/lib/employeeEvaluation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle,
  UserX,
  Award,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  CheckCircle2,
  User,
  Search,
  X,
} from "lucide-react";

interface DismissalRadarCardProps {
  monthStr: string;
  companyFilter: "TODOS" | "BUDDY" | "CASANA";
  onOpenReport: (empId: string) => void;
}

export function DismissalRadarCard({
  monthStr,
  companyFilter,
  onOpenReport,
}: DismissalRadarCardProps) {
  const { employees, attendance } = useStore();
  const [isExpanded, setIsExpanded] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [radarSearch, setRadarSearch] = useState("");

  const rankedLowPerformers = useMemo(() => {
    const active = employees.filter((e) => {
      if (e.status !== "ativo") return false;
      if (companyFilter !== "TODOS" && e.pagador !== companyFilter) return false;
      return true;
    });

    const evaluated = active
      .map((emp) => {
        const evalRes = evaluateEmployee(emp, attendance, "all", monthStr);
        return { emp, evalRes };
      })
      // Consider only employees who actually have recorded attendance in their history
      .filter((x) => x.evalRes.totalRecordedDays > 0)
      .sort((a, b) => a.evalRes.finalScore - b.evalRes.finalScore);

    // Primary candidates: score < 7.5 (Critical < 6.0 = Sugestão Demitir; Regular 6.0-7.4 = Atenção)
    const critical = evaluated.filter((x) => x.evalRes.finalScore < 6.0);
    const attention = evaluated.filter(
      (x) => x.evalRes.finalScore >= 6.0 && x.evalRes.finalScore < 7.5
    );

    return {
      allEvaluated: evaluated,
      critical,
      attention,
      flagged: [...critical, ...attention],
      lowest5: evaluated.slice(0, 5),
    };
  }, [employees, attendance, monthStr, companyFilter]);

  const trimmedSearch = radarSearch.trim().toLowerCase();

  const listToDisplay = useMemo(() => {
    if (trimmedSearch) {
      return rankedLowPerformers.allEvaluated.filter(
        ({ emp }) =>
          emp.name.toLowerCase().includes(trimmedSearch) ||
          emp.nickname?.toLowerCase().includes(trimmedSearch) ||
          emp.role?.toLowerCase().includes(trimmedSearch) ||
          String(emp.employee_number || "").includes(trimmedSearch)
      );
    }
    return rankedLowPerformers.flagged.length > 0
      ? showAll
        ? rankedLowPerformers.flagged
        : rankedLowPerformers.flagged.slice(0, 5)
      : rankedLowPerformers.lowest5.slice(0, 3);
  }, [trimmedSearch, rankedLowPerformers, showAll]);

  const criticalCount = rankedLowPerformers.critical.length;
  const attentionCount = rankedLowPerformers.attention.length;

  return (
    <Card
      className={
        criticalCount > 0
          ? "border-red-300 bg-red-50/35 dark:border-red-900/70 dark:bg-red-950/15 shadow-xs"
          : attentionCount > 0
          ? "border-amber-300 bg-amber-50/30 dark:border-amber-900/60 dark:bg-amber-950/10 shadow-xs"
          : "border-emerald-200 bg-emerald-50/20 dark:border-emerald-900/50 shadow-xs"
      }
    >
      <CardHeader className="py-3 px-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                criticalCount > 0
                  ? "bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-400"
                  : attentionCount > 0
                  ? "bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-400"
                  : "bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400"
              }`}
            >
              {criticalCount > 0 ? (
                <ShieldAlert className="h-4 w-4" />
              ) : attentionCount > 0 ? (
                <AlertTriangle className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
            </div>
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2 flex-wrap">
                <span>Radar de Desligamento — Menores Notas</span>
                {criticalCount > 0 && (
                  <Badge className="bg-red-600 hover:bg-red-600 text-white text-[10px] py-0 px-2">
                    {criticalCount} sugestão(ões) de demissão (&lt; 6,0)
                  </Badge>
                )}
                {attentionCount > 0 && (
                  <Badge
                    variant="outline"
                    className="bg-amber-100 text-amber-800 border-amber-300 text-[10px] py-0 px-2"
                  >
                    {attentionCount} em atenção (6,0–7,4)
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="text-[11px]">
                Ranqueamento automático considerando <strong>todo o histórico</strong> de frequência, faltas, atestados e disciplina
              </CardDescription>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center">
            <Badge variant="secondary" className="text-[10px] font-semibold">
              Histórico Completo
            </Badge>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsExpanded(!isExpanded)}
              className="h-7 px-2 text-xs text-muted-foreground"
            >
              {isExpanded ? (
                <>
                  Ocultar <ChevronUp className="h-3.5 w-3.5 ml-1" />
                </>
              ) : (
                <>
                  Abrir <ChevronDown className="h-3.5 w-3.5 ml-1" />
                </>
              )}
            </Button>
          </div>
        </div>
      </CardHeader>

      {isExpanded && (
        <CardContent className="pt-0 pb-3 px-4 space-y-2.5">
          {/* Buscador rápido no Radar */}
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={radarSearch}
              onChange={(e) => setRadarSearch(e.target.value)}
              placeholder="Procurar funcionário no radar (nome, apelido, cargo ou nº)..."
              className="pl-8 pr-8 h-8 text-xs bg-background"
            />
            {radarSearch && (
              <button
                type="button"
                onClick={() => setRadarSearch("")}
                className="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground cursor-pointer"
                title="Limpar busca"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {listToDisplay.length === 0 ? (
            <div className="text-xs text-muted-foreground py-3 text-center">
              {trimmedSearch
                ? `Nenhum funcionário encontrado para "${radarSearch}".`
                : "Nenhum funcionário com apontamentos registrados para ranquear."}
            </div>
          ) : (
            <div className="space-y-2">
              {!trimmedSearch && rankedLowPerformers.flagged.length === 0 && (
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium pb-1">
                  Nenhum funcionário está abaixo da nota 7,5 no histórico completo. Abaixo estão as 3 menores notas gerais para acompanhamento:
                </div>
              )}

              {listToDisplay.map(({ emp, evalRes }) => {
                const isDismissalSuggested = evalRes.finalScore < 6.0;
                const isAttention = evalRes.finalScore >= 6.0 && evalRes.finalScore < 7.5;

                const reasons: string[] = [];
                if (evalRes.absencesUnexcused > 0)
                  reasons.push(`${evalRes.absencesUnexcused} falta(s) s/ aviso`);
                if (evalRes.absencesExcused > 0)
                  reasons.push(`${evalRes.absencesExcused} avisada(s)`);
                if (evalRes.justifiedAbsences > 0)
                  reasons.push(
                    `${evalRes.justifiedAbsences} atestado(s)${
                      evalRes.monFriJustifiedRatio >= 60 ? ` (${evalRes.monFriJustifiedRatio}% Seg/Sex)` : ""
                    }`
                  );
                if (evalRes.suspensions > 0) reasons.push(`${evalRes.suspensions} susp.`);
                if (evalRes.warningsCount > 0) reasons.push(`${evalRes.warningsCount} adv.`);
                if (evalRes.dsrCount > 0) reasons.push(`${evalRes.dsrCount} DSR`);

                return (
                  <div
                    key={emp.id}
                    className={`flex flex-col md:flex-row md:items-center justify-between gap-2.5 p-2.5 rounded-lg border bg-background transition-colors ${
                      isDismissalSuggested
                        ? "border-red-300 dark:border-red-900"
                        : isAttention
                        ? "border-amber-200 dark:border-amber-900/70"
                        : "border-border"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {/* Score Pill */}
                      <div
                        className={`w-12 h-11 rounded-lg flex flex-col items-center justify-center shrink-0 font-extrabold border ${
                          isDismissalSuggested
                            ? "bg-red-100 text-red-700 border-red-300 dark:bg-red-950/60 dark:text-red-300"
                            : isAttention
                            ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300"
                            : "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        <span className="text-sm leading-none">
                          {evalRes.finalScore.toFixed(1).replace(".", ",")}
                        </span>
                        <span className="text-[9px] font-bold opacity-80 mt-0.5">
                          Nota {evalRes.grade}
                        </span>
                      </div>

                      {/* Avatar */}
                      <div className="size-8 rounded-full border bg-muted flex items-center justify-center overflow-hidden shrink-0 hidden sm:flex">
                        {emp.photo_url ? (
                          <img src={emp.photo_url} alt={emp.name} className="size-full object-cover" />
                        ) : (
                          <User className="size-4 text-muted-foreground" />
                        )}
                      </div>

                      {/* Info & Objective Reason */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-xs text-foreground truncate">
                            {emp.name}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {emp.role || "Sem cargo"}
                          </span>
                          {isDismissalSuggested ? (
                            <Badge className="bg-red-600 hover:bg-red-600 text-white text-[10px] py-0 px-1.5">
                              🚨 Sugestão: Demitir
                            </Badge>
                          ) : isAttention ? (
                            <Badge
                              variant="outline"
                              className="bg-amber-50 text-amber-800 border-amber-300 text-[10px] py-0 px-1.5"
                            >
                              ⚠️ Atenção / Alerta
                            </Badge>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                          Assiduidade:{" "}
                          <strong className={evalRes.attendanceRate < 80 ? "text-red-600" : "text-foreground"}>
                            {evalRes.attendanceRate.toFixed(1).replace(".", ",")}%
                          </strong>
                          {reasons.length > 0 && (
                            <span> • {reasons.join(" • ")}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Quick Actions */}
                    <div className="flex items-center gap-1.5 shrink-0 self-end md:self-center">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onOpenReport(emp.id)}
                        className="h-7 px-2.5 text-[11px] gap-1"
                      >
                        <Award className="h-3 w-3 text-primary" />
                        Ver Relatório
                      </Button>

                      <Link
                        href={`/funcionarios?fireEmpId=${emp.id}`}
                        className={`inline-flex items-center justify-center gap-1 h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors ${
                          isDismissalSuggested
                            ? "bg-red-600 hover:bg-red-700 text-white shadow-xs"
                            : "border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950/30"
                        }`}
                        title={`Abrir tela de desligamento para ${emp.name}`}
                      >
                        <UserX className="h-3 w-3" />
                        Demitir
                      </Link>
                    </div>
                  </div>
                );
              })}

              {!trimmedSearch && rankedLowPerformers.flagged.length > 5 && (
                <div className="text-center pt-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAll(!showAll)}
                    className="h-7 text-xs text-primary"
                  >
                    {showAll
                      ? "Mostrar menos"
                      : `Ver todos os ${rankedLowPerformers.flagged.length} funcionários com nota baixa`}
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
