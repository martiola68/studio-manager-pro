'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { sendEmail } from '@/services/emailService';


type Utente = {
  id: string;
  studio_id: string;
  nome: string | null;
  cognome: string | null;
  email: string | null;
  tipo_rapporto: string | null;
  responsabile_paghe: boolean | null;
  attivo: boolean | null;
};

type Dipendente = {
  id: string;
  studio_id: string;
  utente_id: string;
  codice_ditta: string | null;
  codice_dipendente: string | null;
  codice_soggetto_paghe: string | null;
  numero_rapporto_paghe: string | null;
  nome: string | null;
  cognome: string | null;
  email: string | null;
  orario_giornaliero: number | null;
  data_assunzione: string | null;
  data_cessazione: string | null;
  attivo: boolean | null;
};

type CodicePresenza = {
  codice: string;
  descrizione: string | null;
  tipo: string | null;
  ordine: number | null;
  attivo: boolean | null;
};

type Festivita = {
  data_festivita: string;
  descrizione: string | null;
  tipo: 'nazionale' | 'locale' | 'aziendale' | string | null;
};

type Presenza = {
  id?: string;
  studio_id: string;
  utente_id: string;
  data_presenza: string;
  codice_presenza: string;
  note?: string | null;
  inserito_da?: string | null;

  richiesta_ferie_permessi_id?: string | null;
  generata_da_richiesta_ferie_permessi?: boolean | null;
};

type RichiestaFeriePermessi = {
  id: string;
  studio_id: string;
  utente_id: string;
  tipo_richiesta: 'ferie' | 'permesso' | 'extra';
  tipo_permesso: 'P' | 'PF' | '104' | 'AL' | 'ST' | 'LS' | null;
  ora_richiesta?: string | null;
  ora_fine_extra?: string | null;
  data_inizio: string;
  data_fine: string | null;
  giorni: number | null;
  ore: number | null;
  stato: 'inviata' | 'approvata' | 'rifiutata' | 'revocata';
};

type DayInfo = {
  date: string;
  day: number;
  weekday: number;
  isWeekend: boolean;
  isHoliday: boolean;
  holidayDescription?: string;
};

type RowSummary = {
  pp: number;
  ps: number;
  ferie: number;
  malattia: number;
  festivi: number;
  permessiOre: number;
  permessiPfOre: number;
  allattamentoOre: number;
  permessi104Ore: number;
};

type LooseSupabaseClient = {
  auth: ReturnType<typeof getSupabaseClient>['auth'];
  from: (table: string) => any;
};

function getPresenceErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String(error.message || '');
  }
  return typeof error === 'string' ? error : '';
}

function getBrowserSupabaseClient() {
  if (typeof window === 'undefined') {
    throw new Error('Supabase client disponibile solo nel browser.');
  }

  return getSupabaseClient() as unknown as LooseSupabaseClient;
}

const DEFAULT_NON_WORKDAY_CODE = 'N';

const MIN_YEAR = 2026;
const MIN_MONTH_INDEX = 3; // Aprile

const MONTHS = [
  'Gennaio',
  'Febbraio',
  'Marzo',
  'Aprile',
  'Maggio',
  'Giugno',
  'Luglio',
  'Agosto',
  'Settembre',
  'Ottobre',
  'Novembre',
  'Dicembre',
];

const WEEKDAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];

const PRESENCE_COLORS: Record<string, string> = {
  N: 'bg-gray-100 text-gray-700 border-gray-200',
  F: 'bg-sky-100 text-sky-800 border-sky-200',
  M: 'bg-red-100 text-red-800 border-red-200',
  Pp: 'bg-green-100 text-green-800 border-green-200',
  Ps: 'bg-violet-100 text-violet-800 border-violet-200',
  AL1: 'bg-teal-100 text-teal-800 border-teal-200',
  AL2: 'bg-teal-100 text-teal-800 border-teal-200',
  ST: 'bg-indigo-100 text-indigo-900 border-indigo-300',
  LS: 'bg-cyan-100 text-cyan-900 border-cyan-300',
};

// Unica classificazione per tutti i codici attivi, inclusi quelli a quarti d'ora.
function getPresenceCategory(code: string): string {
  const value = String(code ?? '').trim();
  if (/^PF\d+(?:[.,]\d+)?$/i.test(value)) return 'pf';
  if (/^P\d+(?:[.,]\d+)?\.104$/i.test(value)) return '104';
  if (/^P\d+(?:[.,]\d+)?$/i.test(value)) return 'p';
  if (value === 'ST' || value === 'LS') return value.toLowerCase();
  return value;
}

function getPresenceInlineColors(code: string): React.CSSProperties {
  const category = getPresenceCategory(code);
  const colors: Record<string, { backgroundColor: string; color: string; borderColor: string }> = {
    pf: { backgroundColor: '#fbbf24', color: '#451a03', borderColor: '#b45309' },
    p: { backgroundColor: '#ffedd5', color: '#9a3412', borderColor: '#fdba74' },
    '104': { backgroundColor: '#fce7f3', color: '#9d174d', borderColor: '#f9a8d4' },
    Pp: { backgroundColor: '#dcfce7', color: '#166534', borderColor: '#86efac' },
    Ps: { backgroundColor: '#ede9fe', color: '#5b21b6', borderColor: '#c4b5fd' },
    F: { backgroundColor: '#e0f2fe', color: '#075985', borderColor: '#7dd3fc' },
    M: { backgroundColor: '#fee2e2', color: '#991b1b', borderColor: '#fca5a5' },
    N: { backgroundColor: '#f3f4f6', color: '#374151', borderColor: '#cbd5e1' },
    AL1: { backgroundColor: '#ccfbf1', color: '#115e59', borderColor: '#5eead4' },
    AL2: { backgroundColor: '#ccfbf1', color: '#115e59', borderColor: '#5eead4' },
    st: { backgroundColor: '#e0e7ff', color: '#3730a3', borderColor: '#a5b4fc' },
    ls: { backgroundColor: '#cffafe', color: '#155e75', borderColor: '#67e8f9' },
  };
  return colors[category] ?? { backgroundColor: '#ffffff', color: '#374151', borderColor: '#d1d5db' };
}

function Button({
  children,
  className = '',
  variant,
  disabled,
  ...props
}: any) {
  return (
    <button
      className={`rounded-md border px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
        variant === 'outline'
          ? 'bg-white hover:bg-gray-50'
          : 'bg-blue-600 text-white hover:bg-blue-700'
      } ${className}`}
      disabled={disabled}
      {...props}
    >
      {children}
    </button>
  );
}

function Badge({ children, className = '', variant }: any) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
        variant === 'outline' ? 'bg-white' : 'bg-gray-100'
      } ${className}`}
    >
      {children}
    </span>
  );
}

function Card({ children, className = '' }: any) {
  return (
    <div className={`rounded-lg border bg-white shadow-sm ${className}`}>
      {children}
    </div>
  );
}

function CardHeader({ children, className = '' }: any) {
  return <div className={`p-6 ${className}`}>{children}</div>;
}

function CardTitle({ children, className = '' }: any) {
  return <h3 className={`font-semibold ${className}`}>{children}</h3>;
}

function CardContent({ children, className = '' }: any) {
  return <div className={`p-6 pt-0 ${className}`}>{children}</div>;
}

function pad2(value: number) {
  return String(value).padStart(2, '0');
}

function toDateKey(year: number, monthIndex: number, day: number) {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function getDaysInMonth(year: number, monthIndex: number) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function getEmployeeName(user: Utente | Dipendente) {
  const fullName = `${user.cognome ?? ''} ${user.nome ?? ''}`.trim();
  return fullName || user.email || 'Dipendente';
}

function isPermessoCode(code: string) {
  return /^P\d+(\.\d+)?$/.test(code);
}

function isPermessoPfCode(code: string) {
  return /^PF\d+(?:[.,]\d+)?$/i.test(String(code ?? '').trim());
}

function isPermesso104Code(code: string) {
  return /^P\d+(\.\d+)?\.104$/.test(code);
}

function getPermessoHours(code: string) {
  return Number(code.replace(/^PF/, '').replace(/^P/, '').replace(/\.104$/, ''));
}

function formatHours(value: number) {
  return Number.isInteger(value) ? String(value) : String(value);
}

function buildQuarterHourCodes(suffix = '') {
  const codes: string[] = [];

  for (let minutes = 15; minutes <= 8 * 60; minutes += 15) {
    const hours = minutes / 60;
    codes.push(`P${formatHours(hours)}${suffix}`);
  }

  return codes;
}

function getCellClass(code: string) {
  const category = getPresenceCategory(code);
  if (category === '104') return 'bg-pink-100 text-pink-800 border-pink-200';
  if (category === 'pf') return 'bg-amber-300 text-amber-950 border-amber-500';
  if (category === 'p') return 'bg-orange-100 text-orange-800 border-orange-200';
  return PRESENCE_COLORS[code] ?? 'bg-white text-gray-800 border-gray-200';
}

function getHolidayCellClass(code: string) {
  if (code === 'N') return 'bg-lime-300 text-lime-950 border-lime-500 font-semibold';
  return getCellClass(code);
}

function getTodayKey() {
  const today = new Date();
  return toDateKey(today.getFullYear(), today.getMonth(), today.getDate());
}

function getMaxEditableDateKey() {
  const maxDate = new Date();
  maxDate.setDate(maxDate.getDate() + 1);
  return toDateKey(maxDate.getFullYear(), maxDate.getMonth(), maxDate.getDate());
}

function isBeforeEnabledPeriod(year: number, monthIndex: number) {
  return year < MIN_YEAR || (year === MIN_YEAR && monthIndex < MIN_MONTH_INDEX);
}

function summarize(codes: string[]): RowSummary {
  return codes.reduce<RowSummary>(
    (acc, code) => {
      if (code === 'Pp') acc.pp += 1;
      if (code === 'Ps') acc.ps += 1;
      if (code === 'F') acc.ferie += 1;
      if (code === 'M') acc.malattia += 1;
      if (code === 'N') acc.festivi += 1;
      if (isPermessoCode(code)) acc.permessiOre += getPermessoHours(code);
      if (isPermessoPfCode(code)) acc.permessiPfOre += getPermessoHours(code);
      if (isPermesso104Code(code)) acc.permessi104Ore += getPermessoHours(code);
      if (code === 'AL1') acc.allattamentoOre += 1;
      if (code === 'AL2') acc.allattamentoOre += 2;

      return acc;
    },
    {
      pp: 0,
      ps: 0,
      ferie: 0,
      malattia: 0,
      festivi: 0,
      permessiOre: 0,
      permessiPfOre: 0,
      permessi104Ore: 0,
      allattamentoOre: 0,
    },
  );
}

function escapeXml(value: string | number | null | undefined) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getPresenceHours(code: string, dailyHours: number) {
  if (code === 'Pp' || code === 'Ps' || code === 'F' || code === 'M') {
    return dailyHours;
  }

  if (code === 'AL1') return 1;
  if (code === 'AL2') return 2;

  if (isPermessoCode(code) || isPermessoPfCode(code) || isPermesso104Code(code)) {
    return getPermessoHours(code);
  }

  return 0;
}

function getXmlGiustificativo(code: string) {
  if (code === 'Pp' || code === 'Ps') return '01';
  if (code === 'F') return 'FE';
  if (code === 'M') return 'MA';

  if (code === 'AL1' || code === 'AL2') return 'AL';

  if (isPermessoPfCode(code)) return 'PF';
  if (isPermessoCode(code)) return 'RL';
  if (isPermesso104Code(code)) return 'PG';

  return null;
}

function splitHoursToOreMinuti(hours: number) {
  const safeHours = Math.max(0, hours || 0);
  const totalMinutes = Math.round(safeHours * 60);
  const ore = Math.floor(totalMinutes / 60);
  const minuti = totalMinutes % 60;
  const centesimi = Math.round((minuti / 60) * 100);

  return {
    ore,
    minuti,
    centesimi,
  };
}

function formatHoursMinutes(hours: number) {
  const { ore, minuti } = splitHoursToOreMinuti(hours);
  return `${ore}:${pad2(minuti)}h`;
}

function createXmlMovimento(date: string, giustificativo: string, hours: number) {
  const { ore, minuti, centesimi } = splitHoursToOreMinuti(hours);

  return `      <Movimento>
        <CodGiustificativoRilPres>${escapeXml(giustificativo)}</CodGiustificativoRilPres>
        <CodGiustificativoUfficiale>${escapeXml(giustificativo)}</CodGiustificativoUfficiale>
        <Data>${escapeXml(date)}</Data>
        <NumOre>${ore}</NumOre>
        <NumMinuti>${pad2(minuti)}</NumMinuti>
        <NumMinutiInCentesimi>${pad2(centesimi)}</NumMinutiInCentesimi>
        <GiornoDiRiposo>N</GiornoDiRiposo>
        <GiornoChiusuraStraordinari>N</GiornoChiusuraStraordinari>
      </Movimento>`;
}

function downloadXml(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/xml;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function PresenzePage() {
  
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [monthIndex, setMonthIndex] = useState(now.getMonth());

  const [modalSollecitiOpen, setModalSollecitiOpen] = useState(false);
  const [solleciti, setSolleciti] = useState<any[]>([]);
  const [sendingSolleciti, setSendingSolleciti] = useState(false);

  const [loadingSolleciti, setLoadingSolleciti] = useState(false);

  const [currentUser, setCurrentUser] = useState<Utente | null>(null);
  const [codici, setCodici] = useState<CodicePresenza[]>([]);
  const [festivita, setFestivita] = useState<Festivita[]>([]);
  const [dipendenti, setDipendenti] = useState<Dipendente[]>([]);
  const [richiesteFeriePermessi, setRichiesteFeriePermessi] = useState<RichiestaFeriePermessi[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  // Snapshot del DB, separato dai valori modificati a video.
  const [persistedValues, setPersistedValues] = useState<Record<string, string>>({});
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const [openPanel, setOpenPanel] = useState<'extra' | 'permessi' | 'legenda' | null>(null);
  const [lockedCells, setLockedCells] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);

  const startDate = useMemo(() => toDateKey(year, monthIndex, 1), [year, monthIndex]);

  const endDate = useMemo(
    () => toDateKey(year, monthIndex, getDaysInMonth(year, monthIndex)),
    [year, monthIndex],
  );

  const holidaysByDate = useMemo(() => {
    const map = new Map<string, Festivita>();
    festivita.forEach((item) => map.set(item.data_festivita, item));
    return map;
  }, [festivita]);

const days = useMemo<DayInfo[]>(() => {
  const totalDays = getDaysInMonth(year, monthIndex);

  return Array.from({ length: totalDays }, (_, index) => {
    const day = index + 1;
    const date = toDateKey(year, monthIndex, day);
    const weekday = new Date(year, monthIndex, day).getDay();
    const holiday = holidaysByDate.get(date);

    return {
      date,
      day,
      weekday,
      isWeekend: weekday === 0 || weekday === 6,
      isHoliday: Boolean(holiday),
      holidayDescription: holiday?.descrizione ?? undefined,
    };
  });
}, [year, monthIndex, holidaysByDate]);

  const allowedCodes = useMemo(() => {
    const withoutOldP = codici.filter((item) => item.codice !== 'P' && item.tipo !== 'extra');

    const quarterHourPermessi = buildQuarterHourCodes();
    const quarterHourPermessi104 = buildQuarterHourCodes('.104');

    const requiredOrder = [
      'Pp',
      'Ps',
      'F',
      'M',
      'N',
      ...quarterHourPermessi,
      ...quarterHourPermessi104,
    ];

    const generatedCodes: CodicePresenza[] = requiredOrder.map((codice, index) => ({
      codice,
      descrizione: null,
      tipo:
        codice.includes('.104')
          ? 'permesso_104'
          : codice.startsWith('P') && codice !== 'Pp' && codice !== 'Ps'
            ? 'permesso'
            : null,
      ordine: index,
      attivo: true,
    }));

    const mergedCodes = [
      ...generatedCodes,
      ...withoutOldP.filter(
        (item) => !generatedCodes.some((generated) => generated.codice === item.codice),
      ),
    ];

    return mergedCodes.sort((a, b) => {
      const ai = requiredOrder.indexOf(a.codice);
      const bi = requiredOrder.indexOf(b.codice);

      if (ai !== -1 || bi !== -1) {
        return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
      }

      return (a.ordine ?? 999) - (b.ordine ?? 999) || a.codice.localeCompare(b.codice);
    });
  }, [codici]);

  const isResponsabilePaghe = Boolean(currentUser?.responsabile_paghe);
  const isLockedPeriod = isBeforeEnabledPeriod(year, monthIndex);

  const loadData = useCallback(async () => {
    if (typeof window === 'undefined') return;

    const supabase = getBrowserSupabaseClient();

    setLoading(true);
    setLoadedMonth(null);
    setError(null);
    setSuccess(null);

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;

      const email = sessionData.session?.user?.email;
      if (!email) throw new Error('Sessione non trovata. Effettua nuovamente il login.');

      const userQuery = supabase
        .from('tbutenti')
        .select('id, studio_id, nome, cognome, email, tipo_rapporto, responsabile_paghe, attivo')
        .eq('email', email)
        .eq('attivo', true)
        .single();

      const { data: user, error: userError } = (await userQuery) as unknown as {
        data: Utente | null;
        error: Error | null;
      };

      if (userError) throw userError;
      if (!user) throw new Error('Utente non trovato in tbutenti.');

      const typedUser = user;

      const canAccessPresenze =
        typedUser.tipo_rapporto === 'Dipendente' || typedUser.responsabile_paghe === true;

      if (!canAccessPresenze) {
        setAccessDenied(true);
        setCurrentUser(typedUser);
        setDipendenti([]);
        setRichiesteFeriePermessi([]);
        setValues({});
        return;
      }

      setAccessDenied(false);
      setCurrentUser(typedUser);

      const codiciQuery = supabase
        .from('tbpresenze_codici')
        .select('codice, descrizione, tipo, ordine, attivo')
        .eq('attivo', true)
        .order('ordine', { ascending: true });

     const festivitaQuery = supabase
  .from('tbfestivita')
  .select('data_festivita, descrizione, tipo')
  .gte('data_festivita', startDate)
  .lte('data_festivita', endDate)
  .in('tipo', [
    'nazionale',
    'locale',
    'aziendale',
  ]);

      const dipendentiQuery = typedUser.responsabile_paghe
        ? supabase
            .from('tbdipendenti')
            .select(`
              id,
              studio_id,
              utente_id,
              codice_ditta,
              codice_dipendente,
              codice_soggetto_paghe,
              numero_rapporto_paghe,
              nome,
              cognome,
              email,
              orario_giornaliero,
              data_assunzione,
              data_cessazione,
              attivo
            `)
            .eq('studio_id', typedUser.studio_id)
            .eq('attivo', true)
            .order('cognome', { ascending: true })
            .order('nome', { ascending: true })
        : supabase
            .from('tbdipendenti')
            .select(`
              id,
              studio_id,
              utente_id,
              codice_ditta,
              codice_dipendente,
              codice_soggetto_paghe,
              numero_rapporto_paghe,
              nome,
              cognome,
              email,
              orario_giornaliero,
              data_assunzione,
              data_cessazione,
              attivo
            `)
            .eq('studio_id', typedUser.studio_id)
            .eq('utente_id', typedUser.id)
            .eq('attivo', true);

      const [codiciResult, festivitaResult, dipendentiResult] = (await Promise.all([
        codiciQuery,
        festivitaQuery,
        dipendentiQuery,
      ])) as unknown as [
        { data: CodicePresenza[] | null; error: Error | null },
        { data: Festivita[] | null; error: Error | null },
        { data: Dipendente[] | null; error: Error | null },
      ];

      if (codiciResult.error) throw codiciResult.error;
      if (festivitaResult.error) throw festivitaResult.error;
      if (dipendentiResult.error) throw dipendentiResult.error;

      const loadedDipendenti = ((dipendentiResult.data ?? []) as Dipendente[]).filter(
        (dipendente) =>
          (!dipendente.data_assunzione || dipendente.data_assunzione <= endDate) &&
          (!dipendente.data_cessazione || dipendente.data_cessazione >= startDate),
      );
      const loadedFestivita = (festivitaResult.data ?? []) as Festivita[];

      setCodici((codiciResult.data ?? []) as CodicePresenza[]);
      setFestivita(loadedFestivita);
      setDipendenti(loadedDipendenti);

      const employeeIds = loadedDipendenti.map((item) => item.utente_id);

      if (employeeIds.length === 0) {
        setRichiesteFeriePermessi([]);
        setValues({});
        return;
      }

      // Compatibilita con il database precedente: l'assenza della colonna
      // degli extra NON deve impedire il caricamento delle presenze esistenti.
      const queryRichieste = (withExtra: boolean) => supabase
        .from('tbferie_permessi_richieste')
        .select(withExtra
          ? 'id,studio_id,utente_id,tipo_richiesta,tipo_permesso,ora_richiesta,ora_fine_extra,data_inizio,data_fine,giorni,ore,stato'
          : 'id,studio_id,utente_id,tipo_richiesta,tipo_permesso,ora_richiesta,data_inizio,data_fine,giorni,ore,stato')
        .eq('studio_id', typedUser.studio_id)
        .lte('data_inizio', endDate)
        .in('utente_id', employeeIds)
        .in('stato', ['inviata', 'approvata']);
      let { data: richiesteData, error: richiesteError } = await queryRichieste(true);
      if (richiesteError && /ora_fine_extra|column|schema cache/i.test(richiesteError.message || '')) {
        const fallback = await queryRichieste(false);
        richiesteData = fallback.data as typeof richiesteData;
        richiesteError = fallback.error;
      }
      if (richiesteError) {
        console.error('Richieste payroll non disponibili, carico comunque le presenze:', richiesteError);
        richiesteData = [];
      }

      const loadedRichieste = ((richiesteData ?? []) as RichiestaFeriePermessi[]).filter(
        (richiesta) => (richiesta.data_fine || richiesta.data_inizio) >= startDate ||
          (richiesta.tipo_richiesta === 'extra' && (() => {
            const previous = new Date(startDate + 'T12:00:00');
            previous.setDate(previous.getDate() - 1);
            return richiesta.data_inizio === toDateKey(previous.getFullYear(), previous.getMonth(), previous.getDate());
          })()),
      );
      setRichiesteFeriePermessi(loadedRichieste);

      // Evita il limite di righe di Supabase nella vista di tutti i dipendenti.
      // Al massimo 20 x 31 = 620 righe per richiesta.
      const presenzeData: Presenza[] = [];
      for (let offset = 0; offset < employeeIds.length; offset += 20) {
        const { data, error: presenzeError } = await supabase
          .from('tbpresenze_dipendenti')
          .select('id,studio_id,utente_id,data_presenza,codice_presenza,note,inserito_da,richiesta_ferie_permessi_id,generata_da_richiesta_ferie_permessi')
          .eq('studio_id', typedUser.studio_id)
          .gte('data_presenza', startDate)
          .lte('data_presenza', endDate)
          .in('utente_id', employeeIds.slice(offset, offset + 20));
        if (presenzeError) throw presenzeError;
        presenzeData.push(...((data ?? []) as Presenza[]));
      }

      const progressiveStartDate = toDateKey(MIN_YEAR, MIN_MONTH_INDEX, 1);
      const { data: presenzeStorichePersonaliData, error: presenzeStorichePersonaliError } =
        await supabase
          .from('tbpresenze_dipendenti')
          .select(`
            id,
            studio_id,
            utente_id,
            data_presenza,
            codice_presenza,
            note,
            inserito_da,
            richiesta_ferie_permessi_id,
            generata_da_richiesta_ferie_permessi
          `)
          .eq('studio_id', typedUser.studio_id)
          .eq('utente_id', typedUser.id)
          .gte('data_presenza', progressiveStartDate)
          .lte('data_presenza', endDate);

      if (presenzeStorichePersonaliError) throw presenzeStorichePersonaliError;

      const presenzePerRiepilogo = [
        ...((presenzeStorichePersonaliData ?? []) as Presenza[]),
        ...((presenzeData ?? []) as Presenza[]),
      ];

      const loadedValues: Record<string, string> = {};

     const loadedLockedCells: Record<string, boolean> = {};

presenzePerRiepilogo.forEach((presence: Presenza) => {
  const key = `${presence.utente_id}|${presence.data_presenza}`;

  loadedValues[key] = presence.codice_presenza;

  loadedLockedCells[key] = Boolean(
    presence.generata_da_richiesta_ferie_permessi ||
      presence.richiesta_ferie_permessi_id,
  );
});

      setLockedCells(loadedLockedCells);
      setPersistedValues({ ...loadedValues });
      const loadedHolidaysByDate = new Map<string, Festivita>();
      loadedFestivita.forEach((item) => loadedHolidaysByDate.set(item.data_festivita, item));

      const totalDays = getDaysInMonth(year, monthIndex);
      const monthDaysForDefaults: DayInfo[] = Array.from({ length: totalDays }, (_, index) => {
        const day = index + 1;
        const date = toDateKey(year, monthIndex, day);
        const weekday = new Date(year, monthIndex, day).getDay();
        const holiday = loadedHolidaysByDate.get(date);

        return {
          date,
          day,
          weekday,
          isWeekend: weekday === 0 || weekday === 6,
          isHoliday: Boolean(holiday),
          holidayDescription: holiday?.descrizione ?? undefined,
        };
      });

      const todayKey = getTodayKey();

      loadedDipendenti.forEach((dipendente) => {
        monthDaysForDefaults.forEach((day) => {
          const key = `${dipendente.utente_id}|${day.date}`;

          if (!loadedValues[key] && day.date <= todayKey && (day.isWeekend || day.isHoliday)) {
            loadedValues[key] = DEFAULT_NON_WORKDAY_CODE;
          }
        });
      });

      setValues(loadedValues);
      setLoadedMonth(startDate);
    } catch (err) {
      const message =
        getPresenceErrorMessage(err) || 'Errore durante il caricamento delle presenze.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [endDate, monthIndex, startDate, year]);

  useEffect(() => {
    loadData();
  }, [loadData]);

const canEditEmployee = (utenteId: string) => {
  return currentUser?.id === utenteId;
};

  const handleChange = (utenteId: string, date: string, code: string) => {
    if (!canEditEmployee(utenteId) || saving || loading || loadedMonth !== startDate) return;

    setSuccess(null);
    setValues((prev) => ({ ...prev, [`${utenteId}|${date}`]: code }));
  };

const getCode = (utenteId: string, day: DayInfo) => {
  const dipendente = dipendenti.find((item) => item.utente_id === utenteId);

  if (
    (dipendente?.data_assunzione && day.date < dipendente.data_assunzione) ||
    (dipendente?.data_cessazione && day.date > dipendente.data_cessazione)
  ) {
    return '';
  }

  const savedCode = values[`${utenteId}|${day.date}`];

  if (savedCode) {
    return savedCode;
  }

  if (day.isWeekend || day.isHoliday) {
    return DEFAULT_NON_WORKDAY_CODE;
  }

  return '';
};

  const getSummaryForEmployee = (utenteId: string) => {
    return summarize(days.map((day) => getCode(utenteId, day)));
  };

  const riepilogoPermessi = useMemo(() => {
    const totale = {
      pRichiesto: 0,
      pMese: 0,
      pTotale: 0,
      pfRichiesto: 0,
      pfMese: 0,
      pfTotale: 0,
      l104Richiesto: 0,
      l104Mese: 0,
      l104Totale: 0,
      alRichiesto: 0,
      alMese: 0,
      alTotale: 0,
      ferieRichieste: 0,
      feriePrese: 0,
      ferieTotali: 0,
      extraStOre: 0,
      extraLsOre: 0,
    };

    // Extra approvati nel mese selezionato: totali di studio,
    // indipendenti dal riepilogo progressivo personale.
    richiesteFeriePermessi.forEach((richiesta) => {
      if (richiesta.tipo_richiesta !== 'extra' || richiesta.stato !== 'approvata') return;
      if (richiesta.data_inizio < startDate || richiesta.data_inizio > endDate) return;
      if (richiesta.tipo_permesso === 'ST') totale.extraStOre += Number(richiesta.ore || 0);
      if (richiesta.tipo_permesso === 'LS') totale.extraLsOre += Number(richiesta.ore || 0);
    });

    if (!currentUser?.id) return totale;

    const progressiveStartDate = toDateKey(MIN_YEAR, MIN_MONTH_INDEX, 1);

    Object.entries(values).forEach(([key, code]) => {
      const separatorIndex = key.indexOf('|');
      if (separatorIndex === -1) return;

      const utenteId = key.slice(0, separatorIndex);
      const data = key.slice(separatorIndex + 1);

      if (utenteId !== currentUser.id) return;
      if (data < progressiveStartDate || data > endDate) return;

      const summary = summarize([code]);
      const isMeseSelezionato = data >= startDate;

      if (isMeseSelezionato) {
        totale.pMese += summary.permessiOre;
        totale.pfMese += summary.permessiPfOre;
        totale.l104Mese += summary.permessi104Ore;
        totale.alMese += summary.allattamentoOre;
        totale.feriePrese += summary.ferie;
      } else {
        totale.pRichiesto += summary.permessiOre;
        totale.pfRichiesto += summary.permessiPfOre;
        totale.l104Richiesto += summary.permessi104Ore;
        totale.alRichiesto += summary.allattamentoOre;
        totale.ferieRichieste += summary.ferie;
      }
    });

    totale.pTotale = totale.pRichiesto + totale.pMese;
    totale.pfTotale = totale.pfRichiesto + totale.pfMese;
    totale.l104Totale = totale.l104Richiesto + totale.l104Mese;
    totale.alTotale = totale.alRichiesto + totale.alMese;
    totale.ferieTotali = totale.ferieRichieste + totale.feriePrese;

    return totale;
  }, [currentUser?.id, endDate, startDate, values, richiesteFeriePermessi]);

const validateRequiredWorkdays = () => {
  const today = new Date();
  const todayKey = getTodayKey();

  const editableDipendenti = dipendenti.filter((dipendente) =>
    canEditEmployee(dipendente.utente_id),
  );

  const getFridayOfWeek = (date: Date) => {
    const d = new Date(date);
    const weekday = d.getDay(); // Dom 0, Lun 1, ..., Ven 5
    const diffToFriday = 5 - weekday;
    d.setDate(d.getDate() + diffToFriday);
    d.setHours(0, 0, 0, 0);
    return d;
  };

  const currentWeekFriday = getFridayOfWeek(today);

  for (const dipendente of editableDipendenti) {
    const missingDays = days.filter((day) => {
      const dayDate = new Date(day.date);
      dayDate.setHours(0, 0, 0, 0);

      if (day.date > todayKey) return false;
      if (day.isWeekend || day.isHoliday) return false;
      if (dipendente.data_assunzione && day.date < dipendente.data_assunzione) return false;
      if (dipendente.data_cessazione && day.date > dipendente.data_cessazione) return false;

      const fridayOfDayWeek = getFridayOfWeek(dayDate);

      // La settimana diventa obbligatoria solo dal venerdì della stessa settimana
      if (currentWeekFriday < fridayOfDayWeek) return false;

      // Se oggi non è ancora venerdì, non controllo la settimana corrente
      if (today.getDay() < 5 && fridayOfDayWeek.getTime() === currentWeekFriday.getTime()) {
        return false;
      }

      const code = getCode(dipendente.utente_id, day);
      return !code;
    });

    if (missingDays.length > 0) {
      throw new Error(
        `Compila le presenze settimanali obbligatorie per ${getEmployeeName(
          dipendente,
        )}. Giorni mancanti: ${missingDays.map((day) => day.day).join(', ')}.`,
      );
    }
  }
};

  const saveMonth = async () => {
    if (!currentUser || saving || loading || loadedMonth !== startDate || isLockedPeriod) return;

    const supabase = getBrowserSupabaseClient();

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      validateRequiredWorkdays();

      const overLimitEmployee = dipendenti.find((dipendente) => {
        if (!canEditEmployee(dipendente.utente_id)) return false;
        const summary = getSummaryForEmployee(dipendente.utente_id);

        return summary.permessi104Ore > 24;
      });

      if (overLimitEmployee) {
        const summary = getSummaryForEmployee(overLimitEmployee.utente_id);
        throw new Error(
          `Limite permessi L.104 superato per ${getEmployeeName(
            overLimitEmployee,
         )}: ${formatHoursMinutes(summary.permessi104Ore)} su massimo 24:00h mensili.`,
        );
      }

      // Scrive solo le differenze, mai le righe generate da richieste approvate.
      const employee = dipendenti.find((dipendente) => canEditEmployee(dipendente.utente_id));
      if (!employee) return;
      const changes: { date: string; before: string; after: string }[] = [];
      const maxEditableDateKey = getMaxEditableDateKey();
      for (const day of days) {
        const key = `${employee.utente_id}|${day.date}`;
        if (day.date > maxEditableDateKey || lockedCells[key]) continue;
        if (employee.data_assunzione && day.date < employee.data_assunzione) continue;
        if (employee.data_cessazione && day.date > employee.data_cessazione) continue;
        const before = persistedValues[key] || '';
        const after = getCode(employee.utente_id, day) || '';
        if (before !== after) changes.push({ date: day.date, before, after });
      }
      if (!changes.length) {
        setSuccess('Nessuna modifica da salvare.');
        return;
      }

      const scope = () => supabase.from('tbpresenze_dipendenti');
      const readBack = async () => {
        const { data, error: readError } = await scope()
          .select('data_presenza,codice_presenza,richiesta_ferie_permessi_id,generata_da_richiesta_ferie_permessi')
          .eq('studio_id', currentUser.studio_id)
          .eq('utente_id', employee.utente_id)
          .gte('data_presenza', startDate)
          .lte('data_presenza', endDate);
        if (readError) throw readError;
        return new Map<string, Presenza>(
          ((data ?? []) as Presenza[]).map((row) => [row.data_presenza, row]),
        );
      };

      // Protegge da modifiche concorrenti e richieste approvate nel frattempo.
      const existing = await readBack();
      for (const change of changes) {
        const row = existing.get(change.date);
        if (row?.generata_da_richiesta_ferie_permessi || row?.richiesta_ferie_permessi_id ||
            (row?.codice_presenza || '') !== change.before) {
          throw new Error(`La presenza del ${change.date} è stata modificata nel frattempo. Premi Aggiorna prima di riprovare.`);
        }
      }

      const timestamp = new Date().toISOString();
      let writeError: unknown = null;
      try {
        const inserts = changes.filter((change) => !change.before && change.after);
        if (inserts.length) {
          const { data, error: insertError } = await scope()
            .insert(inserts.map((change) => ({
              studio_id: currentUser.studio_id,
              utente_id: employee.utente_id,
              data_presenza: change.date,
              codice_presenza: change.after,
              inserito_da: currentUser.id,
              updated_at: timestamp,
            })))
            .select('data_presenza,codice_presenza');
          if (insertError) throw insertError;
          if (!data || data.length !== inserts.length) {
            throw new Error('Il database non ha confermato tutte le nuove presenze.');
          }
        }

        for (const change of changes.filter((item) => item.before)) {
          const mutation = change.after
            ? scope().update({
                codice_presenza: change.after,
                inserito_da: currentUser.id,
                updated_at: timestamp,
              })
            : scope().delete();
          const { data, error: mutationError } = await mutation
            .eq('studio_id', currentUser.studio_id)
            .eq('utente_id', employee.utente_id)
            .eq('data_presenza', change.date)
            .eq('codice_presenza', change.before)
            // I record legacy possono avere il flag NULL, non soltanto false.
            .or('generata_da_richiesta_ferie_permessi.is.null,generata_da_richiesta_ferie_permessi.eq.false')
            .is('richiesta_ferie_permessi_id', null)
            .select('data_presenza,codice_presenza');
          if (mutationError) throw mutationError;
          if (!data || data.length !== 1) {
            throw new Error(`Il database non ha confermato la modifica del ${change.date}. Verifica i permessi o aggiorna il mese.`);
          }
        }
      } catch (err) {
        writeError = err;
      }

      // Rilettura reale del mese: conferma solo i valori effettivamente persistiti.
      const actual = await readBack();
      const confirmed: Record<string, string> = {};
      const notSaved: string[] = [];
      for (const change of changes) {
        const code = actual.get(change.date)?.codice_presenza || '';
        if (code === change.after) {
          confirmed[`${employee.utente_id}|${change.date}`] = code;
        } else {
          notSaved.push(change.date);
        }
      }
      setPersistedValues((previous) => ({ ...previous, ...confirmed }));

      if (writeError || notSaved.length) {
        const detail = writeError ? getPresenceErrorMessage(writeError) : '';
        throw new Error(
          [notSaved.length ? `Presenze non confermate: ${notSaved.join(', ')}.` : '',
           detail, 'Le modifiche non confermate restano a video; verifica e riprova.']
            .filter(Boolean).join(' '),
        );
      }

      setSuccess('Presenze del mese salvate e verificate correttamente.');
    } catch (err) {
      const message =
        getPresenceErrorMessage(err) || 'Errore durante il salvataggio delle presenze.';
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  const exportZucchettiXml = () => {
    if (!isResponsabilePaghe) {
      setError('Export XML Paghe disponibile solo per i responsabili paghe.');
      return;
    }

    const dipendentiConCodici = dipendenti.filter((dipendente) => {
      const codiceDitta = dipendente.codice_ditta?.trim();
      const codiceDipendente =
        dipendente.codice_soggetto_paghe?.trim() || dipendente.codice_dipendente?.trim();

      return Boolean(codiceDitta && codiceDipendente);
    });

    if (dipendentiConCodici.length === 0) {
      setError(
        'Nessun dipendente esportabile. Verifica codice ditta e codice dipendente/soggetto paghe.',
      );
      return;
    }

    const dipendentiPerAzienda = dipendentiConCodici.reduce<Record<string, Dipendente[]>>(
      (acc, dipendente) => {
        const codiceDitta = dipendente.codice_ditta?.trim() || '';
        if (!acc[codiceDitta]) acc[codiceDitta] = [];
        acc[codiceDitta].push(dipendente);
        return acc;
      },
      {},
    );

    Object.entries(dipendentiPerAzienda).forEach(([codiceDitta, dipendentiAzienda]) => {
      const dipendentiXml = dipendentiAzienda
        .map((dipendente) => {
          const codiceDipendente =
            dipendente.codice_soggetto_paghe?.trim() ||
            dipendente.codice_dipendente?.trim() ||
            '';

          const dailyHours = Number(dipendente.orario_giornaliero ?? 8);

          const extraMovimenti = richiesteFeriePermessi.filter(r =>
            r.utente_id === dipendente.utente_id && r.tipo_richiesta === 'extra' && r.stato === 'approvata' &&
            (r.tipo_permesso === 'ST' || r.tipo_permesso === 'LS')
          ).flatMap(r => {
            const from = r.ora_richiesta?.slice(0, 5) || '';
            const to = r.ora_fine_extra?.slice(0, 5) || '';
            if (!/^\d{2}:\d{2}$/.test(from) || !/^\d{2}:\d{2}$/.test(to)) return [];
            const a = Number(from.slice(0, 2)) * 60 + Number(from.slice(3));
            const b = Number(to.slice(0, 2)) * 60 + Number(to.slice(3));
            if (a === b) return [];
            const crossesMidnight = b < a;
            const firstMinutes = crossesMidnight ? 1440 - a : b - a;
            const result: string[] = [];
            if (r.data_inizio >= startDate && r.data_inizio <= endDate)
              result.push(createXmlMovimento(r.data_inizio, r.tipo_permesso!, firstMinutes / 60));
            if (crossesMidnight && b > 0) {
              const next = new Date(r.data_inizio + 'T12:00:00');
              next.setDate(next.getDate() + 1);
              const date = toDateKey(next.getFullYear(), next.getMonth(), next.getDate());
              if (date >= startDate && date <= endDate)
                result.push(createXmlMovimento(date, r.tipo_permesso!, b / 60));
            }
            return result;
          }).join('\n');

          const movimenti = days
            .flatMap((day) => {
              let code = getCode(dipendente.utente_id, day);

              if (!code && (day.isWeekend || day.isHoliday)) {
                code = DEFAULT_NON_WORKDAY_CODE;
              }

              if (!code) return [];

              const movements: string[] = [];
             const isPermesso = isPermessoCode(code);
const isPermessoPf = isPermessoPfCode(code);
const isPermesso104 = isPermesso104Code(code);
const isAllattamento = code === 'AL1' || code === 'AL2';

if (isPermesso || isPermessoPf || isPermesso104 || isAllattamento) {
                const orePermesso = getPresenceHours(code, dailyHours);
                const oreLavorate = Math.max(0, dailyHours - orePermesso);

                if (oreLavorate > 0) {
                  movements.push(createXmlMovimento(day.date, '01', oreLavorate));
                }

                movements.push(
                 createXmlMovimento(
  day.date,
  isAllattamento ? 'AL' : isPermesso104 ? 'PG' : isPermessoPf ? 'PF' : 'RL',
  orePermesso,
),
                );

                return movements;
              }

              const giustificativo = getXmlGiustificativo(code);
              if (!giustificativo) return [];

              const hours = getPresenceHours(code, dailyHours);
              movements.push(createXmlMovimento(day.date, giustificativo, hours));

              return movements;
            })
            .join('\n');

          return `  <Dipendente CodAziendaUfficiale="${escapeXml(
            codiceDitta,
          )}" CodDipendenteUfficiale="${escapeXml(codiceDipendente)}">
    <Movimenti GenerazioneAutomaticaDaTeorico="N">
${movimenti}
${extraMovimenti}
    </Movimenti>
  </Dipendente>`;
        })
        .join('\n');

      const xml = `<Fornitura>
${dipendentiXml}
</Fornitura>
`;

      downloadXml(`presenze_paghe_${codiceDitta}_${year}_${pad2(monthIndex + 1)}.xml`, xml);
    });
  };

  return (
    <>
      <Head>
        <title>Presenze dipendenti</title>
      </Head>

      <div className="mx-auto flex max-w-[1800px] flex-col gap-4 p-4">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Presenze dipendenti</h1>
            <p className="text-sm text-muted-foreground">
              Riepilogo operativo mensile per payroll, senza gestione saldi ferie o permessi.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isResponsabilePaghe ? (
              <Badge variant="secondary">Responsabile paghe</Badge>
            ) : (
              <Badge variant="outline">Vista dipendente</Badge>
            )}

           {currentUser?.tipo_rapporto === "Dipendente" && (
  <Button
    variant="outline"
    onClick={() => {
      window.location.href = '/presenze/richiesta-ferie-permessi';
    }}
  >
    Richiesta ferie/permessi/extra
  </Button>
)}
            
   <Button variant="outline" onClick={loadData} disabled={loading || saving}>
  Aggiorna
</Button>

{isResponsabilePaghe && (
  <Button
    variant="outline"
    onClick={() => {
      window.location.href = "/presenze/ferie-permessi";
    }}
  >
    Gestione ferie/permessi/extra
  </Button>
)}

{isResponsabilePaghe && (
  <Button
    variant="outline"
   onClick={async () => {
  try {
    setError(null);
    setSuccess(null);
    setLoadingSolleciti(true);

        const res = await fetch("/api/presenze/sollecita-compilazione", {
          method: "POST",
        });

        const data = await res.json();

        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || "Errore recupero dipendenti da sollecitare");
        }

        setSolleciti(
          (data.dipendenti || []).map((d: any) => ({
            ...d,
            selezionato: true,
            livello: d.livello || (d.mancanti >= 3 ? "urgente" : "normale"),
          }))
        );

        setModalSollecitiOpen(true);
    } catch (err: any) {
    setError(err?.message || "Errore recupero solleciti");
  } finally {
    setLoadingSolleciti(false);
  }
}}
  >
    Sollecita compilazione
  </Button>
)}
            
            <Button
              variant="outline"
              onClick={exportZucchettiXml}
              disabled={loading || dipendenti.length === 0 || !isResponsabilePaghe}
            >
              Export XML Paghe
            </Button>

            <Button
              onClick={saveMonth}
              disabled={
                loading ||
                saving ||
                isLockedPeriod ||
                loadedMonth !== startDate ||
                !dipendenti.some((dipendente) => canEditEmployee(dipendente.utente_id))
              }
            >
              {saving ? 'Salvataggio...' : 'Salva mese'}
            </Button>
          </div>
        </div>

        {isLockedPeriod && (
          <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            La gestione presenze è attiva solo a partire da Aprile 2026.
          </div>
        )}

        <Card className="payroll-presenze-periodo-card">
          <div className="p-3 sm:p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <h3 className="self-center text-sm font-semibold">Periodo</h3>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[180px]">
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Mese
                  </label>
                  <select
  disabled={loading || saving}
  value={String(monthIndex)}
  onChange={(e) => setMonthIndex(Number(e.target.value))}
  className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
>
  {MONTHS.map((month, index) => (
    <option key={month} value={String(index)}>
      {month}
    </option>
  ))}
</select>
                </div>

                <div className="w-[120px]">
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Anno
                  </label>
                 <select
  disabled={loading || saving}
  value={String(year)}
  onChange={(e) => setYear(Number(e.target.value))}
  className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
>
  {Array.from({ length: 7 }, (_, index) => now.getFullYear() - 3 + index).map((item) => (
    <option key={item} value={String(item)}>
      {item}
    </option>
  ))}
</select>
                </div>
              </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {([
                  ['extra', 'Riepilogo extra (ST + LS)'],
                  ['permessi', 'Riepilogo permessi e ferie'],
                  ['legenda', 'Legenda e istruzioni'],
                ] as const).map(([panel, label]) => (
                  <button
                    key={panel}
                    type="button"
                    aria-expanded={openPanel === panel}
                    aria-controls={`presenze-panel-${panel}`}
                    onClick={() => setOpenPanel((previous) => previous === panel ? null : panel)}
                    className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium ${openPanel === panel ? 'border-sky-400 bg-sky-100 text-sky-900' : 'border-slate-300 bg-white hover:bg-slate-50'}`}
                  >
                    {label}
                    <span aria-hidden="true" className={`inline-block transition-transform ${openPanel === panel ? 'rotate-180' : ''}`}>▾</span>
                  </button>
                ))}
              </div>
            </div>
            <div id="presenze-panel-extra" hidden={openPanel !== 'extra'}>
            <div className="mt-3 rounded-lg border-2 border-indigo-300 bg-indigo-50 px-4 py-3" data-testid="payroll-extra-summary">
              <div className="mb-2 text-sm font-bold text-indigo-950">Riepilogo extra del mese (ST + LS)</div>
              <div className="flex flex-wrap gap-5 text-sm text-indigo-950">
                <span><strong>ST straordinario:</strong> {formatHoursMinutes(riepilogoPermessi.extraStOre)}</span>
                <span><strong>LS supplementare:</strong> {formatHoursMinutes(riepilogoPermessi.extraLsOre)}</span>
                <span><strong>Totale extra:</strong> {formatHoursMinutes(riepilogoPermessi.extraStOre + riepilogoPermessi.extraLsOre)}</span>
              </div>
            </div>
            </div>
            <div id="presenze-panel-permessi" hidden={openPanel !== 'permessi'}>
              <div className="mt-3 flex flex-wrap gap-2">
                <div className="min-w-[175px] rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 shadow-sm">
                  <div className="text-xs font-semibold text-orange-900">Permesso P</div>
                  <div className="mt-1 grid grid-cols-3 gap-2">
                    <div>
                      <div className="text-[9px] uppercase leading-tight text-orange-700">Già richiesti</div>
                      <div className="text-sm font-bold text-orange-950">{formatHoursMinutes(riepilogoPermessi.pRichiesto)}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-[9px] uppercase leading-tight text-orange-700">In corso</div>
                      <div className="text-sm font-bold text-orange-950">{formatHoursMinutes(riepilogoPermessi.pMese)}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[9px] uppercase leading-tight text-orange-700">Tot. usufruiti</div>
                      <div className="text-sm font-bold text-orange-950">{formatHoursMinutes(riepilogoPermessi.pTotale)}</div>
                    </div>
                  </div>
                </div>

                <div className="min-w-[175px] rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 shadow-sm">
                  <div className="text-xs font-semibold text-amber-900">Permesso PF</div>
                  <div className="mt-1 grid grid-cols-3 gap-2">
                    <div>
                      <div className="text-[9px] uppercase leading-tight text-amber-700">Già richiesti</div>
                      <div className="text-sm font-bold text-amber-950">{formatHoursMinutes(riepilogoPermessi.pfRichiesto)}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-[9px] uppercase leading-tight text-amber-700">In corso</div>
                      <div className="text-sm font-bold text-amber-950">{formatHoursMinutes(riepilogoPermessi.pfMese)}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[9px] uppercase leading-tight text-amber-700">Tot. usufruiti</div>
                      <div className="text-sm font-bold text-amber-950">{formatHoursMinutes(riepilogoPermessi.pfTotale)}</div>
                    </div>
                  </div>
                </div>

                <div className="min-w-[175px] rounded-lg border border-pink-200 bg-pink-50 px-3 py-2 shadow-sm">
                  <div className="text-xs font-semibold text-pink-900">Permesso L.104</div>
                  <div className="mt-1 grid grid-cols-3 gap-2">
                    <div>
                      <div className="text-[9px] uppercase leading-tight text-pink-700">Già richiesti</div>
                      <div className="text-sm font-bold text-pink-950">{formatHoursMinutes(riepilogoPermessi.l104Richiesto)}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-[9px] uppercase leading-tight text-pink-700">In corso</div>
                      <div className="text-sm font-bold text-pink-950">{formatHoursMinutes(riepilogoPermessi.l104Mese)}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[9px] uppercase leading-tight text-pink-700">Tot. usufruiti</div>
                      <div className="text-sm font-bold text-pink-950">{formatHoursMinutes(riepilogoPermessi.l104Totale)}</div>
                    </div>
                  </div>
                </div>

                <div className="min-w-[175px] rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 shadow-sm">
                  <div className="text-xs font-semibold text-teal-900">Allattamento AL</div>
                  <div className="mt-1 grid grid-cols-3 gap-2">
                    <div>
                      <div className="text-[9px] uppercase leading-tight text-teal-700">Già richiesti</div>
                      <div className="text-sm font-bold text-teal-950">{formatHoursMinutes(riepilogoPermessi.alRichiesto)}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-[9px] uppercase leading-tight text-teal-700">In corso</div>
                      <div className="text-sm font-bold text-teal-950">{formatHoursMinutes(riepilogoPermessi.alMese)}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[9px] uppercase leading-tight text-teal-700">Tot. usufruiti</div>
                      <div className="text-sm font-bold text-teal-950">{formatHoursMinutes(riepilogoPermessi.alTotale)}</div>
                    </div>
                  </div>
                </div>

                <div className="min-w-[175px] rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 shadow-sm">
                  <div className="text-xs font-semibold text-sky-900">Ferie</div>
                  <div className="mt-1 grid grid-cols-3 gap-2">
                    <div>
                      <div className="text-[9px] uppercase leading-tight text-sky-700">Già richiesti</div>
                      <div className="text-sm font-bold text-sky-950">{riepilogoPermessi.ferieRichieste} gg</div>
                    </div>
                    <div className="text-center">
                      <div className="text-[9px] uppercase leading-tight text-sky-700">In corso</div>
                      <div className="text-sm font-bold text-sky-950">{riepilogoPermessi.feriePrese} gg</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[9px] uppercase leading-tight text-sky-700">Tot. usufruiti</div>
                      <div className="text-sm font-bold text-sky-950">{riepilogoPermessi.ferieTotali} gg</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div id="presenze-panel-legenda" hidden={openPanel !== 'legenda'}>
            <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground">
                <Badge className="border bg-green-100 text-green-800 hover:bg-green-100">
                  P ufficio
                </Badge>
                <Badge className="border bg-violet-100 text-violet-800 hover:bg-violet-100">
                  SW smart working
                </Badge>
                <Badge className="border bg-sky-100 text-sky-800 hover:bg-sky-100">
                  F ferie
                </Badge>
                <Badge className="border bg-red-100 text-red-800 hover:bg-red-100">
                  M malattia
                </Badge>
                <Badge className="border bg-gray-100 text-gray-700 hover:bg-gray-100">
                  N non lavorativo
                </Badge>
                <Badge className="border bg-orange-100 text-orange-800 hover:bg-orange-100">
                  P0.25-P8 permessi
                </Badge>
                <Badge className="border bg-amber-100 text-amber-900 hover:bg-amber-100">
                  PF0.25-PF8 permessi PF
                </Badge>
                <Badge className="border bg-indigo-100 text-indigo-900 hover:bg-indigo-100">ST straordinario</Badge>
                <Badge className="border bg-cyan-100 text-cyan-900 hover:bg-cyan-100">LS supplementare</Badge>
                <Badge className="border bg-teal-100 text-teal-800 hover:bg-teal-100">
                AL1/AL2 allattamento
                </Badge>
                <Badge className="border bg-pink-100 text-pink-800 hover:bg-pink-100">
                  P0.25.104-P8.104 L.104
                </Badge>
            </div>

            <div className="mt-3 rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
 <p>
  Per i permessi orari è sufficiente inserire il codice del permesso
  (es. <strong>P2</strong>, <strong>PF2</strong>, <strong>P4</strong>, <strong>P1.104</strong>,
  <strong> AL1</strong>, <strong>AL2</strong>).
  Il sistema calcola automaticamente sia le ore di permesso sia le ore lavorate residue
  ai fini dell’elaborazione payroll ed export paghe.
</p>

<p className="mt-2">
  <strong>AL1</strong> = allattamento 1 ora. <strong>AL2</strong> = allattamento 2 ore,
  consentito solo se l’orario giornaliero del dipendente è almeno 8 ore.
</p>
  <p className="mt-2 text-[15px] font-bold text-blue-950">
    Sabati, domeniche e festivi vengono compilati automaticamente come non lavorativi.
  </p>
</div>
            </div>
          </div>
        </Card>

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </div>
        )}

        {success && (
          <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
            {success}
          </div>
        )}

        <Card className="payroll-presenze-mese-card">
          <CardHeader className="!p-3 sm:!px-4">
            <CardTitle className="text-base">
              {MONTHS[monthIndex]} {year}
            </CardTitle>
          </CardHeader>
          <CardContent className="payroll-presenze-mese-content !px-3 !pb-3 sm:!px-4">
            {loading ? (
              <div className="py-8 text-center text-sm text-muted-foreground">
                Caricamento presenze...
              </div>
            ) : accessDenied ? (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-6 text-center text-sm text-amber-900">
                Accesso non consentito: il modulo presenze è disponibile solo per utenti con rapporto Dipendente.
              </div>
            ) : dipendenti.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted-foreground">
                Nessun dipendente trovato.
              </div>
            ) : (

<div className="payroll-presenze-grid-scroll w-full overflow-auto rounded-md border" role="region" aria-label="Presenze dipendenti: scorrimento verticale e orizzontale" tabIndex={0}>
  <div
    className="min-w-max text-xs"
    style={{
      display: 'grid',
      gridTemplateColumns: `220px repeat(${days.length + 10}, 88px)`,
    }}
  >
    <div className="sticky left-0 top-0 z-50 border-b bg-background px-2 py-2 font-medium text-muted-foreground">
      Dipendente
    </div>

    {days.map((day) => (
      <div
        key={day.date}
        title={day.holidayDescription}
        className={`sticky top-0 z-40 border-b px-2 py-2 text-center font-medium ${
          day.isHoliday
            ? 'bg-lime-200 text-lime-950'
            : day.isWeekend
              ? 'bg-gray-50 text-gray-500'
              : 'bg-background'
        }`}
      >
        <div className="flex flex-col items-center leading-tight">
          <span className="text-[11px] uppercase">{WEEKDAYS_SHORT[day.weekday]}</span>
          <span className="text-sm font-semibold">{day.day}</span>
          {day.isHoliday && <span className="text-[10px]">fest.</span>}
        </div>
      </div>
    ))}

{[
  { top: 'Tot.', bottom: 'P' },
  { top: 'Tot.', bottom: 'SW' },
  { top: 'Tot.', bottom: 'F' },
  { top: 'Tot.', bottom: 'M' },
  { top: 'Tot.', bottom: 'N' },
   { top: 'Tot.', bottom: 'Perm.' },
  { top: 'Tot.', bottom: 'AL' },
  { top: 'Tot.', bottom: 'L.104' },
  { top: 'Extra', bottom: 'ST' },
  { top: 'Extra', bottom: 'LS' },  
].map((item) => (
  <div
    key={item.bottom}
    className="sticky top-0 z-40 border-b bg-background h-[64px] flex flex-col items-center justify-center text-center"
  >
    <div className="text-[10px] uppercase tracking-wide text-muted-foreground leading-none">
      {item.top}
    </div>

    <div className="mt-1 text-xs font-semibold leading-none">
      {item.bottom}
    </div>
  </div>
))}
    
    {dipendenti.map((dipendente) => {
      const summary = getSummaryForEmployee(dipendente.utente_id);
      const approvedExtra = (kind: 'ST' | 'LS') => richiesteFeriePermessi.filter(r => r.utente_id === dipendente.utente_id && r.tipo_richiesta === 'extra' && r.stato === 'approvata' && r.tipo_permesso === kind).reduce((sum, r) => sum + Number(r.ore || 0), 0);

      return (
        <div key={dipendente.utente_id} className="contents">
          <div className="sticky left-0 z-30 border-b bg-background px-2 py-2 font-medium shadow-sm">
            <div className="flex flex-col">
              <span>{getEmployeeName(dipendente)}</span>
              <span className="text-[11px] font-normal text-muted-foreground">
                {dipendente.email}
              </span>
            </div>
          </div>

          {days.map((day) => {
            const code = getCode(dipendente.utente_id, day);
            const dailyExtras = richiesteFeriePermessi.filter(r => r.utente_id === dipendente.utente_id && r.tipo_richiesta === 'extra' && r.stato === 'approvata' && r.data_inizio === day.date);

const todayKey = getTodayKey();

const maxEditableDateKey = getMaxEditableDateKey();

const isFutureDay = day.date > maxEditableDateKey;

          const isLockedByRequest =
          lockedCells[`${dipendente.utente_id}|${day.date}`];

            return (
              <div
                key={`${dipendente.utente_id}-${day.date}`}
                className="border-b p-1 text-center"
              >
                <style jsx>{`
                  select[data-payroll-code-category="pf"],
                  select[data-payroll-code-category="pf"]:disabled {
                    background: #fbbf24 !important;
                    background-color: #fbbf24 !important;
                    color: #451a03 !important;
                    border-color: #b45309 !important;
                    opacity: 1 !important;
                    -webkit-text-fill-color: #451a03 !important;
                  }
                `}</style>
                <select
        disabled={
  isLockedPeriod ||
  saving ||
  loadedMonth !== startDate ||
  Boolean(dipendente.data_assunzione && day.date < dipendente.data_assunzione) ||
  Boolean(dipendente.data_cessazione && day.date > dipendente.data_cessazione) ||
  !canEditEmployee(dipendente.utente_id) ||
  isLockedByRequest ||
  isFutureDay ||
  day.isWeekend ||
  day.isHoliday
}
                  value={code}
                  onChange={(event) =>
                    handleChange(dipendente.utente_id, day.date, event.target.value)
                  }
                  title={
  isFutureDay
    ? 'È possibile compilare le presenze fino al giorno successivo a quello corrente.'
    : isLockedByRequest
      ? 'Presenza generata da richiesta ferie/permessi approvata. Usa Revoca.'
      : day.holidayDescription
}
  data-payroll-code-category={getPresenceCategory(code)}
                  style={{ ...getPresenceInlineColors(code), ...(isPermessoPfCode(code) ? { borderWidth: 2, fontWeight: 700 } : {}) }}
  className={`h-8 w-[82px] rounded-md border px-2 text-xs outline-none ${
  isLockedByRequest || isFutureDay
    ? 'cursor-not-allowed opacity-60'
    : ''
} ${                    code
                      ? day.isHoliday
                        ? getHolidayCellClass(code)
                        : getCellClass(code)
                      : day.date <= getMaxEditableDateKey()
                        ? 'bg-yellow-50 text-gray-700 border-yellow-300'
                        : 'bg-white text-gray-400 border-gray-200'
                  }`}
                >
                  <option value="">-</option>
                  {allowedCodes.map((item) => (
                   <option key={item.codice} value={item.codice}>
                  {item.codice === "Pp"
                  ? "P"
                  : item.codice === "Ps"
                      ? "SW"
                    : item.codice}
                  </option>
                  ))}
                </select>
                {dailyExtras.map(extra => <div key={extra.id} className={extra.tipo_permesso === 'ST' ? 'mt-0.5 rounded bg-indigo-100 text-indigo-900' : 'mt-0.5 rounded bg-cyan-100 text-cyan-900'} title={String(extra.ora_richiesta || '') + ' - ' + String(extra.ora_fine_extra || '')}>{extra.tipo_permesso} {formatHoursMinutes(Number(extra.ore || 0))}</div>)}
              </div>
            );
          })}

<div className="border-b p-1 text-center">
  <div className="flex h-8 items-center justify-center rounded-md bg-green-100 font-bold text-green-900">
    {summary.pp}
  </div>
</div>

<div className="border-b p-1 text-center">
  <div className="flex h-8 items-center justify-center rounded-md bg-violet-100 font-bold text-violet-900">
    {summary.ps}
  </div>
</div>

<div className="border-b p-1 text-center">
  <div className="flex h-8 items-center justify-center rounded-md bg-sky-100 font-bold text-sky-900">
    {summary.ferie}
  </div>
</div>

<div className="border-b p-1 text-center">
  <div className="flex h-8 items-center justify-center rounded-md bg-red-100 font-bold text-red-900">
    {summary.malattia}
  </div>
</div>

<div className="border-b p-1 text-center">
  <div className="flex h-8 items-center justify-center rounded-md bg-gray-100 font-bold text-gray-800">
    {summary.festivi}
  </div>
</div>

<div className="border-b p-1 text-center">
  <div className="flex h-8 items-center justify-center rounded-md bg-orange-100 font-bold text-orange-900">
    {formatHoursMinutes(summary.permessiOre)}
  </div>
</div>

          <div className="border-b p-1 text-center">
  <div className="flex h-8 items-center justify-center rounded-md bg-teal-100 font-bold text-teal-900">
    {formatHoursMinutes(summary.allattamentoOre)}
  </div>
</div>

<div className="border-b p-1 text-center">
  <div
    className={`flex h-8 items-center justify-center rounded-md bg-pink-100 font-bold ${
      summary.permessi104Ore > 24 ? "text-red-700" : "text-pink-900"
    }`}
  >
    {formatHoursMinutes(summary.permessi104Ore)}
            </div>
          </div>
          <div className="border-b p-1 text-center"><div className="flex h-8 items-center justify-center rounded-md bg-indigo-100 font-bold text-indigo-900">{formatHoursMinutes(approvedExtra('ST'))}</div></div>
          <div className="border-b p-1 text-center"><div className="flex h-8 items-center justify-center rounded-md bg-cyan-100 font-bold text-cyan-900">{formatHoursMinutes(approvedExtra('LS'))}</div></div>
        </div>
      );
    })}
  </div>
</div>
      
            )}
          </CardContent>
        </Card>
      </div>

      {loadingSolleciti && (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
    <div className="w-[360px] rounded-lg bg-white p-6 shadow-lg">
      <div className="mb-3 text-base font-semibold">
        Elaborazione in corso...
      </div>

      <div className="h-3 w-full overflow-hidden rounded-full bg-gray-200">
        <div className="h-full w-2/3 animate-pulse rounded-full bg-blue-600" />
      </div>

      <div className="mt-3 text-sm text-gray-500">
        Verifica presenze dipendenti in corso.
      </div>
    </div>
  </div>
)}
      
      {modalSollecitiOpen && (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
    <div className="w-full max-w-4xl rounded-lg bg-white p-6 shadow-lg">
      <h2 className="mb-4 text-xl font-semibold">
        Dipendenti con presenze incomplete
      </h2>

      <div className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700">
  Totale completamenti minimi richiesti:
  <strong className="ml-1">
    {solleciti.reduce(
      (tot, s) => tot + Number(s.mancanti || 0),
      0
    )}
  </strong>
</div>

      {solleciti.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nessun dipendente da sollecitare.
        </p>
      ) : (
        <div className="max-h-[60vh] overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="p-2 text-center">Invia</th>
                <th className="p-2 text-left">Dipendente</th>
                <th className="p-2 text-left">Email</th>
               <th className="p-2 text-center">Compilate</th>
              <th className="p-2 text-center">Da completare per soglia</th>
                <th className="p-2 text-center">Priorità</th>
              </tr>
            </thead>

            <tbody>
              {solleciti.map((s, index) => (
                <tr key={s.utente_id || s.id || index} className="border-t">
                  <td className="p-2 text-center">
                    <input
                      type="checkbox"
                      checked={!!s.selezionato}
                      onChange={(e) =>
                        setSolleciti((prev) =>
                          prev.map((x, i) =>
                            i === index
                              ? { ...x, selezionato: e.target.checked }
                              : x
                          )
                        )
                      }
                    />
                  </td>

                  <td className="p-2">
                    {s.cognome || ""} {s.nome || ""}
                  </td>

                  <td className="p-2">{s.email}</td>

                  <td className="p-2 text-center">
                    {s.presenze_compilate}
                  </td>

                  <td className="p-2 text-center font-semibold text-red-600">
                    {s.mancanti}
                  </td>

                  <td className="p-2 text-center">
                    <select
                      className="rounded border px-2 py-1"
                      value={s.livello}
                      onChange={(e) =>
                        setSolleciti((prev) =>
                          prev.map((x, i) =>
                            i === index
                              ? { ...x, livello: e.target.value }
                              : x
                          )
                        )
                      }
                    >
                      <option value="normale">Normale</option>
                      <option value="urgente">Urgente</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-5 flex justify-end gap-2">
        <Button
          variant="outline"
          onClick={() => setModalSollecitiOpen(false)}
          disabled={sendingSolleciti}
        >
          Annulla
        </Button>

        <Button
          disabled={sendingSolleciti || solleciti.filter((s) => s.selezionato).length === 0}
          onClick={async () => {
            try {
              setSendingSolleciti(true);
              setError(null);
              setSuccess(null);

              let inviati = 0;

              for (const dipendente of solleciti.filter((s) => s.selezionato)) {
                const urgente = dipendente.livello === "urgente";

                const result = await sendEmail({
                  to: dipendente.email,
                  subject: urgente
                    ? "URGENTE - Sollecito compilazione foglio presenze"
                    : "Sollecito compilazione foglio presenze",
                  html: `
                    <p>Gentile ${dipendente.cognome || ""} ${dipendente.nome || ""},</p>
                    <p>risultano compilate <strong>${dipendente.presenze_compilate}</strong> presenze nel mese corrente.</p>
                    <p>Il minimo richiesto è di <strong>4</strong> presenze.</p>
                    <p>Mancano ancora <strong>${dipendente.mancanti}</strong> giornate.</p>
                    ${urgente ? "<p><strong>La richiesta è urgente.</strong></p>" : ""}
                    <p>Ti chiediamo cortesemente di completare la compilazione in Studio Manager Pro.</p>
                    <p>Grazie per la collaborazione.</p>
                  `,
                  text: `
Gentile ${dipendente.cognome || ""} ${dipendente.nome || ""},

risultano compilate ${dipendente.presenze_compilate} presenze nel mese corrente.
Il minimo richiesto è di 4 presenze.
Mancano ancora ${dipendente.mancanti} giornate.

${urgente ? "La richiesta è urgente.\n" : ""}
Ti chiediamo cortesemente di completare la compilazione in Studio Manager Pro.

Grazie per la collaborazione.
                  `.trim(),
                  sendMode: "studio",
                });

                if (!result.success) {
                  throw new Error(result.error || `Errore invio email a ${dipendente.email}`);
                }

                inviati++;
              }

              setSuccess(`Solleciti inviati: ${inviati}`);
              setModalSollecitiOpen(false);
            } catch (err: any) {
              setError(err?.message || "Errore invio solleciti");
            } finally {
              setSendingSolleciti(false);
            }
          }}
        >
          {sendingSolleciti ? "Invio..." : "Invia email selezionati"}
        </Button>
      </div>
    </div>
  </div>
)}
    </>
  );
}

