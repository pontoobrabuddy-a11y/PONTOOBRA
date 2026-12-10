"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useStore, parseAttendanceObservation } from "@/store/useStore";
import { useDailyTeams, DailyTeam, formatShortCommandName } from "@/store/useDailyTeams";
import {
  RdoTempPhoto,
  compressPhotoFile,
  saveRdoTempPhoto,
  getRdoTempPhotosForDate,
  updateRdoTempPhotoCaption,
  deleteRdoTempPhoto,
  clearRdoTempPhotosForDate,
} from "@/lib/rdoPhotoStore";
import {
  generateAndDownloadRdoPdf,
  WeatherOption,
  RdoTeamSection,
  RdoAbsentEmployee,
} from "@/lib/rdoPdfGenerator";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Camera,
  ImagePlus,
  FileDown,
  Trash2,
  Sun,
  Cloud,
  CloudRain,
  CheckCircle2,
  Clock,
  MapPin,
  Users,
  GitFork,
  Search,
  Eye,
  EyeOff,
  X,
  HardHat,
  Sparkles,
  Loader2,
  Building2,
  MessageSquare,
  UserCheck,
  UserX,
  ChevronDown,
  ChevronRight,
} from "lucide-react";

const QUICK_CAPTIONS = [
  "Em execução",
  "Concluído",
  "Antes do serviço",
  "Aguardando material",
  "Frente liberada",
];

const STATUS_LABELS: Record<string, string> = {
  pendente: "Pendente",
  em_andamento: "Em Andamento",
  concluida: "Concluída",
};

const getLocalDateString = (offsetDays = 0): string => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().split("T")[0];
};

const formatDateBr = (iso: string): string => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};

const formatWeekdayBr = (iso: string): string => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("pt-BR", { weekday: "long" });
};

const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
};

const getNowTimeHHMM = (): string => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
};

const GENERAL_KEY = "__geral_obra__";
const NO_BLOCK_LABEL = "Outras Frentes / Sem Bloco Definido";

function extractTeamBlock(location?: string | null, task?: string | null): string {
  const loc = (location || "").trim();
  const locMatch = loc.match(/\bbloco\s*([a-z0-9]+)/i);
  if (locMatch) {
    return `Bloco ${locMatch[1].toUpperCase()}`;
  }
  const tsk = (task || "").trim();
  const tskMatch = tsk.match(/\bbloco\s*([a-z0-9]+)/i);
  if (tskMatch) {
    return `Bloco ${tskMatch[1].toUpperCase()}`;
  }
  return "";
}

function getBlockSortRank(blockName: string): number {
  const upper = blockName.trim().toUpperCase();
  if (upper === "BLOCO A") return 0;
  if (upper === "BLOCO B") return 1;
  if (upper.startsWith("BLOCO ")) return 2;
  if (upper === "REGISTROS GERAIS DA OBRA") return 100;
  return 99;
}

function compareBlockNames(a: string, b: string): number {
  const rankA = getBlockSortRank(a);
  const rankB = getBlockSortRank(b);
  if (rankA !== rankB) return rankA - rankB;
  return a.localeCompare(b, "pt-BR");
}

export default function RdoPage() {
  const { employees, attendance } = useStore();
  const { teams, isLoading, inheritedFromDate, fetchTeamsForDate, updateTeam } = useDailyTeams();

  const [date, setDate] = useState<string>(() => getLocalDateString(0));
  const [photos, setPhotos] = useState<RdoTempPhoto[]>([]);
  const [isProcessingPhotoFor, setIsProcessingPhotoFor] = useState<string | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // RDO header fields (lightweight localStorage persistence for same-day continuity)
  const [weatherMorning, setWeatherMorning] = useState<WeatherOption>("sol");
  const [weatherAfternoon, setWeatherAfternoon] = useState<WeatherOption>("sol");
  const [reporterName, setReporterName] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("ponto_rdo_reporter_name") || "";
    }
    return "";
  });
  const [worksiteName, setWorksiteName] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("ponto_rdo_worksite_name") || "Buddy & Genecy Construtora LTDA";
    }
    return "Buddy & Genecy Construtora LTDA";
  });
  const [generalNotes, setGeneralNotes] = useState("");
  const [taskOverrides, setTaskOverrides] = useState<Record<string, string>>({});

  // UI Filters & Options
  const [searchTerm, setSearchTerm] = useState("");
  const [filterMode, setFilterMode] = useState<"todas" | "pendentes" | "fotografadas">("todas");
  const [groupMode, setGroupMode] = useState<"bloco" | "encarregado" | "lista">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("ponto_rdo_group_mode");
      if (saved === "bloco" || saved === "encarregado" || saved === "lista") return saved;
    }
    return "bloco";
  });
  const [pdfOrderMode, setPdfOrderMode] = useState<"bloco" | "encarregado">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("ponto_rdo_pdf_order_mode");
      if (saved === "bloco" || saved === "encarregado") return saved;
    }
    return "bloco";
  });
  const [selectedBlock, setSelectedBlock] = useState<string>("TODOS");
  const [selectedSupervisor, setSelectedSupervisor] = useState<string>("TODOS");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [showAbsencesList, setShowAbsencesList] = useState<boolean>(true);
  const [showHiddenTeams, setShowHiddenTeams] = useState(false);
  const [includeTeamsWithoutPhotos, setIncludeTeamsWithoutPhotos] = useState(true);
  const [autoClearAfterDownload, setAutoClearAfterDownload] = useState(true);
  const [zoomedPhoto, setZoomedPhoto] = useState<RdoTempPhoto | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const changeGroupMode = (mode: "bloco" | "encarregado" | "lista") => {
    setGroupMode(mode);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("ponto_rdo_group_mode", mode);
      } catch {}
    }
  };

  const changePdfOrderMode = (mode: "bloco" | "encarregado") => {
    setPdfOrderMode(mode);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("ponto_rdo_pdf_order_mode", mode);
      } catch {}
    }
  };

  const toggleGroupCollapse = (grpKey: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [grpKey]: !prev[grpKey] }));
  };

  // Load fixed/daily teams and temporary IndexedDB photos for selected date
  useEffect(() => {
    fetchTeamsForDate(date);
    getRdoTempPhotosForDate(date).then((loaded) => setPhotos(loaded));

    if (typeof window !== "undefined") {
      try {
        const metaRaw = localStorage.getItem(`ponto_rdo_meta_${date}`);
        if (metaRaw) {
          const parsed = JSON.parse(metaRaw);
          setWeatherMorning(parsed.weatherMorning || "sol");
          setWeatherAfternoon(parsed.weatherAfternoon || "sol");
          setGeneralNotes(parsed.generalNotes || "");
          setTaskOverrides(parsed.taskOverrides || {});
        } else {
          setWeatherMorning("sol");
          setWeatherAfternoon("sol");
          setGeneralNotes("");
          setTaskOverrides({});
        }
      } catch {}
    }
  }, [date, fetchTeamsForDate]);

  // Persist lightweight RDO metadata locally per day
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(
        `ponto_rdo_meta_${date}`,
        JSON.stringify({ weatherMorning, weatherAfternoon, generalNotes, taskOverrides })
      );
    } catch {}
  }, [date, weatherMorning, weatherAfternoon, generalNotes, taskOverrides]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem("ponto_rdo_reporter_name", reporterName);
      localStorage.setItem("ponto_rdo_worksite_name", worksiteName);
    } catch {}
  }, [reporterName, worksiteName]);

  // Automatic Manpower summary from Controle de Diárias for selected date
  const manpower = useMemo(() => {
    const activeEmps = employees.filter((e) => {
      if (e.status === "inativo") return false;
      if (e.admission_date && e.admission_date.slice(0, 10) > date) return false;
      return true;
    });

    const dayAtt = attendance[date] || {};
    let present = 0;
    let halfPresence = 0;
    let absent = 0;
    let justified = 0;
    let suspended = 0;

    activeEmps.forEach((emp) => {
      const rec = dayAtt[emp.id];
      const st = typeof rec === "string" ? rec : rec?.status;
      if (st === "presence") present++;
      else if (st === "half_presence") halfPresence++;
      else if (st === "absence") absent++;
      else if (st === "justified_absence") justified++;
      else if (st === "suspension") suspended++;
    });

    return {
      totalActive: activeEmps.length,
      present,
      halfPresence,
      absent,
      justified,
      suspended,
    };
  }, [employees, attendance, date]);

  // Automatic list of absent employees on selected date (Falta, Atestado/Justificada, Suspensão)
  const absentEmployees = useMemo<RdoAbsentEmployee[]>(() => {
    const activeEmps = employees.filter((e) => {
      if (e.status === "inativo") return false;
      if (e.admission_date && e.admission_date.slice(0, 10) > date) return false;
      return true;
    });

    const empTeamMap = new Map<string, string>();
    teams.forEach((t) => {
      t.employee_ids.forEach((id) => {
        if (!empTeamMap.has(id)) empTeamMap.set(id, t.name);
      });
    });

    const dayAtt = attendance[date] || {};
    const list: RdoAbsentEmployee[] = [];

    activeEmps.forEach((emp) => {
      const rec = dayAtt[emp.id];
      const st = typeof rec === "string" ? rec : rec?.status;
      if (st !== "absence" && st !== "justified_absence" && st !== "suspension") return;

      const rawObs = typeof rec === "string" ? undefined : rec?.observation;
      const parsedObs = parseAttendanceObservation(rawObs);

      const typeLabel =
        st === "absence"
          ? "Falta"
          : st === "justified_absence"
            ? "Atestado / Justif."
            : "Suspensão";

      list.push({
        name: emp.nickname ? `${emp.name} (${emp.nickname})` : emp.name,
        role: emp.role || "-",
        teamName: empTeamMap.get(emp.id),
        type: st,
        typeLabel,
        observation: parsedObs.observation,
      });
    });

    const priority: Record<RdoAbsentEmployee["type"], number> = {
      absence: 0,
      justified_absence: 1,
      suspension: 2,
    };

    return list.sort((a, b) => {
      const diff = priority[a.type] - priority[b.type];
      return diff !== 0 ? diff : a.name.localeCompare(b.name, "pt-BR");
    });
  }, [employees, attendance, date, teams]);

  // Group photos by teamKey (we key by normalized team name + fallback ID so photos remain attached even if a fixed team gets materialized!)
  const getTeamPhotoKey = (team: DailyTeam) => `team_${team.name.trim().toLowerCase()}`;

  const photosByKey = useMemo(() => {
    const map: Record<string, RdoTempPhoto[]> = {};
    photos.forEach((p) => {
      if (!map[p.teamKey]) map[p.teamKey] = [];
      map[p.teamKey].push(p);
    });
    return map;
  }, [photos]);

  const visibleTeams = useMemo(() => {
    return teams.filter((t) => (showHiddenTeams ? true : !t.is_hidden));
  }, [teams, showHiddenTeams]);

  const hiddenCount = useMemo(() => teams.filter((t) => t.is_hidden).length, [teams]);

  const photographedTeamsCount = useMemo(() => {
    return visibleTeams.filter((t) => (photosByKey[getTeamPhotoKey(t)]?.length || 0) > 0).length;
  }, [visibleTeams, photosByKey]);

  const totalPhotosCount = photos.length;
  const totalBytes = useMemo(() => photos.reduce((acc, p) => acc + (p.sizeBytes || 0), 0), [photos]);

  const availableBlocks = useMemo(() => {
    const counts = new Map<string, number>();
    let withoutBlock = 0;
    visibleTeams.forEach((t) => {
      const blk = extractTeamBlock(t.location, taskOverrides[t.id] ?? t.task_description);
      if (blk) {
        counts.set(blk, (counts.get(blk) || 0) + 1);
      } else {
        withoutBlock++;
      }
    });
    const list = Array.from(counts.entries())
      .sort((a, b) => compareBlockNames(a[0], b[0]))
      .map(([name, count]) => ({ name, count }));
    return { list, withoutBlock };
  }, [visibleTeams, taskOverrides]);

  const availableSupervisors = useMemo(() => {
    const counts = new Map<string, number>();
    let withoutSupervisor = 0;
    visibleTeams.forEach((t) => {
      const sup = formatShortCommandName(t.supervisor_name);
      if (sup) {
        counts.set(sup, (counts.get(sup) || 0) + 1);
      } else {
        withoutSupervisor++;
      }
    });
    const list = Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0], "pt-BR"))
      .map(([name, count]) => ({ name, count }));
    return { list, withoutSupervisor };
  }, [visibleTeams]);

  const filteredTeams = useMemo(() => {
    return visibleTeams.filter((team) => {
      const count = photosByKey[getTeamPhotoKey(team)]?.length || 0;
      if (filterMode === "pendentes" && count > 0) return false;
      if (filterMode === "fotografadas" && count === 0) return false;

      if (selectedBlock !== "TODOS") {
        const blk = extractTeamBlock(team.location, taskOverrides[team.id] ?? team.task_description);
        if (selectedBlock === "__SEM_BLOCO__") {
          if (blk !== "") return false;
        } else if (blk !== selectedBlock) {
          return false;
        }
      }

      if (selectedSupervisor !== "TODOS") {
        const sup = formatShortCommandName(team.supervisor_name);
        if (selectedSupervisor === "__SEM_ENCARREGADO__") {
          if (sup !== "") return false;
        } else if (sup !== selectedSupervisor) {
          return false;
        }
      }

      if (!searchTerm.trim()) return true;
      const q = searchTerm.toLowerCase();
      if (team.name.toLowerCase().includes(q)) return true;
      if ((taskOverrides[team.id] ?? team.task_description).toLowerCase().includes(q)) return true;
      if (team.location?.toLowerCase().includes(q)) return true;
      if (team.supervisor_name?.toLowerCase().includes(q)) return true;
      if (formatShortCommandName(team.supervisor_name).toLowerCase().includes(q)) return true;
      if (formatShortCommandName(team.engineer_name).toLowerCase().includes(q)) return true;

      return team.employee_ids.some((id) => {
        const emp = employees.find((e) => e.id === id);
        return emp?.name.toLowerCase().includes(q) || emp?.nickname?.toLowerCase().includes(q);
      });
    });
  }, [visibleTeams, photosByKey, filterMode, selectedBlock, selectedSupervisor, searchTerm, taskOverrides, employees]);

  const groupedByBlock = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        blockName: string;
        hasBlock: boolean;
        teams: DailyTeam[];
        photographedCount: number;
        totalPhotos: number;
      }
    >();

    filteredTeams.forEach((team) => {
      const blk = extractTeamBlock(team.location, taskOverrides[team.id] ?? team.task_description);
      const hasBlock = Boolean(blk);
      const key = hasBlock ? blk : "__SEM_BLOCO__";
      const label = hasBlock ? blk : NO_BLOCK_LABEL;

      if (!map.has(key)) {
        map.set(key, {
          key,
          blockName: label,
          hasBlock,
          teams: [],
          photographedCount: 0,
          totalPhotos: 0,
        });
      }

      const grp = map.get(key)!;
      grp.teams.push(team);

      const photoCount = photosByKey[getTeamPhotoKey(team)]?.length || 0;
      if (photoCount > 0) {
        grp.photographedCount++;
        grp.totalPhotos += photoCount;
      }
    });

    return Array.from(map.values()).sort((a, b) => compareBlockNames(a.blockName, b.blockName));
  }, [filteredTeams, photosByKey, taskOverrides]);

  const groupedBySupervisor = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        supervisorName: string;
        hasSupervisor: boolean;
        engineers: string[];
        teams: DailyTeam[];
        photographedCount: number;
        totalPhotos: number;
      }
    >();

    filteredTeams.forEach((team) => {
      const supRaw = formatShortCommandName(team.supervisor_name);
      const hasSupervisor = Boolean(supRaw);
      const key = hasSupervisor ? supRaw : "__SEM_ENCARREGADO__";
      const label = hasSupervisor ? supRaw : "Sem Encarregado Definido";

      if (!map.has(key)) {
        map.set(key, {
          key,
          supervisorName: label,
          hasSupervisor,
          engineers: [],
          teams: [],
          photographedCount: 0,
          totalPhotos: 0,
        });
      }

      const grp = map.get(key)!;
      grp.teams.push(team);

      const eng = formatShortCommandName(team.engineer_name);
      if (eng && !grp.engineers.includes(eng)) {
        grp.engineers.push(eng);
      }

      const photoCount = photosByKey[getTeamPhotoKey(team)]?.length || 0;
      if (photoCount > 0) {
        grp.photographedCount++;
        grp.totalPhotos += photoCount;
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      if (a.hasSupervisor && !b.hasSupervisor) return -1;
      if (!a.hasSupervisor && b.hasSupervisor) return 1;
      return a.supervisorName.localeCompare(b.supervisorName, "pt-BR");
    });
  }, [filteredTeams, photosByKey]);

  const progressPct =
    visibleTeams.length > 0 ? Math.round((photographedTeamsCount / visibleTeams.length) * 100) : 0;

  // Handle taking / uploading 1 or multiple photos for a team or general area
  const handleAddPhotos = async (teamKey: string, fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsProcessingPhotoFor(teamKey);
    const newPhotos: RdoTempPhoto[] = [];

    try {
      const files = Array.from(fileList);
      for (const file of files) {
        if (!file.type.startsWith("image/")) continue;
        const compressed = await compressPhotoFile(file, 1280, 0.76);
        const photoObj: RdoTempPhoto = {
          id:
            typeof crypto !== "undefined" && crypto.randomUUID
              ? crypto.randomUUID()
              : `ph_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          date,
          teamKey,
          dataUrl: compressed.dataUrl,
          width: compressed.width,
          height: compressed.height,
          sizeBytes: compressed.sizeBytes,
          capturedAt: getNowTimeHHMM(),
          caption: "",
          createdAt: Date.now() + newPhotos.length,
        };
        await saveRdoTempPhoto(photoObj);
        newPhotos.push(photoObj);
      }

      if (newPhotos.length > 0) {
        setPhotos((prev) => [...prev, ...newPhotos]);
      }
    } catch (err) {
      console.error("Erro ao processar foto:", err);
      alert("Não foi possível processar uma das fotos selecionadas. Tente novamente.");
    } finally {
      setIsProcessingPhotoFor(null);
    }
  };

  const handleUpdateCaption = async (photoId: string, caption: string) => {
    setPhotos((prev) => prev.map((p) => (p.id === photoId ? { ...p, caption } : p)));
    await updateRdoTempPhotoCaption(photoId, caption);
  };

  const handleDeletePhoto = async (photoId: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== photoId));
    if (zoomedPhoto?.id === photoId) setZoomedPhoto(null);
    await deleteRdoTempPhoto(photoId);
  };

  const handleClearAllPhotos = async () => {
    if (photos.length === 0) return;
    if (!confirm(`Deseja apagar todas as ${photos.length} foto(s) temporária(s) de ${formatDateBr(date)}?`)) {
      return;
    }
    await clearRdoTempPhotosForDate(date);
    setPhotos([]);
    setSuccessBanner("Todas as fotos temporárias do aparelho foram removidas.");
    setTimeout(() => setSuccessBanner(null), 4000);
  };

  // Optional: Save edited task or quick block directly to the team so it stays updated
  const handleSaveTaskOverrideToTeam = async (team: DailyTeam, newTask: string) => {
    if (newTask.trim() !== (team.task_description || "").trim()) {
      await updateTeam(team.id, { task_description: newTask.trim() });
    }
  };

  const handleQuickAssignBlock = async (team: DailyTeam, blockLabel: string) => {
    const currentBlock = extractTeamBlock(team.location, taskOverrides[team.id] ?? team.task_description);
    if (currentBlock === blockLabel && (team.location || "").trim() === blockLabel) return;
    await updateTeam(team.id, { location: blockLabel });
  };

  // Main Action: BAIXAR RELATÓRIO DE HOJE (PDF) & Auto-Clear Temporary Photos
  const handleDownloadRdoPdf = async () => {
    const sections: RdoTeamSection[] = [];

    const orderedTeams = [...visibleTeams].sort((a, b) => {
      const photosA = (photosByKey[getTeamPhotoKey(a)] || []).length;
      const photosB = (photosByKey[getTeamPhotoKey(b)] || []).length;

      if (pdfOrderMode === "bloco") {
        const blkA = extractTeamBlock(a.location, taskOverrides[a.id] ?? a.task_description) || NO_BLOCK_LABEL;
        const blkB = extractTeamBlock(b.location, taskOverrides[b.id] ?? b.task_description) || NO_BLOCK_LABEL;
        const cmpBlk = compareBlockNames(blkA, blkB);
        if (cmpBlk !== 0) return cmpBlk;
        // Dentro do mesmo bloco: equipes com foto primeiro, depois ordem alfabética
        if (photosA > 0 && photosB === 0) return -1;
        if (photosA === 0 && photosB > 0) return 1;
        return a.name.localeCompare(b.name, "pt-BR");
      }

      const supA = formatShortCommandName(a.supervisor_name);
      const supB = formatShortCommandName(b.supervisor_name);
      if (supA && !supB) return -1;
      if (!supA && supB) return 1;
      const cmp = supA.localeCompare(supB, "pt-BR");
      if (cmp !== 0) return cmp;
      if (photosA > 0 && photosB === 0) return -1;
      if (photosA === 0 && photosB > 0) return 1;
      return a.name.localeCompare(b.name, "pt-BR");
    });

    orderedTeams.forEach((team) => {
      const tPhotos = [...(photosByKey[getTeamPhotoKey(team)] || [])].sort(
        (p1, p2) => (p1.createdAt || 0) - (p2.createdAt || 0)
      );
      if (!includeTeamsWithoutPhotos && tPhotos.length === 0) return;

      const membersText = team.employee_ids
        .map((id) => {
          const emp = employees.find((e) => e.id === id);
          return emp ? `${emp.nickname || emp.name} (${emp.role})` : null;
        })
        .filter(Boolean)
        .join(", ");

      const shortEng = formatShortCommandName(team.engineer_name);
      const shortSup = formatShortCommandName(team.supervisor_name);
      const commandParts: string[] = [];
      if (shortEng) commandParts.push(shortEng);
      if (shortSup) commandParts.push(shortSup);

      const blockGroup =
        extractTeamBlock(team.location, taskOverrides[team.id] ?? team.task_description) ||
        NO_BLOCK_LABEL;
      const supervisorGroup = shortSup || "Sem Encarregado Definido";

      sections.push({
        id: team.id,
        name: team.name,
        membersText,
        commandText: commandParts.join(" -> "),
        supervisorGroup,
        blockGroup,
        groupLabel: pdfOrderMode === "bloco" ? blockGroup : supervisorGroup,
        location: team.location || (blockGroup !== NO_BLOCK_LABEL ? blockGroup : ""),
        taskDescription: taskOverrides[team.id] ?? team.task_description ?? "",
        statusLabel: STATUS_LABELS[team.status] || "Em Andamento",
        photos: tPhotos,
      });
    });

    const generalPhotos = [...(photosByKey[GENERAL_KEY] || [])].sort(
      (p1, p2) => (p1.createdAt || 0) - (p2.createdAt || 0)
    );
    if (generalPhotos.length > 0) {
      sections.push({
        id: GENERAL_KEY,
        name: "Registros Gerais da Obra / Áreas Comuns",
        membersText: "",
        commandText: "",
        supervisorGroup: "Registros Gerais da Obra",
        blockGroup: "Registros Gerais da Obra",
        groupLabel: "Registros Gerais da Obra",
        location: worksiteName || "Canteiro Geral",
        taskDescription: "Acompanhamento geral da obra, entregas e vistorias",
        statusLabel: "Registro Geral",
        photos: generalPhotos,
      });
    }

    if (sections.length === 0 && totalPhotosCount === 0) {
      alert("Nenhuma equipe ou foto disponível para gerar o relatório de hoje.");
      return;
    }

    setIsGeneratingPdf(true);
    try {
      const fileName = await generateAndDownloadRdoPdf({
        date,
        dateFormatted: formatDateBr(date),
        weekdayFormatted: formatWeekdayBr(date),
        weatherMorning,
        weatherAfternoon,
        reporterName,
        worksiteName,
        generalNotes,
        groupMode: pdfOrderMode,
        groupBySupervisor: pdfOrderMode === "encarregado",
        manpower,
        absences: absentEmployees,
        sections,
      });

      if (autoClearAfterDownload && photos.length > 0) {
        await clearRdoTempPhotosForDate(date);
        setPhotos([]);
        setSuccessBanner(
          `PDF "${fileName}" baixado com sucesso! As ${totalPhotosCount} foto(s) temporárias foram apagadas automaticamente do aparelho.`
        );
      } else {
        setSuccessBanner(`PDF "${fileName}" baixado com sucesso!`);
      }
      setTimeout(() => setSuccessBanner(null), 7000);
    } catch (err) {
      console.error("Erro ao gerar PDF do RDO:", err);
      alert("Ocorreu um erro ao montar o PDF. Tente novamente.");
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const generalPhotos = photosByKey[GENERAL_KEY] || [];

  const renderTeamCard = (team: DailyTeam) => {
    const photoKey = getTeamPhotoKey(team);
    const teamPhotos = photosByKey[photoKey] || [];
    const hasPhotos = teamPhotos.length > 0;
    const isBusy = isProcessingPhotoFor === photoKey;
    const currentTaskVal = taskOverrides[team.id] ?? team.task_description ?? "";

    const memberNames = team.employee_ids
      .map((id) => {
        const emp = employees.find((e) => e.id === id);
        return emp ? emp.nickname || emp.name : null;
      })
      .filter(Boolean);

    return (
      <Card
        key={team.id}
        className={`shadow-xs border-l-4 transition-all ${
          hasPhotos
            ? "border-l-emerald-500 border-emerald-200/80 dark:border-emerald-900/60"
            : "border-l-amber-400"
        }`}
      >
        <CardHeader className="p-4 pb-3 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <CardTitle className="text-base font-bold text-foreground">
                  {team.name}
                </CardTitle>
                {team.temp_substitutions && team.temp_substitutions.subs.length > 0 && (
                  <Badge
                    variant="outline"
                    className="bg-blue-50 text-blue-800 border-blue-300 text-[10px] py-0 px-2"
                    title="Substituição válida apenas hoje — amanhã a equipe volta à formação fixa original"
                  >
                    Subst. temporária hoje
                  </Badge>
                )}
                {hasPhotos ? (
                  <Badge className="bg-emerald-600 text-white text-[10px] py-0 px-2 gap-1">
                    <CheckCircle2 className="h-3 w-3" />
                    {teamPhotos.length} foto{teamPhotos.length !== 1 ? "s" : ""}
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="bg-amber-50 text-amber-800 border-amber-300 text-[10px] py-0 px-2 gap-1"
                  >
                    <Clock className="h-3 w-3" />
                    Falta fotografar
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {memberNames.length > 0 && (
                  <span className="flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-primary shrink-0" />
                    {memberNames.join(" • ")}
                  </span>
                )}
                {team.location && (
                  <span className="flex items-center gap-1 font-medium text-foreground">
                    <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                    {team.location}
                  </span>
                )}
                {(team.engineer_name || team.supervisor_name) && (
                  <span className="flex items-center gap-1">
                    <GitFork className="h-3.5 w-3.5 text-primary shrink-0" />
                    {formatShortCommandName(team.engineer_name) || "—"} ➔{" "}
                    <strong className="text-foreground">
                      {formatShortCommandName(team.supervisor_name) || "—"}
                    </strong>
                  </span>
                )}
              </div>
            </div>

            {/* Botões Grandes Mobile-First: Tirar Foto (Câmera) + Galeria */}
            <div className="flex items-center gap-2 shrink-0 pt-1 sm:pt-0">
              <label
                className={`inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-lg text-xs font-bold shadow-xs cursor-pointer transition-all select-none ${
                  isBusy
                    ? "bg-muted text-muted-foreground pointer-events-none"
                    : "bg-primary hover:bg-primary/90 text-primary-foreground active:scale-95"
                }`}
              >
                {isBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
                <span>{isBusy ? "Salvando..." : "Tirar Foto"}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    handleAddPhotos(photoKey, e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>

              <label
                className={`inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg border text-xs font-semibold cursor-pointer transition-all select-none ${
                  isBusy
                    ? "bg-muted text-muted-foreground pointer-events-none"
                    : "bg-background hover:bg-muted text-foreground active:scale-95"
                }`}
                title="Escolher uma ou várias fotos já tiradas na galeria"
              >
                <ImagePlus className="h-4 w-4 text-primary" />
                <span>Galeria</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleAddPhotos(photoKey, e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </div>

          {/* Serviço / Tarefa do Dia + Atalho Rápido de Bloco */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[11px] font-semibold text-muted-foreground">Bloco:</span>
              {(["Bloco A", "Bloco B"] as const).map((blk) => {
                const activeBlk = extractTeamBlock(team.location, currentTaskVal) === blk;
                return (
                  <button
                    key={blk}
                    type="button"
                    onClick={() => handleQuickAssignBlock(team, blk)}
                    className={`h-7 px-2 rounded-md border text-[11px] font-bold transition-all cursor-pointer ${
                      activeBlk
                        ? blk === "Bloco A"
                          ? "bg-blue-600 text-white border-blue-700 shadow-xs"
                          : "bg-teal-600 text-white border-teal-700 shadow-xs"
                        : "bg-background text-muted-foreground hover:bg-muted"
                    }`}
                    title={`Definir frente desta equipe como ${blk}`}
                  >
                    {blk}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 flex-1">
              <span className="text-[11px] font-semibold text-muted-foreground shrink-0">
                Serviço:
              </span>
              <Input
                value={currentTaskVal}
                onChange={(e) =>
                  setTaskOverrides((prev) => ({ ...prev, [team.id]: e.target.value }))
                }
                onBlur={(e) => handleSaveTaskOverrideToTeam(team, e.target.value)}
                placeholder="Descreva o serviço que a equipe está fazendo hoje..."
                className="h-8 text-xs bg-muted/30"
              />
            </div>
          </div>
        </CardHeader>

        {/* Grade de Fotos Tiradas da Equipe */}
        {hasPhotos && (
          <CardContent className="p-4 pt-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-2 border-t">
              {teamPhotos.map((photo, idx) => (
                <div
                  key={photo.id}
                  className="rounded-xl border bg-muted/20 overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-[4/3] bg-slate-100 dark:bg-slate-900 overflow-hidden group">
                    <img
                      src={photo.dataUrl}
                      alt={photo.caption || `Foto ${idx + 1} - ${team.name}`}
                      onClick={() => setZoomedPhoto(photo)}
                      className="w-full h-full object-cover cursor-zoom-in"
                    />
                    <span className="absolute top-2 left-2 bg-slate-900/85 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                      {photo.capturedAt}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeletePhoto(photo.id)}
                      className="absolute top-2 right-2 h-7 w-7 rounded-full bg-red-600/90 hover:bg-red-700 text-white flex items-center justify-center shadow-md cursor-pointer"
                      title="Remover esta foto"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="p-2 space-y-1.5">
                    <Input
                      value={photo.caption}
                      onChange={(e) => handleUpdateCaption(photo.id, e.target.value)}
                      placeholder={`Legenda da foto ${idx + 1} (opcional)...`}
                      className="h-7 text-[11px] bg-background"
                    />
                    <div className="flex flex-wrap gap-1">
                      {QUICK_CAPTIONS.slice(0, 3).map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => handleUpdateCaption(photo.id, chip)}
                          className="text-[9px] px-1.5 py-0.5 rounded border bg-background hover:bg-primary/10 hover:text-primary text-muted-foreground cursor-pointer transition-colors"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        )}
      </Card>
    );
  };

  return (
    <div className="p-4 md:p-8 pb-36 md:pb-28 space-y-5 max-w-6xl mx-auto">
      {/* ── Cabeçalho Principal ───────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-primary flex items-center gap-2.5">
            <Camera className="h-7 w-7" />
            Diário de Obra (RDO Fotográfico)
          </h1>
          <p className="text-xs md:text-sm text-muted-foreground mt-1 capitalize">
            {formatDateBr(date)} — {formatWeekdayBr(date)} • Fotos ficam só no aparelho até baixar o PDF
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDate(getLocalDateString(0))}
            className="text-xs font-semibold h-9"
          >
            Hoje
          </Button>
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-auto h-9 text-xs font-medium cursor-pointer"
          />
          {totalPhotosCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleClearAllPhotos}
              className="h-9 text-xs text-destructive border-destructive/30 hover:bg-destructive/10 gap-1.5"
              title="Apagar todas as fotos temporárias tiradas hoje"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpar ({totalPhotosCount})
            </Button>
          )}
        </div>
      </div>

      {/* Banner de Sucesso pós-download */}
      {successBanner && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-800 px-4 py-3 rounded-xl text-xs md:text-sm font-semibold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <span>{successBanner}</span>
          </div>
          <button onClick={() => setSuccessBanner(null)} className="font-bold opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Aviso discreto sobre Equipes Fixas carregadas automaticamente */}
      {inheritedFromDate && visibleTeams.length > 0 && (
        <div className="bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 px-3.5 py-2 rounded-lg text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-blue-600 shrink-0" />
            <span>
              <strong>Equipes fixas carregadas automaticamente</strong> (base de {formatDateBr(inheritedFromDate)}) — não precisa recadastrar todo dia!
            </span>
          </div>
          <Link href="/equipes" className="text-[11px] font-bold underline shrink-0">
            Gerenciar Equipes
          </Link>
        </div>
      )}

      {/* ── Barra de Progresso da Ronda + Dados do RDO (Clima & Efetivo) ──── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Progresso da Ronda Fotográfica */}
        <Card className="lg:col-span-5 shadow-xs border-primary/20">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Progresso da Ronda
              </span>
              <Badge className="bg-primary text-primary-foreground text-xs font-bold">
                {photographedTeamsCount} / {visibleTeams.length} equipes
              </Badge>
            </div>

            <div className="h-3 w-full rounded-full bg-muted overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  progressPct === 100 ? "bg-emerald-500" : "bg-primary"
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                <strong className="text-foreground">{totalPhotosCount}</strong> foto(s) pronta(s) para o PDF
              </span>
              <span className="text-[11px]">
                {totalBytes > 0 ? `~${formatBytes(totalBytes)} local` : "Offline seguro"}
              </span>
            </div>

            {/* Efetivo automático do Ponto */}
            <div className="pt-2 border-t grid grid-cols-4 gap-1.5 text-center">
              <div className="rounded-md bg-emerald-50 dark:bg-emerald-950/30 p-1.5 border border-emerald-200/70">
                <div className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
                  {manpower.present}
                </div>
                <div className="text-[9px] text-muted-foreground font-semibold">Presentes</div>
              </div>
              <div className="rounded-md bg-orange-50 dark:bg-orange-950/30 p-1.5 border border-orange-200/70">
                <div className="text-sm font-extrabold text-orange-600">{manpower.halfPresence}</div>
                <div className="text-[9px] text-muted-foreground font-semibold">Meia Pres.</div>
              </div>
              <div className="rounded-md bg-red-50 dark:bg-red-950/30 p-1.5 border border-red-200/70">
                <div className="text-sm font-extrabold text-red-600">{manpower.absent}</div>
                <div className="text-[9px] text-muted-foreground font-semibold">Faltas</div>
              </div>
              <div className="rounded-md bg-amber-50 dark:bg-amber-950/30 p-1.5 border border-amber-200/70">
                <div className="text-sm font-extrabold text-amber-600">{manpower.justified}</div>
                <div className="text-[9px] text-muted-foreground font-semibold">Justif.</div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Cabeçalho do Relatório: Clima + Obra + Responsável */}
        <Card className="lg:col-span-7 shadow-xs">
          <CardContent className="p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Clima Manhã */}
              <div className="space-y-1.5">
                <Label className="text-[11px] font-semibold text-muted-foreground">
                  Clima — Manhã
                </Label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { key: "sol", label: "Sol", Icon: Sun, active: "bg-amber-500 text-white border-amber-600" },
                      { key: "nublado", label: "Nublado", Icon: Cloud, active: "bg-slate-600 text-white border-slate-700" },
                      { key: "chuva", label: "Chuva", Icon: CloudRain, active: "bg-blue-600 text-white border-blue-700" },
                    ] as const
                  ).map(({ key, label, Icon, active }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setWeatherMorning(key)}
                      className={`flex items-center justify-center gap-1 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                        weatherMorning === key
                          ? active
                          : "bg-background text-muted-foreground hover:bg-muted/60"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Clima Tarde */}
              <div className="space-y-1.5">
                <Label className="text-[11px] font-semibold text-muted-foreground">
                  Clima — Tarde
                </Label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { key: "sol", label: "Sol", Icon: Sun, active: "bg-amber-500 text-white border-amber-600" },
                      { key: "nublado", label: "Nublado", Icon: Cloud, active: "bg-slate-600 text-white border-slate-700" },
                      { key: "chuva", label: "Chuva", Icon: CloudRain, active: "bg-blue-600 text-white border-blue-700" },
                    ] as const
                  ).map(({ key, label, Icon, active }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setWeatherAfternoon(key)}
                      className={`flex items-center justify-center gap-1 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                        weatherAfternoon === key
                          ? active
                          : "bg-background text-muted-foreground hover:bg-muted/60"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <Label htmlFor="worksiteName" className="text-[11px] font-semibold text-muted-foreground">
                  Obra / Empresa no Cabeçalho do PDF
                </Label>
                <Input
                  id="worksiteName"
                  value={worksiteName}
                  onChange={(e) => setWorksiteName(e.target.value)}
                  placeholder="Buddy & Genecy Construtora LTDA"
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="reporterName" className="text-[11px] font-semibold text-muted-foreground">
                  Apontador / Responsável pela Ronda
                </Label>
                <Input
                  id="reporterName"
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                  placeholder="Seu nome (sai na assinatura do PDF)"
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ── Relação de Faltas / Ausências do Dia (puxado automático do Ponto) ── */}
      <Card
        className={`shadow-xs overflow-hidden ${
          absentEmployees.length > 0
            ? "border-red-200 dark:border-red-900/60"
            : "border-emerald-200 dark:border-emerald-900/60"
        }`}
      >
        <button
          type="button"
          onClick={() => setShowAbsencesList((prev) => !prev)}
          className={`w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
            absentEmployees.length > 0
              ? "bg-red-50/70 hover:bg-red-50 dark:bg-red-950/30"
              : "bg-emerald-50/70 hover:bg-emerald-50 dark:bg-emerald-950/20"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <UserX
              className={`h-4 w-4 shrink-0 ${
                absentEmployees.length > 0 ? "text-red-600" : "text-emerald-600"
              }`}
            />
            <span className="text-xs font-bold text-foreground">
              {absentEmployees.length > 0
                ? `Ausências / Faltas do Dia (${absentEmployees.length}) — incluídas no PDF`
                : "Nenhuma falta ou ausência registrada no ponto de hoje"}
            </span>
          </div>
          {absentEmployees.length > 0 && (
            <div className="flex items-center gap-1.5 shrink-0 text-[11px] text-muted-foreground font-medium">
              <span>{showAbsencesList ? "Recolher" : "Ver lista"}</span>
              {showAbsencesList ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </div>
          )}
        </button>

        {absentEmployees.length > 0 && showAbsencesList && (
          <CardContent className="p-3 bg-background">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {absentEmployees.map((ab, idx) => (
                <div
                  key={`${ab.name}-${idx}`}
                  className="rounded-lg border px-2.5 py-2 bg-muted/20 flex items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-foreground truncate">{ab.name}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {ab.role}
                      {ab.teamName ? ` • ${ab.teamName}` : ""}
                    </p>
                    {ab.observation && (
                      <p className="text-[10px] text-muted-foreground/90 italic mt-0.5 line-clamp-2">
                        Obs.: {ab.observation}
                      </p>
                    )}
                  </div>
                  <Badge
                    variant="outline"
                    className={`shrink-0 text-[10px] py-0 px-1.5 font-semibold ${
                      ab.type === "absence"
                        ? "bg-red-100 text-red-800 border-red-300 dark:bg-red-950 dark:text-red-200"
                        : ab.type === "justified_absence"
                          ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-200"
                          : "bg-slate-200 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200"
                    }`}
                  >
                    {ab.typeLabel}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        )}
      </Card>

      {/* ── Barra de Filtros da Ronda ─────────────────────────────────────── */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar equipe, funcionário, encarregado ou local..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex rounded-lg border bg-muted/40 p-0.5 text-xs">
              {(
                [
                  { key: "todas", label: `Todas (${visibleTeams.length})` },
                  {
                    key: "pendentes",
                    label: `Faltam (${visibleTeams.length - photographedTeamsCount})`,
                  },
                  { key: "fotografadas", label: `Com Foto (${photographedTeamsCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilterMode(tab.key)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                    filterMode === tab.key
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex rounded-lg border bg-muted/40 p-0.5 text-xs">
              {(
                [
                  { key: "bloco", label: "Por Bloco", Icon: Building2 },
                  { key: "encarregado", label: "Por Encarregado", Icon: UserCheck },
                  { key: "lista", label: "Lista", Icon: Users },
                ] as const
              ).map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => changeGroupMode(key)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                    groupMode === key
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>

            <select
              value={selectedBlock}
              onChange={(e) => setSelectedBlock(e.target.value)}
              aria-label="Filtrar por bloco"
              className="h-8 px-2.5 rounded-md border border-input bg-background text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="TODOS">Todos Blocos</option>
              {availableBlocks.list.map((blk) => (
                <option key={blk.name} value={blk.name}>
                  {blk.name} ({blk.count})
                </option>
              ))}
              {availableBlocks.withoutBlock > 0 && (
                <option value="__SEM_BLOCO__">
                  Sem Bloco ({availableBlocks.withoutBlock})
                </option>
              )}
            </select>

            {availableSupervisors.list.length > 0 && (
              <select
                value={selectedSupervisor}
                onChange={(e) => setSelectedSupervisor(e.target.value)}
                aria-label="Filtrar por encarregado"
                className="h-8 px-2.5 rounded-md border border-input bg-background text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="TODOS">Todos Encarregados</option>
                {availableSupervisors.list.map((sup) => (
                  <option key={sup.name} value={sup.name}>
                    {sup.name} ({sup.count})
                  </option>
                ))}
                {availableSupervisors.withoutSupervisor > 0 && (
                  <option value="__SEM_ENCARREGADO__">
                    Sem Encarregado ({availableSupervisors.withoutSupervisor})
                  </option>
                )}
              </select>
            )}

            {hiddenCount > 0 && (
              <Button
                variant={showHiddenTeams ? "default" : "outline"}
                size="sm"
                onClick={() => setShowHiddenTeams(!showHiddenTeams)}
                className="h-8 text-xs gap-1"
              >
                {showHiddenTeams ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                Ocultas ({hiddenCount})
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* ── Lista de Equipes Fixas para Fotografar ────────────────────────── */}
      {isLoading && visibleTeams.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          Carregando equipes fixas da obra...
        </Card>
      ) : visibleTeams.length === 0 ? (
        <Card className="border-dashed p-8 text-center space-y-3">
          <HardHat className="h-10 w-10 text-muted-foreground mx-auto" />
          <h3 className="font-bold text-base">Nenhuma equipe cadastrada ainda</h3>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Cadastre suas equipes fixas uma única vez no módulo <strong>Equipes &amp; Tarefas</strong>. Depois disso, elas aparecerão automaticamente aqui todos os dias para você sair fotografando!
          </p>
          <Link
            href="/equipes"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90"
          >
            <Users className="h-4 w-4" />
            Ir para Equipes &amp; Tarefas
          </Link>
        </Card>
      ) : filteredTeams.length === 0 ? (
        <Card className="border-dashed p-8 text-center space-y-2">
          <Search className="h-8 w-8 text-muted-foreground mx-auto" />
          <h3 className="font-semibold text-sm">Nenhuma equipe encontrada para os filtros atuais</h3>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearchTerm("");
              setFilterMode("todas");
              setSelectedBlock("TODOS");
              setSelectedSupervisor("TODOS");
            }}
            className="text-xs mt-1"
          >
            Limpar Filtros
          </Button>
        </Card>
      ) : groupMode === "bloco" ? (
        <div className="space-y-5">
          {groupedByBlock.map((group) => {
            const collapseKey = `blk_${group.key}`;
            const isCollapsed = Boolean(collapsedGroups[collapseKey]);
            const allDone = group.teams.length > 0 && group.photographedCount === group.teams.length;
            const isBlocoA = group.blockName.toUpperCase() === "BLOCO A";
            const isBlocoB = group.blockName.toUpperCase() === "BLOCO B";

            return (
              <div
                key={group.key}
                className="rounded-xl border bg-muted/15 overflow-hidden shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => toggleGroupCollapse(collapseKey)}
                  className={`w-full px-4 py-3 border-b flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    isBlocoA
                      ? "bg-blue-50/80 hover:bg-blue-50 dark:bg-blue-950/40"
                      : isBlocoB
                        ? "bg-teal-50/80 hover:bg-teal-50 dark:bg-teal-950/40"
                        : "bg-muted/40 hover:bg-muted/60"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                        isBlocoA
                          ? "bg-blue-600 text-white"
                          : isBlocoB
                            ? "bg-teal-600 text-white"
                            : "bg-slate-600 text-white"
                      }`}
                    >
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="font-bold text-sm text-foreground block truncate">
                        {group.blockName}
                      </span>
                      <p className="text-[11px] text-muted-foreground">
                        {group.teams.length} equipe{group.teams.length !== 1 ? "s" : ""} •{" "}
                        {group.totalPhotos} foto{group.totalPhotos !== 1 ? "s" : ""} tirada
                        {group.totalPhotos !== 1 ? "s" : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Badge
                      variant={allDone ? "default" : "outline"}
                      className={
                        allDone
                          ? "bg-emerald-600 text-white text-[10px] py-0.5 px-2"
                          : "bg-background text-foreground text-[10px] py-0.5 px-2"
                      }
                    >
                      {group.photographedCount}/{group.teams.length} fotografadas
                    </Badge>
                    {isCollapsed ? (
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    )}
                  </div>
                </button>

                {!isCollapsed && (
                  <div className="p-3 sm:p-4 space-y-3">
                    {group.teams.map((team) => renderTeamCard(team))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : groupMode === "encarregado" ? (
        <div className="space-y-5">
          {groupedBySupervisor.map((group) => {
            const collapseKey = `sup_${group.key}`;
            const isCollapsed = Boolean(collapsedGroups[collapseKey]);
            const allDone = group.teams.length > 0 && group.photographedCount === group.teams.length;

            return (
              <div
                key={group.key}
                className="rounded-xl border bg-muted/15 overflow-hidden shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => toggleGroupCollapse(collapseKey)}
                  className="w-full px-4 py-3 bg-muted/40 hover:bg-muted/60 border-b flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                        allDone
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-primary/10 text-primary"
                      }`}
                    >
                      <UserCheck className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-foreground truncate">
                          {group.supervisorName}
                        </span>
                        {group.engineers.length > 0 && (
                          <span className="text-[11px] text-muted-foreground">
                            (Eng.: {group.engineers.join(", ")})
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {group.teams.length} equipe{group.teams.length !== 1 ? "s" : ""} •{" "}
                        {group.totalPhotos} foto{group.totalPhotos !== 1 ? "s" : ""} tirada
                        {group.totalPhotos !== 1 ? "s" : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Badge
                      variant={allDone ? "default" : "outline"}
                      className={
                        allDone
                          ? "bg-emerald-600 text-white text-[10px] py-0.5 px-2"
                          : "bg-background text-foreground text-[10px] py-0.5 px-2"
                      }
                    >
                      {group.photographedCount}/{group.teams.length} fotografadas
                    </Badge>
                    {isCollapsed ? (
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    )}
                  </div>
                </button>

                {!isCollapsed && (
                  <div className="p-3 sm:p-4 space-y-3">
                    {group.teams.map((team) => renderTeamCard(team))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredTeams.map((team) => renderTeamCard(team))}
        </div>
      )}

      {/* ── Seção Extra: Fotos Gerais da Obra (Opcional) ──────────────────── */}
      <Card className="shadow-xs border-dashed">
        <CardHeader className="p-4 pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary" />
                Fotos Gerais da Obra / Áreas Comuns (Opcional)
                {generalPhotos.length > 0 && (
                  <Badge className="bg-emerald-600 text-white text-[10px] py-0">
                    {generalPhotos.length} foto(s)
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="text-xs">
                Para fachada, recebimento de material, concretagem ou registros gerais fora de uma equipe específica
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold cursor-pointer">
                <Camera className="h-4 w-4" />
                <span>Tirar Foto</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    handleAddPhotos(GENERAL_KEY, e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
              <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border bg-background hover:bg-muted text-xs font-semibold cursor-pointer">
                <ImagePlus className="h-4 w-4 text-primary" />
                <span>Galeria</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleAddPhotos(GENERAL_KEY, e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </div>
        </CardHeader>
        {generalPhotos.length > 0 && (
          <CardContent className="p-4 pt-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-2 border-t">
              {generalPhotos.map((photo, idx) => (
                <div key={photo.id} className="rounded-xl border bg-muted/20 overflow-hidden">
                  <div className="relative aspect-[4/3] bg-slate-100">
                    <img
                      src={photo.dataUrl}
                      alt={photo.caption || `Foto Geral ${idx + 1}`}
                      onClick={() => setZoomedPhoto(photo)}
                      className="w-full h-full object-cover cursor-zoom-in"
                    />
                    <span className="absolute top-2 left-2 bg-slate-900/85 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                      {photo.capturedAt}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeletePhoto(photo.id)}
                      className="absolute top-2 right-2 h-7 w-7 rounded-full bg-red-600/90 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="p-2">
                    <Input
                      value={photo.caption}
                      onChange={(e) => handleUpdateCaption(photo.id, e.target.value)}
                      placeholder="Legenda do registro geral..."
                      className="h-7 text-[11px] bg-background"
                    />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        )}
      </Card>

      {/* ── Ocorrências Gerais do Dia ─────────────────────────────────────── */}
      <Card className="shadow-xs">
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-primary" />
            Ocorrências / Observações Gerais do Dia (Opcional)
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-1">
          <textarea
            rows={3}
            value={generalNotes}
            onChange={(e) => setGeneralNotes(e.target.value)}
            placeholder="Ex: Recebimento de 2 caminhões de areia às 09h. Chuva leve às 15h sem paralisação. Visita do engenheiro calculista..."
            className="w-full rounded-lg border border-input bg-background p-3 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </CardContent>
      </Card>

      {/* ── Barra Fixa Inferior: BAIXAR RELATÓRIO DE HOJE (PDF) ───────────── */}
      <div className="fixed bottom-16 md:bottom-0 left-0 md:left-64 right-0 z-30 bg-background/95 backdrop-blur border-t shadow-[0_-8px_20px_-10px_rgba(0,0,0,0.15)] px-4 py-3">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground">
            <label className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <span>Ordem no PDF:</span>
              <select
                value={pdfOrderMode}
                onChange={(e) => changePdfOrderMode(e.target.value as "bloco" | "encarregado")}
                className="h-7 px-2 rounded-md border border-input bg-background text-[11px] font-bold text-primary focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
              >
                <option value="bloco">Por Bloco (A → B)</option>
                <option value="encarregado">Por Encarregado</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-foreground">
              <input
                type="checkbox"
                checked={autoClearAfterDownload}
                onChange={(e) => setAutoClearAfterDownload(e.target.checked)}
                className="h-3.5 w-3.5 rounded text-primary cursor-pointer"
              />
              <span>Apagar fotos após baixar o PDF</span>
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeTeamsWithoutPhotos}
                onChange={(e) => setIncludeTeamsWithoutPhotos(e.target.checked)}
                className="h-3.5 w-3.5 rounded text-primary cursor-pointer"
              />
              <span>Listar equipes sem foto</span>
            </label>
          </div>

          <Button
            onClick={handleDownloadRdoPdf}
            disabled={isGeneratingPdf}
            className="h-11 px-6 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs md:text-sm uppercase tracking-wide shadow-md gap-2 cursor-pointer"
          >
            {isGeneratingPdf ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Montando PDF ({totalPhotosCount} fotos)...
              </>
            ) : (
              <>
                <FileDown className="h-5 w-5" />
                Baixar Relatório de Hoje ({totalPhotosCount} foto{totalPhotosCount !== 1 ? "s" : ""})
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Lightbox para ampliar qualquer foto tirada */}
      {zoomedPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomedPhoto(null)}
        >
          <div
            className="max-w-4xl w-full bg-slate-950 rounded-2xl overflow-hidden border border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800 text-white text-xs">
              <span className="font-semibold">
                Capturada às {zoomedPhoto.capturedAt} • {formatBytes(zoomedPhoto.sizeBytes)}
              </span>
              <button
                type="button"
                onClick={() => setZoomedPhoto(null)}
                className="h-7 w-7 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[75vh] flex items-center justify-center bg-black p-2">
              <img
                src={zoomedPhoto.dataUrl}
                alt={zoomedPhoto.caption || "Foto ampliada"}
                className="max-h-[72vh] w-auto object-contain rounded"
              />
            </div>
            {zoomedPhoto.caption && (
              <div className="px-4 py-2.5 text-xs text-slate-200 border-t border-slate-800">
                {zoomedPhoto.caption}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
