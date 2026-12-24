import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getSupabaseClient } from "@/lib/supabaseClient";

type Utente = {
  id: string;
  nome?: string | null;
  cognome?: string | null;
  email?: string | null;
  tipo_utente?: string | null;
  amministratore_sistema_generale?: boolean | null;
  attivo?: boolean | null;
  studio_id?: string | null;
};

type Gruppo = {
  id: string;
  settore: string;
  nome_gruppo: string;
  giorno_fisso: number;
  presenze_settimanali: number;
};

type RigaCalendario = {
  id: string;
  gruppo_id: string;
  utente_id: string;
  data: string;
  anno: number;
  mese: number;
  giorno_settimana: number;
  presenza: boolean | null;
  festivo: boolean;
  studio_id?: string | null;
  nota?: string | null;
  utente?: Utente;
};

type CambioPerson = { id: string; nome?: string|null; cognome?: string|null; settore?: string|null; tipo_rapporto?: string|null };
type RichiestaCambio = { id:string; richiedente_id:string; sostituto_id:string; data_richiedente:string; data_sostituto:string; stato:string };
type CambioState = { colleague:string; date:string; other_date:string };
type CambioOption = { date:string; other_dates:string[] };

const giorni = [
  { value: 1, label: "Lunedì" },
  { value: 2, label: "Martedì" },
  { value: 3, label: "Mercoledì" },
  { value: 4, label: "Giovedì" },
  { value: 5, label: "Venerdì" },
];

const mesi = [
  { value: 1, label: "Gennaio" },
  { value: 2, label: "Febbraio" },
  { value: 3, label: "Marzo" },
  { value: 4, label: "Aprile" },
  { value: 5, label: "Maggio" },
  { value: 6, label: "Giugno" },
  { value: 7, label: "Luglio" },
  { value: 8, label: "Agosto" },
  { value: 9, label: "Settembre" },
  { value: 10, label: "Ottobre" },
  { value: 11, label: "Novembre" },
  { value: 12, label: "Dicembre" },
];

function nomeUtente(u?: Utente | null) {
  if (!u) return "";
  return [u.nome, u.cognome].filter(Boolean).join(" ") || u.email || "";
}

function formatDateIT(value?: string | null) {
  if (!value) return "";
  const [y, m, d] = value.split("-");
  if (!y || !m || !d) return value;
  return `${d}/${m}/${y}`;
}

function dataTurno(value: string) {
  const giorno = new Date(value + "T12:00:00Z").getUTCDay();
  return `${giornoLabel(giorno)} ${formatDateIT(value)}`.trim();
}

function giornoLabel(n?: number | null) {
  return giorni.find((g) => g.value === n)?.label || "";
}

function toISODate(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function resetCambio(): CambioState {
  return { colleague:"",date:"",other_date:"" };
}

async function presenceRequest(body?:Record<string,unknown>, params?:Record<string,string>) {
  const {data:{session}}=await getSupabaseClient().auth.getSession();
  if(!session?.access_token) throw new Error("Sessione scaduta. Accedere nuovamente.");
  const url="/api/mobile/v2/presenze"+(params?"?"+new URLSearchParams(params).toString():"");
  const res=await fetch(url,{
    method:body?"POST":"GET",
    headers:{Authorization:`Bearer ${session.access_token}`,"Content-Type":"application/json"},
    ...(body?{body:JSON.stringify(body)}:{cache:"no-store" as const})
  });
  const result=await res.json();
  if(!res.ok) throw new Error(result.error||"Operazione non riuscita");
  return result;
}

function CardEspandibile({ titolo, riepilogo, children }: { titolo: string; riepilogo?: ReactNode; children: ReactNode }) {
  return (
    <details className="group border rounded-lg bg-white overflow-hidden">
      <summary className="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500">
        <span className="font-semibold">{titolo}</span>
        <span className="flex min-w-0 items-center justify-end gap-3">
          {riepilogo && <span className="text-sm text-gray-600 text-right break-words">{riepilogo}</span>}
          <span aria-hidden="true" className="shrink-0 text-xs text-gray-600 transition-transform group-open:rotate-180">▼</span>
        </span>
      </summary>
      <div className="border-t p-4 space-y-4">{children}</div>
    </details>
  );
}

export default function SmartWorkingPresenze() {
  const now = new Date();

  const [gruppi, setGruppi] = useState<Gruppo[]>([]);
  const [gruppoSelezionato, setGruppoSelezionato] = useState("");
  const [anno, setAnno] = useState(now.getFullYear());
  const [mese, setMese] = useState(now.getMonth() + 1);
  const [calendario, setCalendario] = useState<RigaCalendario[]>([]);
  const [utenteLoggato, setUtenteLoggato] = useState<Utente | null>(null);
  const [richieste, setRichieste] = useState<RichiestaCambio[]>([]);
  const [persone, setPersone] = useState<CambioPerson[]>([]);
  const [profilo, setProfilo] = useState<CambioPerson|null>(null);
  const [messaggioCambio,setMessaggioCambio] = useState("");
  const [erroreCambio,setErroreCambio] = useState("");
  const [cambio, setCambio] = useState<CambioState>(resetCambio());
  const [disponibilita, setDisponibilita] = useState<CambioOption[]>([]);
  const [caricamentoDate, setCaricamentoDate] = useState(false);
  const [erroreDate, setErroreDate] = useState("");
  const [versioneDate, setVersioneDate] = useState(0);
  const [collegaCaricato, setCollegaCaricato] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingPage, setLoadingPage] = useState(true);
  const modificheInCorsoRef = useRef(new Set<string>());
  const [modificheInCorso, setModificheInCorso] = useState<Set<string>>(new Set());
  const [erroreManuale, setErroreManuale] = useState("");
  const amministratoreSistema = utenteLoggato?.amministratore_sistema_generale === true &&
    utenteLoggato.attivo !== false;

  const loadUtenteLoggato = useCallback(async () => {
    const supabase = getSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const email = sessionData.session?.user?.email;

    if (!email) {
      setUtenteLoggato(null);
      return;
    }

    const { data, error } = await supabase
      .from("tbutenti")
      .select("id,nome,cognome,email,tipo_utente,amministratore_sistema_generale,attivo,studio_id")
      .ilike("email", email)
      .maybeSingle();

    if (error) {
      console.error("Errore caricamento utente loggato", error);
      setUtenteLoggato(null);
      return;
    }

    setUtenteLoggato(data || null);
  }, []);

  const loadGruppi = useCallback(async () => {
    const res = await fetch("/api/presenze/smart/gruppi");
    const data = await res.json();

    if (Array.isArray(data)) {
      setGruppi(data);
      setGruppoSelezionato((current) => current || data[0]?.id || "");
    } else {
      setGruppi([]);
    }
  }, []);

  const loadCalendario = useCallback(async () => {
    if (!gruppoSelezionato) {
      setCalendario([]);
      return;
    }

    const params = new URLSearchParams({
      gruppo_id: gruppoSelezionato,
      anno: String(anno),
      mese: String(mese),
    });

    const res = await fetch(`/api/presenze/smart/calendario?${params.toString()}`);
    const data = await res.json();

    setCalendario(Array.isArray(data) ? data : []);
  }, [gruppoSelezionato, anno, mese]);

  const loadRichieste = useCallback(async () => {
    try {
      const result=await presenceRequest();
      setPersone(result.people||[]);
      setRichieste(result.swaps||[]);
      setProfilo(result.current||null);
    } catch (e) {
      setErroreCambio(e instanceof Error?e.message:"Impossibile caricare le richieste");
    }
  }, []);

  useEffect(() => {
    async function init() {
      setLoadingPage(true);
      try {
        await Promise.all([loadUtenteLoggato(), loadGruppi()]);
      } finally {
        setLoadingPage(false);
      }
    }

    init();
  }, [loadUtenteLoggato, loadGruppi]);

  useEffect(() => {
    loadCalendario();
    setErroreManuale("");
  }, [loadCalendario]);
  useEffect(() => {
    void loadRichieste();
    const timer=setInterval(()=>{void loadRichieste()},60000);
    return ()=>clearInterval(timer);
  },[loadRichieste]);

  useEffect(() => {
    const collega=cambio.colleague;
    let attivo=true;
    setErroreDate("");
    setCollegaCaricato("");
    setDisponibilita([]);
    if(!collega){setCaricamentoDate(false);return;}
    setCaricamentoDate(true);
    presenceRequest(undefined,{swap_colleague:collega}).then(result=>{
      if(!attivo)return;
      const options: CambioOption[]=Array.isArray(result.options)?result.options:[];
      setDisponibilita(options);
      setCollegaCaricato(collega);
      setCambio(prev=>{
        if(prev.colleague!==collega)return prev;
        const scelta=options.find(o=>o.date===prev.date);
        return {...prev,date:scelta?prev.date:"",other_date:scelta?.other_dates.includes(prev.other_date)?prev.other_date:""};
      });
    }).catch(e=>{
      if(attivo)setErroreDate(e instanceof Error?e.message:"Impossibile caricare le date disponibili");
    }).finally(()=>{if(attivo)setCaricamentoDate(false);});
    return ()=>{attivo=false;};
  },[cambio.colleague,versioneDate]);

  const gruppoCorrente = useMemo(() => {
    return gruppi.find((g) => g.id === gruppoSelezionato) || null;
  }, [gruppi, gruppoSelezionato]);

  const utentiCalendario = useMemo(() => {
    const map = new Map<string, Utente>();

    calendario.forEach((r) => {
      if (r.utente) map.set(r.utente_id, { ...r.utente, id: r.utente_id });
    });

    return Array.from(map.values()).sort((a, b) =>
      nomeUtente(a).localeCompare(nomeUtente(b))
    );
  }, [calendario]);

  const giorniCalendario = useMemo(() => {
    const map = new Map<string, RigaCalendario[]>();

    calendario.forEach((r) => {
      if (!map.has(r.data)) map.set(r.data, []);
      map.get(r.data)!.push(r);
    });

    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [calendario]);

  const colleghi=persone.filter(u=>u.id!==profilo?.id && u.tipo_rapporto==="Dipendente" && Boolean(u.settore) && u.settore===profilo?.settore);
  const puoRichiedereCambio=profilo?.tipo_rapporto==="Dipendente" && Boolean(profilo.settore);
  const nomePersona=(id:string)=>nomeUtente(persone.find(u=>u.id===id))||"Collega";
  const datePronte=Boolean(cambio.colleague&&collegaCaricato===cambio.colleague&&!caricamentoDate&&!erroreDate);
  const dataScelta=datePronte?disponibilita.find(o=>o.date===cambio.date):undefined;
  const dateReciproche=dataScelta?.other_dates||[];
  const aggiornaDisponibilita=()=>{setCollegaCaricato("");setVersioneDate(v=>v+1);};

  async function modificaPresenza(riga: RigaCalendario) {
    if (!amministratoreSistema || riga.festivo ||
        riga.giorno_settimana < 1 || riga.giorno_settimana > 5 ||
        riga.gruppo_id !== gruppoSelezionato || riga.anno !== anno || riga.mese !== mese ||
        !utenteLoggato?.studio_id || riga.studio_id !== utenteLoggato.studio_id ||
        modificheInCorsoRef.current.has(riga.id)) return;

    modificheInCorsoRef.current.add(riga.id);
    setModificheInCorso(new Set(modificheInCorsoRef.current));
    setErroreManuale("");
    try {
      const { data: { session } } = await getSupabaseClient().auth.getSession();
      if (!session?.access_token) throw new Error("Sessione scaduta. Accedere nuovamente.");
      const res = await fetch("/api/presenze/smart/modifica-presenza", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          id: riga.id,
          gruppo_id: riga.gruppo_id,
          presenza_attuale: riga.presenza === true,
          presenza: riga.presenza !== true,
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        // Il valore visibile cambia solo quando il database conferma il salvataggio.
        throw new Error(result.error || "Modifica non salvata");
      }
      if (!result.riga || result.riga.id !== riga.id || typeof result.riga.presenza !== "boolean") {
        throw new Error("Risposta non valida. Aggiornare il calendario.");
      }
      setCalendario(prev => prev.map(item => item.id === riga.id
        ? { ...item, presenza: result.riga.presenza, nota: result.riga.nota }
        : item));
      aggiornaDisponibilita();
    } catch (error) {
      setErroreManuale(error instanceof Error ? error.message : "Impossibile modificare la presenza.");
    } finally {
      modificheInCorsoRef.current.delete(riga.id);
      setModificheInCorso(new Set(modificheInCorsoRef.current));
    }
  }

  async function richiediCambioTurno() {
    if (!puoRichiedereCambio || !dataScelta || (cambio.other_date&&!dateReciproche.includes(cambio.other_date)) || loading) return;
    setLoading(true);setErroreCambio("");setMessaggioCambio("");
    try {
      const result=await presenceRequest({action:"richiedi",...cambio});
      setCambio(resetCambio());
      setMessaggioCambio(result.email_sent===false?"Richiesta registrata; email non inviata. Il sostituto può rispondere da SMP.":"Richiesta inviata esclusivamente al sostituto selezionato.");
      await loadRichieste();
    } catch(e) {setErroreCambio(e instanceof Error?e.message:"Richiesta non riuscita");aggiornaDisponibilita();}
    finally {setLoading(false);}
  }
  async function rispondiCambio(id:string,action:"accetta"|"rifiuta"|"annulla") {
    if(loading) return;
    setLoading(true);setErroreCambio("");setMessaggioCambio("");
    try {
      await presenceRequest({action,id});
      setMessaggioCambio(action==="accetta"?"Cambio accettato: i due turni sono stati aggiornati.":action==="rifiuta"?"Richiesta rifiutata.":"Richiesta annullata.");
      await Promise.all([loadRichieste(),loadCalendario()]);
      aggiornaDisponibilita();
    } catch(e) {setErroreCambio(e instanceof Error?e.message:"Operazione non riuscita");}
    finally {setLoading(false);}
  }

  const richiesteAperte = richieste.filter(r => r.stato === "aperta").length;
  const richiesteRicevute = richieste.filter(r => r.stato === "aperta" && r.sostituto_id === profilo?.id).length;
  const periodo = `${mesi.find(m => m.value === mese)?.label || ""} ${anno}`.trim();

  return (
    <div className="p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Smart working - Presenze</h1>
        <p className="text-sm text-gray-600">
          Calendario presenze smart working e workflow richiesta/accettazione cambio turno.
        </p>
      </div>

      <CardEspandibile titolo="Gruppo e periodo" riepilogo={<>{gruppoCorrente?.nome_gruppo || "Seleziona gruppo"} · {periodo}</>}>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[260px]">
            <label className="block text-sm font-medium mb-1">Gruppo</label>
            <select
              className="border p-2 rounded w-full"
              value={gruppoSelezionato}
              onChange={(e) => setGruppoSelezionato(e.target.value)}
            >
              <option value="">Seleziona gruppo</option>
              {gruppi.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nome_gruppo}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Mese</label>
            <select
              className="border p-2 rounded"
              value={mese}
              onChange={(e) => setMese(Number(e.target.value))}
            >
              {mesi.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Anno</label>
            <input
              type="number"
              className="border p-2 rounded w-28"
              value={anno}
              onChange={(e) => setAnno(Number(e.target.value))}
            />
          </div>
        </div>

        {gruppoCorrente && (
          <div className="text-sm text-gray-600">
            Giorno fisso: <strong>{giornoLabel(gruppoCorrente.giorno_fisso)}</strong> ·{" "}
            Presenze settimanali: <strong>{gruppoCorrente.presenze_settimanali}</strong>
          </div>
        )}
      </CardEspandibile>

      <CardEspandibile titolo="Cambio turno" riepilogo={profilo?.settore || undefined}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm text-gray-600">Scegli un collega dello stesso settore, anche di un altro gruppo. Solo il destinatario può accettare o rifiutare.</p>
          </div>
          <div className="text-sm text-right">{nomeUtente(utenteLoggato)}{profilo?.settore && <div className="text-gray-500">{profilo.settore}</div>}</div>
        </div>
        {puoRichiedereCambio ? (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-3 items-end">
            <label className="block text-sm">Sostituto
              <select className="border p-2 rounded w-full mt-1" value={cambio.colleague} disabled={loading} onChange={e=>{setCollegaCaricato("");setCambio({colleague:e.target.value,date:"",other_date:""});}}>
                <option value="">Seleziona collega</option>
                {colleghi.map(u=><option key={u.id} value={u.id}>{nomeUtente(u)}</option>)}
              </select>
            </label>
            <label className="block text-sm">Giorno da cambiare
              <select className="border p-2 rounded w-full mt-1" value={cambio.date} disabled={loading||!datePronte||!disponibilita.length} onChange={e=>setCambio({...cambio,date:e.target.value,other_date:""})}>
                <option value="">{!cambio.colleague?"Seleziona prima il sostituto":caricamentoDate?"Caricamento date…":erroreDate?"Date non disponibili":!disponibilita.length?"Nessun cambio disponibile":"Seleziona giorno"}</option>
                {datePronte&&disponibilita.map(o=><option key={o.date} value={o.date}>{dataTurno(o.date)}</option>)}
              </select>
              <span className="block text-xs text-gray-500 mt-1">Tu in ufficio · collega in smart working</span>
            </label>
            <label className="block text-sm">Turno reciproco
              <select className="border p-2 rounded w-full mt-1" value={cambio.other_date} disabled={loading||!dateReciproche.length} onChange={e=>setCambio({...cambio,other_date:e.target.value})}>
                <option value="">{dateReciproche.length?`Automatico · ${dataTurno(dateReciproche[0])}`:"Seleziona prima il giorno"}</option>
                {dateReciproche.map(d=><option key={d} value={d}>{dataTurno(d)}</option>)}
              </select>
              <span className="block text-xs text-gray-500 mt-1">Collega in ufficio · tu in smart working</span>
            </label>
            <button type="button" className="bg-blue-700 text-white rounded px-4 py-2 disabled:opacity-50" onClick={()=>void richiediCambioTurno()} disabled={loading||!dataScelta}>Invia richiesta</button>
            {cambio.colleague && <div className="flex flex-wrap gap-2 items-center lg:col-span-4 text-sm">
              <span role="status" className={erroreDate?"text-red-700":"text-gray-600"}>{caricamentoDate?"Verifica dei turni in corso…":erroreDate|| (datePronte?(disponibilita.length?`${disponibilita.length} giornate compatibili`:"Nessun turno complementare disponibile nella stessa settimana."): "Verifica delle date…")}</span>
              <button type="button" onClick={aggiornaDisponibilita} disabled={caricamentoDate||loading} className="text-blue-700 underline disabled:opacity-50">Aggiorna date</button>
            </div>}
            <p className="text-xs text-gray-600 lg:col-span-4">Sono mostrati solo i turni compatibili dei due dipendenti, nella stessa settimana. In automatico viene scelto il primo turno reciproco disponibile. Le presenze cambiano solo dopo l'accettazione.</p>
          </div>
        ) : <p className="text-sm text-gray-600">Il cambio turno è riservato ai dipendenti con settore assegnato.</p>}
      </CardEspandibile>

      {erroreCambio && <p role="alert" className="text-red-700 text-sm">{erroreCambio}</p>}
      {messaggioCambio && <p role="status" className="text-sm text-blue-700">{messaggioCambio}</p>}

      <CardEspandibile titolo="Le mie richieste di cambio" riepilogo={
        <span className="inline-flex flex-wrap items-center justify-end gap-2">
          {richiesteRicevute > 0 && <span className="font-semibold text-amber-800">{richiesteRicevute} da confermare</span>}
          <span>{richiesteAperte} in attesa · {richieste.length} totali</span>
        </span>
      }>
        {richieste.length > 0 ? <div className="space-y-2">
          {richieste.map(r=>{
            const ricevuta=r.sostituto_id===profilo?.id;
            return <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm">
              <div><strong>{ricevuta?"Da":"A"} {nomePersona(ricevuta?r.richiedente_id:r.sostituto_id)}</strong><div>{formatDateIT(r.data_richiedente)} ↔ {formatDateIT(r.data_sostituto)} · {r.stato==="aperta"?"In attesa":r.stato}</div></div>
              {r.stato==="aperta" && <div className="flex gap-2">{ricevuta?<><button disabled={loading} className="bg-green-700 text-white rounded px-3 py-2" onClick={()=>void rispondiCambio(r.id,"accetta")}>Accetta</button><button disabled={loading} className="border rounded px-3 py-2" onClick={()=>void rispondiCambio(r.id,"rifiuta")}>Rifiuta</button></>:<button disabled={loading} className="border rounded px-3 py-2" onClick={()=>void rispondiCambio(r.id,"annulla")}>Annulla</button>}</div>}
            </div>;
          })}
        </div> : <p className="text-sm text-gray-500">Nessuna richiesta di cambio turno.</p>}
      </CardEspandibile>

      <CardEspandibile titolo="Calendario presenze" riepilogo={<>{periodo} · {utentiCalendario.length} nominativi</>}>
      {amministratoreSistema && (
        <div className="text-sm text-gray-600">
          <strong>Modifica manuale:</strong> clicca una casella lavorativa per inserire o rimuovere la presenza. Il cambio viene salvato automaticamente.
          {erroreManuale && <p role="alert" className="mt-1 text-red-700">{erroreManuale}</p>}
        </div>
      )}

      <div className="border rounded-lg bg-white overflow-auto max-h-[70vh]">
        <table className="w-full text-sm border-collapse">
          <thead className="bg-gray-100 sticky top-0 z-10">
            <tr>
              <th className="border p-2 text-left min-w-[120px] bg-gray-100">Data</th>
              <th className="border p-2 text-left min-w-[150px] bg-gray-100">Giorno</th>
              {utentiCalendario.map((u) => (
                <th key={u.id} className="border p-2 text-center min-w-[150px] bg-gray-100">
                  {nomeUtente(u)}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {loadingPage && (
              <tr>
                <td colSpan={2 + utentiCalendario.length} className="p-6 text-center text-gray-500">
                  Caricamento...
                </td>
              </tr>
            )}

            {!loadingPage && giorniCalendario.length === 0 && (
              <tr>
                <td colSpan={2 + utentiCalendario.length} className="p-6 text-center text-gray-500">
                  Nessun calendario generato per il mese selezionato.
                </td>
              </tr>
            )}

            {!loadingPage &&
              giorniCalendario.map(([data, righe]) => {
                const first = righe[0];
                const festivo = righe.some((r) => r.festivo);
                const notaFestivo = righe.find((r) => r.festivo && r.nota)?.nota;

                return (
                  <tr key={data}>
                    <td className={`border p-2 font-medium ${festivo ? "bg-gray-800 text-white" : ""}`}>
                      {formatDateIT(data)}
                    </td>
                    <td className={`border p-2 ${festivo ? "bg-gray-800 text-white" : ""}`}>
                      {giornoLabel(first.giorno_settimana)}
                      {festivo && (
                        <div className="text-xs text-red-300 font-semibold">
                          {notaFestivo || "Festivo"}
                        </div>
                      )}
                    </td>

                    {utentiCalendario.map((u) => {
                      const r = righe.find((x) => x.utente_id === u.id);
                      const presente = Boolean(r?.presenza);
                      const richiestaInCorso = Boolean(r && richieste.some(c=>c.stato==="aperta" &&
                        (c.richiedente_id===r.utente_id || c.sostituto_id===r.utente_id) &&
                        (c.data_richiedente===r.data || c.data_sostituto===r.data)));
                      const modificabile = Boolean(amministratoreSistema && r && !festivo &&
                        r.gruppo_id === gruppoSelezionato && r.anno === anno && r.mese === mese &&
                        r.studio_id === utenteLoggato?.studio_id && Boolean(utenteLoggato?.studio_id) &&
                        r.giorno_settimana >= 1 && r.giorno_settimana <= 5 && !richiestaInCorso);

                      return (
                        <td
                          key={u.id}
                          className={
                            (modificabile ? "border p-0 text-center " : "border p-2 text-center ") +
                            (festivo
                              ? "bg-gray-800 text-white"
                              : presente
                              ? "bg-green-100 text-green-900 font-semibold"
                              : "bg-gray-100 text-gray-400")
                          }
                          title={amministratoreSistema && richiestaInCorso ? "Richiesta di cambio turno aperta: gestirla prima della modifica manuale" : undefined}
                        >
                          {modificabile && r ? (
                            <button
                              type="button"
                              className="block w-full min-h-[36px] p-2 text-center hover:ring-2 hover:ring-inset hover:ring-sky-400 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500 disabled:opacity-60 cursor-pointer disabled:cursor-wait"
                              disabled={modificheInCorso.has(r.id) || loading}
                              title={presente ? "Rimuovi presenza" : "Inserisci presenza"}
                              aria-label={`${presente ? "Rimuovi" : "Inserisci"} presenza: ${nomeUtente(u)}, ${formatDateIT(data)}`}
                              aria-pressed={presente}
                              onClick={() => void modificaPresenza(r)}
                            >
                              {presente ? "Presenza" : "\u00a0"}
                            </button>
                          ) : presente ? "Presenza" : ""}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      </CardEspandibile>
    </div>
  );
}
