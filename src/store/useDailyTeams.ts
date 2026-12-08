import { create } from 'zustand';
import { createClient } from '@/lib/supabase/client';

export type DailyTeamStatus = 'pendente' | 'em_andamento' | 'concluida';

export interface TempSubEntry {
  originalId: string;
  substituteId?: string;
  originalIndex?: number;
}

export interface TempSubstitutionData {
  subs: TempSubEntry[];
  origName?: string;
}

export interface DailyTeam {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  employee_ids: string[];
  task_description: string;
  location?: string;
  status: DailyTeamStatus;
  notes?: string;
  temp_substitutions?: TempSubstitutionData; // Substituições temporárias válidas apenas no dia (revertidas no dia seguinte)
  is_hidden?: boolean; // Ocultar da visão diária padrão (equipes fixas/rotineiras como compras)
  engineer_name?: string; // Engenheiro Responsável
  supervisor_name?: string; // Encarregado / Mestre Responsável
  parent_team_id?: string; // Equipe Líder / Frente Vinculada (opcional)
  created_at?: string;
  updated_at?: string;
}

interface DailyTeamsState {
  teams: DailyTeam[];
  activeDate: string;
  inheritedFromDate: string | null; // Se preenchido, as equipes exibidas são fixas herdadas da última escala cadastrada
  historyTeams: DailyTeam[];
  isLoading: boolean;
  isLoadingHistory: boolean;
  error: string | null;
  fetchTeamsForDate: (date: string) => Promise<DailyTeam[]>;
  fetchAllHistoryTeams: () => Promise<DailyTeam[]>;
  fetchPreviewTeamsForDate: (sourceDate: string) => Promise<DailyTeam[]>;
  findLastDateWithTeams: (beforeDate: string) => Promise<{ date: string; teams: DailyTeam[] } | null>;
  createTeam: (team: Omit<DailyTeam, 'id' | 'created_at' | 'updated_at'>) => Promise<DailyTeam>;
  updateTeam: (id: string, updates: Partial<DailyTeam>) => Promise<void>;
  deleteTeam: (id: string) => Promise<void>;
  cloneTeamsFromDate: (sourceDate: string, targetDate: string) => Promise<number>;
  cloneSelectedTeams: (sourceTeams: DailyTeam[], targetDate: string) => Promise<number>;
  toggleTeamStatus: (id: string) => Promise<void>;
  toggleTeamHidden: (id: string) => Promise<void>;
}

const LOCAL_STORAGE_KEY = 'ponto_daily_teams_cache_v1';

const getLocalTeams = (): DailyTeam[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveLocalTeams = (teams: DailyTeam[]) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(teams));
  } catch (e) {
    console.error('Erro ao salvar equipes no localStorage:', e);
  }
};

const PORTUGUESE_CONNECTORS = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

const toTitleWord = (word: string, forceCapitalize = false): string => {
  const lower = word.toLowerCase();
  if (!forceCapitalize && PORTUGUESE_CONNECTORS.has(lower)) return lower;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
};

/**
 * Simplifica nomes completos de Engenheiros/Encarregados para Nome + Sobrenome.
 * Ex: "LUAN VASCONCELOS DE OLIVEIRA (Luan)" -> "Luan Vasconcelos"
 * Ex: "LUCAS LIMA DOS SANTOS" -> "Lucas Lima"
 * Ex: "SAMUEL MAX PEREIRA" -> "Samuel Max"
 */
export function formatShortCommandName(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';

  // Remove apelido entre parênteses no final, se houver
  const withoutParens = trimmed.replace(/\s*\([^)]*\)\s*$/g, '').trim();
  const tokens = withoutParens.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return '';

  // Preserva prefixo "Eng." se existir
  let prefix = '';
  let startIdx = 0;
  if (/^eng\.?$/i.test(tokens[0]) && tokens.length > 1) {
    prefix = 'Eng. ';
    startIdx = 1;
  }

  const nameTokens = tokens.slice(startIdx);
  if (nameTokens.length === 0) return trimmed;
  if (nameTokens.length === 1) {
    return `${prefix}${toTitleWord(nameTokens[0], true)}`;
  }

  // Se o 2º termo for conector ("da", "de", "do", etc.), inclui o 3º termo também
  const secondLower = nameTokens[1].toLowerCase();
  const takeCount =
    PORTUGUESE_CONNECTORS.has(secondLower) && nameTokens.length >= 3 ? 3 : 2;

  const shortParts = nameTokens
    .slice(0, takeCount)
    .map((w, idx) => toTitleWord(w, idx === 0));

  return `${prefix}${shortParts.join(' ')}`;
}

const TEMP_SUB_PREFIX = '[[TEMP_SUB:';
const TEMP_SUB_SUFFIX = ']]';

export function parseTeamNotes(raw?: string | null): {
  cleanNotes: string;
  tempSubs?: TempSubstitutionData;
} {
  const str = raw || '';
  const startIdx = str.indexOf(TEMP_SUB_PREFIX);
  if (startIdx === -1) {
    return { cleanNotes: str.trim() };
  }
  const endIdx = str.indexOf(TEMP_SUB_SUFFIX, startIdx + TEMP_SUB_PREFIX.length);
  if (endIdx === -1) {
    return { cleanNotes: str.trim() };
  }

  const jsonPart = str.slice(startIdx + TEMP_SUB_PREFIX.length, endIdx);
  const cleanNotes = (str.slice(0, startIdx) + str.slice(endIdx + TEMP_SUB_SUFFIX.length)).trim();

  try {
    const parsed = JSON.parse(jsonPart) as TempSubstitutionData;
    if (parsed && Array.isArray(parsed.subs) && parsed.subs.length > 0) {
      return { cleanNotes, tempSubs: parsed };
    }
  } catch {
    // Ignore malformed metadata
  }
  return { cleanNotes };
}

export function serializeTeamNotes(cleanNotes?: string, tempSubs?: TempSubstitutionData): string {
  const base = parseTeamNotes(cleanNotes).cleanNotes;
  if (!tempSubs || !tempSubs.subs || tempSubs.subs.length === 0) {
    return base;
  }
  const tag = `${TEMP_SUB_PREFIX}${JSON.stringify(tempSubs)}${TEMP_SUB_SUFFIX}`;
  return base ? `${base}\n${tag}` : tag;
}

export function restoreTeamFromTempSubstitutions(team: DailyTeam): DailyTeam {
  const tempSubs = team.temp_substitutions;
  if (!tempSubs || !tempSubs.subs || tempSubs.subs.length === 0) {
    return team;
  }

  let restoredIds = [...team.employee_ids];

  // Reverte na ordem inversa em que as substituições temporárias foram aplicadas
  for (let i = tempSubs.subs.length - 1; i >= 0; i--) {
    const entry = tempSubs.subs[i];
    if (entry.substituteId) {
      const subIdx = restoredIds.indexOf(entry.substituteId);
      if (subIdx !== -1) {
        if (!restoredIds.includes(entry.originalId)) {
          restoredIds[subIdx] = entry.originalId;
        } else {
          restoredIds.splice(subIdx, 1);
        }
        continue;
      }
    }

    if (!restoredIds.includes(entry.originalId)) {
      if (
        typeof entry.originalIndex === 'number' &&
        entry.originalIndex >= 0 &&
        entry.originalIndex <= restoredIds.length
      ) {
        restoredIds.splice(entry.originalIndex, 0, entry.originalId);
      } else {
        restoredIds.push(entry.originalId);
      }
    }
  }

  // Deduplica por segurança
  restoredIds = Array.from(new Set(restoredIds));

  return {
    ...team,
    name: tempSubs.origName || team.name,
    employee_ids: restoredIds,
    temp_substitutions: undefined,
  };
}

const mapRowToDailyTeam = (row: any): DailyTeam => {
  const { cleanNotes, tempSubs } = parseTeamNotes(row.notes);
  return {
    id: row.id,
    date: row.date,
    name: row.name,
    employee_ids: Array.isArray(row.employee_ids) ? row.employee_ids : [],
    task_description: row.task_description || '',
    location: row.location || '',
    status: (row.status as DailyTeamStatus) || 'em_andamento',
    notes: cleanNotes,
    temp_substitutions: tempSubs,
    is_hidden: Boolean(row.is_hidden),
    engineer_name: row.engineer_name || '',
    supervisor_name: row.supervisor_name || '',
    parent_team_id: row.parent_team_id || '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

const generateId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `team_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

export const useDailyTeams = create<DailyTeamsState>()((set, get) => {
  // Materialize inherited fixed teams onto `activeDate` before mutating so past dates remain untouched
  const materializeInheritedTeamsIfNeeded = async (
    targetId?: string
  ): Promise<{ idMap: Record<string, string>; newTargetId?: string }> => {
    const state = get();
    if (!state.inheritedFromDate || !state.activeDate) {
      return { idMap: {}, newTargetId: targetId };
    }

    const targetDate = state.activeDate;
    const inheritedTeams = state.teams;
    const idMap: Record<string, string> = {};
    const now = new Date().toISOString();

    const materialized: DailyTeam[] = inheritedTeams.map((t) => {
      const newId = generateId();
      idMap[t.id] = newId;
      return {
        ...t,
        id: newId,
        date: targetDate,
        status: 'em_andamento' as DailyTeamStatus,
        created_at: now,
        updated_at: now,
      };
    });

    // Update parent_team_id references to point to newly materialized IDs
    materialized.forEach((m) => {
      if (m.parent_team_id && idMap[m.parent_team_id]) {
        m.parent_team_id = idMap[m.parent_team_id];
      }
    });

    set({ teams: materialized, inheritedFromDate: null });
    const allLocal = getLocalTeams().filter((t) => t.date !== targetDate);
    saveLocalTeams([...allLocal, ...materialized]);

    // Persist materialized snapshot to Supabase in background
    try {
      const supabase = createClient();
      const rows = materialized.map((m) => ({
        id: m.id,
        date: m.date,
        name: m.name,
        employee_ids: m.employee_ids,
        task_description: m.task_description,
        location: m.location || '',
        status: m.status,
        notes: serializeTeamNotes(m.notes, m.temp_substitutions),
        is_hidden: Boolean(m.is_hidden),
        engineer_name: m.engineer_name || '',
        supervisor_name: m.supervisor_name || '',
        parent_team_id: m.parent_team_id || '',
      }));
      if (rows.length > 0) {
        await supabase.from('daily_teams').insert(rows);
      }
    } catch (err) {
      console.warn('Erro ao materializar equipes fixas no Supabase:', err);
    }

    return {
      idMap,
      newTargetId: targetId ? idMap[targetId] || targetId : undefined,
    };
  };

  return {
    teams: [],
    activeDate: '',
    inheritedFromDate: null,
    historyTeams: [],
    isLoading: false,
    isLoadingHistory: false,
    error: null,

    fetchTeamsForDate: async (date: string) => {
      set({ isLoading: true, error: null, activeDate: date });
      const localTeams = getLocalTeams();
      const currentCached = localTeams.filter((t) => t.date === date);

      // Initial local cache hydration if exists for exact date
      if (currentCached.length > 0) {
        set({ teams: currentCached, inheritedFromDate: null, isLoading: true });
      }

      let resolvedForDate: DailyTeam[] = currentCached;
      let supabaseSucceeded = false;

      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('daily_teams')
          .select('*')
          .eq('date', date)
          .order('created_at', { ascending: true });

        if (!error) {
          supabaseSucceeded = true;
          resolvedForDate = (data || []).map(mapRowToDailyTeam);
          const others = localTeams.filter((t) => t.date !== date);
          saveLocalTeams([...others, ...resolvedForDate]);
        }
      } catch (err: any) {
        console.warn('Erro ao consultar Supabase daily_teams, usando local:', err);
      }

      // If this date already has its own saved teams, use them directly
      if (resolvedForDate.length > 0) {
        set({ teams: resolvedForDate, inheritedFromDate: null, isLoading: false });
        return resolvedForDate;
      }

      // Otherwise, automatically inherit the latest fixed teams roster (no daily re-registration needed!)
      // Any day-only temporary substitutions from the source date are automatically reverted here.
      const lastFound = await get().findLastDateWithTeams(date);
      if (lastFound && lastFound.teams.length > 0) {
        const inherited = lastFound.teams.map((t) => {
          const restored = restoreTeamFromTempSubstitutions(t);
          return {
            ...restored,
            status: 'em_andamento' as DailyTeamStatus,
          };
        });
        set({
          teams: inherited,
          inheritedFromDate: lastFound.date,
          isLoading: false,
        });
        return inherited;
      }

      // Fallback: if no earlier date has teams (e.g. viewing a date earlier than first created team), check any latest roster
      if (supabaseSucceeded) {
        try {
          const supabase = createClient();
          const { data: anyLatest } = await supabase
            .from('daily_teams')
            .select('date')
            .order('date', { ascending: false })
            .limit(1);
          if (anyLatest && anyLatest.length > 0) {
            const fallbackDate = anyLatest[0].date;
            const { data: fallbackTeams } = await supabase
              .from('daily_teams')
              .select('*')
              .eq('date', fallbackDate)
              .order('created_at', { ascending: true });
            if (fallbackTeams && fallbackTeams.length > 0) {
              const formatted = fallbackTeams
                .map(mapRowToDailyTeam)
                .map((t) => restoreTeamFromTempSubstitutions(t));
              set({ teams: formatted, inheritedFromDate: fallbackDate, isLoading: false });
              return formatted;
            }
          }
        } catch {}
      }

      set({ teams: [], inheritedFromDate: null, isLoading: false });
      return [];
    },

    fetchAllHistoryTeams: async () => {
      set({ isLoadingHistory: true });
      const localTeams = getLocalTeams();

      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('daily_teams')
          .select('*')
          .order('date', { ascending: false })
          .order('created_at', { ascending: true });

        if (!error && data) {
          const remoteTeams = data.map(mapRowToDailyTeam);
          const remoteIds = new Set(remoteTeams.map((t) => t.id));
          const localOnly = localTeams.filter((t) => !remoteIds.has(t.id));
          const merged = [...remoteTeams, ...localOnly].sort((a, b) => b.date.localeCompare(a.date));
          saveLocalTeams(merged);
          set({ historyTeams: merged, isLoadingHistory: false });
          return merged;
        }
      } catch (err) {
        console.warn('Fallback local para histórico de equipes:', err);
      }

      const sortedLocal = [...localTeams].sort((a, b) => b.date.localeCompare(a.date));
      set({ historyTeams: sortedLocal, isLoadingHistory: false });
      return sortedLocal;
    },

    fetchPreviewTeamsForDate: async (sourceDate: string) => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('daily_teams')
          .select('*')
          .eq('date', sourceDate)
          .order('created_at', { ascending: true });

        if (!error && data && data.length > 0) {
          return data.map(mapRowToDailyTeam);
        }
      } catch {}
      const localTeams = getLocalTeams();
      return localTeams.filter((t) => t.date === sourceDate);
    },

    findLastDateWithTeams: async (beforeDate: string) => {
      try {
        const supabase = createClient();
        const { data: latestRow, error } = await supabase
          .from('daily_teams')
          .select('date')
          .lt('date', beforeDate)
          .order('date', { ascending: false })
          .limit(1);

        if (!error && latestRow && latestRow.length > 0) {
          const lastDate = latestRow[0].date;
          const { data: teamsData } = await supabase
            .from('daily_teams')
            .select('*')
            .eq('date', lastDate)
            .order('created_at', { ascending: true });

          if (teamsData && teamsData.length > 0) {
            return {
              date: lastDate,
              teams: teamsData.map(mapRowToDailyTeam),
            };
          }
        }
      } catch {}

      const localTeams = getLocalTeams().filter((t) => t.date < beforeDate);
      if (localTeams.length === 0) return null;

      const dates = Array.from(new Set(localTeams.map((t) => t.date))).sort().reverse();
      const lastDate = dates[0];
      return {
        date: lastDate,
        teams: localTeams.filter((t) => t.date === lastDate),
      };
    },

    createTeam: async (teamData) => {
      // If we are currently showing inherited fixed teams for activeDate, materialize them first
      if (get().inheritedFromDate && get().activeDate === teamData.date) {
        await materializeInheritedTeamsIfNeeded();
      }

      const tempId = generateId();
      const now = new Date().toISOString();
      const newTeam: DailyTeam = {
        ...teamData,
        id: tempId,
        is_hidden: Boolean(teamData.is_hidden),
        engineer_name: teamData.engineer_name || '',
        supervisor_name: teamData.supervisor_name || '',
        parent_team_id: teamData.parent_team_id || '',
        created_at: now,
        updated_at: now,
      };

      const current = get().teams;
      const updated = [...current, newTeam];
      set({ teams: updated, inheritedFromDate: null });

      const allLocal = getLocalTeams();
      saveLocalTeams([...allLocal.filter((t) => t.id !== newTeam.id), newTeam]);

      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('daily_teams')
          .insert([
            {
              id: tempId,
              date: teamData.date,
              name: teamData.name,
              employee_ids: teamData.employee_ids,
              task_description: teamData.task_description,
              location: teamData.location || '',
              status: teamData.status || 'em_andamento',
              notes: serializeTeamNotes(teamData.notes, teamData.temp_substitutions),
              is_hidden: Boolean(teamData.is_hidden),
              engineer_name: teamData.engineer_name || '',
              supervisor_name: teamData.supervisor_name || '',
              parent_team_id: teamData.parent_team_id || '',
            },
          ])
          .select()
          .single();

        if (!error && data) {
          const syncedTeam = mapRowToDailyTeam(data);
          const syncedList = get().teams.map((t) => (t.id === tempId ? syncedTeam : t));
          set({ teams: syncedList });
          const currentAll = getLocalTeams().map((t) => (t.id === tempId ? syncedTeam : t));
          saveLocalTeams(currentAll);
          return syncedTeam;
        }
      } catch (err) {
        console.warn('Erro ao salvar equipe no Supabase, mantido em cache local:', err);
      }

      return newTeam;
    },

    updateTeam: async (id: string, updates: Partial<DailyTeam>) => {
      let targetId = id;
      if (get().inheritedFromDate) {
        const res = await materializeInheritedTeamsIfNeeded(id);
        if (res.newTargetId) targetId = res.newTargetId;
      }

      const current = get().teams;
      const existingTeam = current.find((t) => t.id === targetId);
      const now = new Date().toISOString();

      const sanitizedUpdates: Partial<DailyTeam> = { ...updates };
      if (sanitizedUpdates.notes !== undefined) {
        sanitizedUpdates.notes = parseTeamNotes(sanitizedUpdates.notes).cleanNotes;
      }

      const nextNotes =
        sanitizedUpdates.notes !== undefined ? sanitizedUpdates.notes : existingTeam?.notes || '';
      const nextTempSubs =
        'temp_substitutions' in sanitizedUpdates
          ? sanitizedUpdates.temp_substitutions
          : existingTeam?.temp_substitutions;

      const updated = current.map((t) =>
        t.id === targetId ? { ...t, ...sanitizedUpdates, updated_at: now } : t
      );
      const updatedHistory = get().historyTeams.map((t) =>
        t.id === targetId ? { ...t, ...sanitizedUpdates, updated_at: now } : t
      );
      set({ teams: updated, historyTeams: updatedHistory });

      const allLocal = getLocalTeams();
      saveLocalTeams(
        allLocal.map((t) => (t.id === targetId ? { ...t, ...sanitizedUpdates, updated_at: now } : t))
      );

      try {
        const supabase = createClient();
        const payload: any = { updated_at: now };
        if (sanitizedUpdates.name !== undefined) payload.name = sanitizedUpdates.name;
        if (sanitizedUpdates.employee_ids !== undefined) payload.employee_ids = sanitizedUpdates.employee_ids;
        if (sanitizedUpdates.task_description !== undefined) payload.task_description = sanitizedUpdates.task_description;
        if (sanitizedUpdates.location !== undefined) payload.location = sanitizedUpdates.location;
        if (sanitizedUpdates.status !== undefined) payload.status = sanitizedUpdates.status;
        if (sanitizedUpdates.notes !== undefined || 'temp_substitutions' in sanitizedUpdates) {
          payload.notes = serializeTeamNotes(nextNotes, nextTempSubs);
        }
        if (sanitizedUpdates.is_hidden !== undefined) payload.is_hidden = sanitizedUpdates.is_hidden;
        if (sanitizedUpdates.engineer_name !== undefined) payload.engineer_name = sanitizedUpdates.engineer_name;
        if (sanitizedUpdates.supervisor_name !== undefined) payload.supervisor_name = sanitizedUpdates.supervisor_name;
        if (sanitizedUpdates.parent_team_id !== undefined) payload.parent_team_id = sanitizedUpdates.parent_team_id;

        await supabase.from('daily_teams').update(payload).eq('id', targetId);
      } catch (err) {
        console.warn('Erro ao atualizar equipe no Supabase, mantido local:', err);
      }
    },

    deleteTeam: async (id: string) => {
      let targetId = id;
      if (get().inheritedFromDate) {
        const res = await materializeInheritedTeamsIfNeeded(id);
        if (res.newTargetId) targetId = res.newTargetId;
      }

      const current = get().teams;
      const currentHistory = get().historyTeams;
      set({
        teams: current.filter((t) => t.id !== targetId),
        historyTeams: currentHistory.filter((t) => t.id !== targetId),
      });

      const allLocal = getLocalTeams();
      saveLocalTeams(allLocal.filter((t) => t.id !== targetId));

      try {
        const supabase = createClient();
        await supabase.from('daily_teams').delete().eq('id', targetId);
      } catch (err) {
        console.warn('Erro ao remover equipe no Supabase:', err);
      }
    },

    cloneTeamsFromDate: async (sourceDate: string, targetDate: string) => {
      const sourceTeams = await get().fetchPreviewTeamsForDate(sourceDate);
      if (sourceTeams.length === 0) return 0;
      return await get().cloneSelectedTeams(sourceTeams, targetDate);
    },

    cloneSelectedTeams: async (sourceTeams: DailyTeam[], targetDate: string) => {
      // Clear inherited flag first so cloning writes explicitly to targetDate
      if (get().inheritedFromDate && get().activeDate === targetDate) {
        set({ teams: [], inheritedFromDate: null });
      }
      let clonedCount = 0;
      for (const rawSt of sourceTeams) {
        const st = restoreTeamFromTempSubstitutions(rawSt);
        await get().createTeam({
          date: targetDate,
          name: st.name,
          employee_ids: [...st.employee_ids],
          task_description: st.task_description,
          location: st.location || '',
          status: 'em_andamento',
          notes: st.notes || '',
          temp_substitutions: undefined,
          is_hidden: Boolean(st.is_hidden),
          engineer_name: st.engineer_name || '',
          supervisor_name: st.supervisor_name || '',
          parent_team_id: st.parent_team_id || '',
        });
        clonedCount++;
      }
      return clonedCount;
    },

    toggleTeamStatus: async (id: string) => {
      const team = get().teams.find((t) => t.id === id);
      if (!team) return;

      let nextStatus: DailyTeamStatus = 'em_andamento';
      if (team.status === 'em_andamento') nextStatus = 'concluida';
      else if (team.status === 'concluida') nextStatus = 'pendente';
      else if (team.status === 'pendente') nextStatus = 'em_andamento';

      await get().updateTeam(id, { status: nextStatus });
    },

    toggleTeamHidden: async (id: string) => {
      const team = get().teams.find((t) => t.id === id);
      if (!team) return;
      await get().updateTeam(id, { is_hidden: !team.is_hidden });
    },
  };
});
