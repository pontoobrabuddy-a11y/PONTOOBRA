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
  Trophy,
  Flame,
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
  const [activeMode, setActiveMode] = useState<"worst" | "best">("worst");
  const [isExpanded, setIsExpanded] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [radarSearch, setRadarSearch] = useState("");

  const rankings = useMemo(() => {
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
      .filter((x) => x.evalRes.totalRecordedDays > 0);

    // Menores notas (ordem crescente de nota)
    const sortedWorst = [...evaluated].sort((a, b) => {
      if (a.evalRes.finalScore !== b.evalRes.finalScore) {
        return a.evalRes.finalScore - b.evalRes.finalScore;
      }
      return b.evalRes.absencesTotal + b.evalRes.justifiedAbsences - (a.evalRes.absencesTotal + a.evalRes.justifiedAbsences);
    });

    const critical = sortedWorst.filter((x) => x.evalRes.finalScore < 6.0);
    const attention = sortedWorst.filter(
      (x) => x.evalRes.finalScore >= 6.0 && x.evalRes.finalScore < 7.5
    );

    // Melhores notas (ordem decrescente de nota, desempatando por mais presenças e maior sequência)
    const sortedBest = [...evaluated].sort((a, b) => {
      if (b.evalRes.finalScore !== a.evalRes.finalScore) {
        return b.evalRes.finalScore - a.evalRes.finalScore;
      }
      if (b.evalRes.totalPresencesWeighted !== a.evalRes.totalPresencesWeighted) {
        return b.evalRes.totalPresencesWeighted - a.evalRes.totalPresencesWeighted;
      }
      return b.evalRes.longestPresenceStreak - a.evalRes.longestPresenceStreak;
    });

    const excellent = sortedBest.filter((x) => x.evalRes.finalScore >= 9.0);

    return {
      sortedWorst,
      sortedBest,
      critical,
      attention,
      flagged: [...critical, ...attention],
      lowest5: sortedWorst.slice(0, 5),
      excellent,
    };
  }, [employees, attendance, monthStr, companyFilter]);

  const trimmedSearch = radarSearch.trim().toLowerCase();

  const listToDisplay = useMemo(() => {
    const sourceList = activeMode === "best" ? rankings.sortedBest : rankings.sortedWorst;

    if (trimmedSearch) {
      return sourceList.filter(
        ({ emp }) =>
          emp.name.toLowerCase().includes(trimmedSearch) ||
          emp.nickname?.toLowerCase().includes(trimmedSearch) ||
          emp.role?.toLowerCase().includes(trimmedSearch) ||
          String(emp.employee_number || "").includes(trimmedSearch)
      );
    }

    if (activeMode === "best") {
      const topPool = rankings.excellent.length > 0 ? rankings.excellent : rankings.sortedBest;
      return showAll ? topPool.slice(0, 20) : topPool.slice(0, 5);
    }

    return rankings.flagged.length > 0
      ? showAll
        ? rankings.flagged
        : rankings.flagged.slice(0, 5)
      : rankings.lowest5.slice(0, 3);
  }, [activeMode, trimmedSearch, rankings, showAll]);

  const criticalCount = rankings.critical.length;
  const attentionCount = rankings.attention.length;
  const excellentCount = rankings.excellent.length;

  const isBestTab = activeMode === "best";

  const cardThemeClass = isBestTab
    ? "border-emerald-300 bg-emerald-50/35 dark:border-emerald-900/70 dark:bg-emerald-950/15 shadow-xs"
    : criticalCount > 0
    ? "border-red-300 bg-red-50/35 dark:border-red-900/70 dark:bg-red-950/15 shadow-xs"
    : attentionCount > 0
    ? "border-amber-300 bg-amber-50/30 dark:border-amber-900/60 dark:bg-amber-950/10 shadow-xs"
    : "border-emerald-200 bg-emerald-50/20 dark:border-emerald-900/50 shadow-xs";

  return (
    <Card className={cardThemeClass}>
      <CardHeader className="py-3 px-4 space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div
              className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                isBestTab
                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"
                  : criticalCount > 0
                  ? "bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-400"
                  : attentionCount > 0
                  ? "bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-400"
                  : "bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400"
              }`}
            >
              {isBestTab ? (
                <Trophy className="h-4 w-4" />
              ) : criticalCount > 0 ? (
                <ShieldAlert className="h-4 w-4" />
              ) : attentionCount > 0 ? (
                <AlertTriangle className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
            </div>
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2 flex-wrap">
                <span>
                  {isBestTab
                    ? "Top Melhores Funcionários — Maiores Notas"
                    : "Radar de Desligamento — Menores Notas"}
                </span>
                <Badge variant="secondary" className="text-[10px] font-semibold">
                  Histórico Completo
                </Badge>
              </CardTitle>
              <CardDescription className="text-[11px]">
                {isBestTab
                  ? "Ranking dos colaboradores mais assíduos e disciplinados considerando todo o histórico"
                  : "Ranqueamento automático considerando todo o histórico de frequência, faltas, atestados e disciplina"}
              </CardDescription>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-end lg:self-center">
            {/* Alternador: Menores Notas (Demitir) vs Top Melhores */}
            <div className="flex items-center rounded-lg border bg-background p-0.5 gap-0.5">
              <button
                type="button"
                onClick={() => {
                  setActiveMode("worst");
                  setShowAll(false);
                  setIsExpanded(true);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                  !isBestTab
                    ? "bg-red-600 text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>Menores Notas</span>
                {(criticalCount > 0 || attentionCount > 0) && (
                  <span
                    className={`px-1.5 py-0 rounded-full text-[10px] font-bold ${
                      !isBestTab
                        ? "bg-white/20 text-white"
                        : "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
                    }`}
                  >
                    {criticalCount > 0 ? criticalCount : attentionCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveMode("best");
                  setShowAll(false);
                  setIsExpanded(true);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                  isBestTab
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Trophy className="h-3.5 w-3.5" />
                <span>Top Melhores</span>
                {excellentCount > 0 && (
                  <span
                    className={`px-1.5 py-0 rounded-full text-[10px] font-bold ${
                      isBestTab
                        ? "bg-white/20 text-white"
                        : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                    }`}
                  >
                    {excellentCount}
                  </span>
                )}
              </button>
            </div>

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
              {!trimmedSearch && !isBestTab && rankings.flagged.length === 0 && (
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium pb-1">
                  Nenhum funcionário está abaixo da nota 7,5 no histórico completo. Abaixo estão as 3 menores notas gerais para acompanhamento:
                </div>
              )}

              {listToDisplay.map(({ emp, evalRes }, index) => {
                const isDismissalSuggested = evalRes.finalScore < 6.0;
                const isAttention = evalRes.finalScore >= 6.0 && evalRes.finalScore < 7.5;
                const isExcellent = evalRes.finalScore >= 9.0;

                const medalLabel =
                  isBestTab && !trimmedSearch
                    ? index === 0
                      ? "🥇 1º"
                      : index === 1
                      ? "🥈 2º"
                      : index === 2
                      ? "🥉 3º"
                      : `#${index + 1}`
                    : null;

                const reasons: string[] = [];
                if (isBestTab) {
                  reasons.push(
                    `${evalRes.totalPresencesWeighted.toString().replace(".", ",")} presenças`
                  );
                  reasons.push(
                    `${evalRes.absencesTotal.toString().replace(".", ",")} falta(s)`
                  );
                  reasons.push(`${evalRes.justifiedAbsences} atestado(s)`);
                  if (evalRes.longestPresenceStreak > 0) {
                    reasons.push(`Sequência máx: ${evalRes.longestPresenceStreak}d`);
                  }
                } else {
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
                }

                return (
                  <div
                    key={emp.id}
                    className={`flex flex-col md:flex-row md:items-center justify-between gap-2.5 p-2.5 rounded-lg border bg-background transition-colors ${
                      isBestTab && isExcellent
                        ? "border-emerald-300 dark:border-emerald-900"
                        : isDismissalSuggested
                        ? "border-red-300 dark:border-red-900"
                        : isAttention
                        ? "border-amber-200 dark:border-amber-900/70"
                        : "border-border"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {/* Rank Medal (Top Melhores) */}
                      {medalLabel && (
                        <div className="w-10 text-center font-extrabold text-xs shrink-0 text-emerald-700 dark:text-emerald-400">
                          {medalLabel}
                        </div>
                      )}

                      {/* Score Pill */}
                      <div
                        className={`w-12 h-11 rounded-lg flex flex-col items-center justify-center shrink-0 font-extrabold border ${
                          isExcellent
                            ? "bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : isDismissalSuggested
                            ? "bg-red-100 text-red-700 border-red-300 dark:bg-red-950/60 dark:text-red-300"
                            : isAttention
                            ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300"
                            : "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300"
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

                      {/* Info & Objective Highlights */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-xs text-foreground truncate">
                            {emp.name}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {emp.role || "Sem cargo"}
                          </span>
                          {isExcellent ? (
                            <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-[10px] py-0 px-1.5">
                              🏆 Destaque / Excelente
                            </Badge>
                          ) : isDismissalSuggested ? (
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
                          ) : (
                            <Badge
                              variant="outline"
                              className="bg-blue-50 text-blue-700 border-blue-200 text-[10px] py-0 px-1.5"
                            >
                              ✅ Bom Desempenho
                            </Badge>
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate mt-0.5 flex items-center gap-1 flex-wrap">
                          <span>
                            Assiduidade:{" "}
                            <strong
                              className={
                                evalRes.attendanceRate >= 95
                                  ? "text-emerald-600"
                                  : evalRes.attendanceRate < 80
                                  ? "text-red-600"
                                  : "text-foreground"
                              }
                            >
                              {evalRes.attendanceRate.toFixed(1).replace(".", ",")}%
                            </strong>
                          </span>
                          {reasons.length > 0 && <span>• {reasons.join(" • ")}</span>}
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

                      {!isBestTab && (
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
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Botão Ver Todos / Mostrar Menos */}
              {!trimmedSearch && !isBestTab && rankings.flagged.length > 5 && (
                <div className="text-center pt-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAll(!showAll)}
                    className="h-7 text-xs text-primary"
                  >
                    {showAll
                      ? "Mostrar menos"
                      : `Ver todos os ${rankings.flagged.length} funcionários com nota baixa`}
                  </Button>
                </div>
              )}

              {!trimmedSearch && isBestTab && (rankings.excellent.length > 5 || rankings.sortedBest.length > 5) && (
                <div className="text-center pt-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAll(!showAll)}
                    className="h-7 text-xs text-emerald-700 dark:text-emerald-400"
                  >
                    {showAll
                      ? "Mostrar apenas Top 5"
                      : `Ver Top ${Math.min(20, rankings.excellent.length > 5 ? rankings.excellent.length : rankings.sortedBest.length)} melhores funcionários`}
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
