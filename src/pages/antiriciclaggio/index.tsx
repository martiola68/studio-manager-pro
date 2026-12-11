import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import { getSupabaseClient } from "@/lib/supabaseClient";
import { getStudioId } from "@/services/getStudioId";
import { FolderOpen, Trash2, LockKeyhole } from "lucide-react";

type Cliente = {
  id: string;
  cod_cliente?: string | null;
  ragione_sociale?: string | null;
  codice_fiscale?: string | null;
  utente_operatore_id?: string | null;
  utente_operatore?: {
    nome?: string | null;
    cognome?: string | null;
  } | null;
};

type AV4Info = {
  id?: string;
  av1_id?: string | null;
  Av4InviatoCL?: boolean | null;
  public_sent_at?: string | null;
  compilato_da_cliente?: boolean | null;
  av4_caricato_manualmente?: boolean | null;
  allegato_pdf_cliente?: string | null;
  pdf_firmato_cliente?: string | null;
};

type ResponsabileAV = {
  id: string;
  cognome_nome?: string | null;
  societa_id?: string | null;
};

type SocietaOption = {
  id: string;
  Denominazione: string;
  codice_fiscale?: string | null;
  antiriciclaggio_enabled?: boolean | null;
};

type AV1Row = {
  id: string;
  studio_id?: string | null;
  cliente_id?: string | null;
  incaricato_adeguata_verifica_id?: string | null;
  DataVerifica?: string | null;
  ScadenzaVerifica?: string | null;
  AV1Conferma?: boolean | null;
  AV2Generato?: boolean | null;
  AV2Confermato?: boolean | null;
  AV4Generato?: boolean | null;
  Prestazione?: string | null;
  tbclienti?: Cliente | Cliente[] | null;
  av4_info?: AV4Info | AV4Info[] | null;
  pratica_id?: string | null;
  societa_id?: string | null;
  stato_pratica?: string | null;
  data_cessazione?: string | null;
  motivo_cessazione?: string | null;
  note_cessazione?: string | null;
  chiusa_at?: string | null;
  chiusa_da?: string | null;
  data_apertura?: string | null;
  av2_id?: string | null;
  is_pratica_only?: boolean;
  fascicolo_completo?: boolean | null;
  fascicolo_mancanti?: string[];
  av4_firmato_presente?: boolean;
  regola_condotta_applicabile?: boolean;
  data_prossimo_rinnovo?: string | null;
  ultimo_av7?: string | null;
};

type PraticaAMLRow = {
  id: string;
  studio_id?: string | null;
  cliente_id?: string | null;
  societa_id?: string | null;
  data_apertura?: string | null;
  data_cessazione?: string | null;
  motivo_cessazione?: string | null;
  note_cessazione?: string | null;
  chiusa_at?: string | null;
  chiusa_da?: string | null;
  stato?: string | null;
  stato_ciclo?: string | null;
  av1_id?: string | null;
  av2_id?: string | null;
  av2_corrente_id?: string | null;
  av4_id?: string | null;
  av4_corrente_id?: string | null;
  av1_corrente_id?: string | null;
  data_prossimo_rinnovo?: string | null;
  tipo_prestazione?: string | null;
  tbclienti?: Cliente | Cliente[] | null;
  av4_info?: AV4Info | AV4Info[] | null;
};

const AML_SESSION_KEY = "antiriciclaggio_unlocked_societa_id";
const AML_AV7_PROOF_KEY = "antiriciclaggio_av7_access_proof";
const AML_SELECTED_SOCIETA_KEY = "antiriciclaggio_selected_societa_id";

export default function AntiriciclaggioPage() {
  const router = useRouter();

  const [rows, setRows] = useState<AV1Row[]>([]);
  const [praticaSelezionata, setPraticaSelezionata] = useState<Record<string, string>>({});
  const [responsabili, setResponsabili] = useState<ResponsabileAV[]>([]);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [filtroStato, setFiltroStato] = useState<"attive"|"chiuse"|"tutte">("attive");
  const [chiusura, setChiusura] = useState<AV1Row|null>(null);
  const [dataCessazione, setDataCessazione] = useState("");
  const [motivoCessazione, setMotivoCessazione] = useState("Cessazione incarico professionale");
  const [noteCessazione, setNoteCessazione] = useState("");
  const [erroreChiusura, setErroreChiusura] = useState("");

  const [societaOptions, setSocietaOptions] = useState<SocietaOption[]>([]);
  const [societaFilter, setSocietaFilter] = useState("");
  const [selectedSocieta, setSelectedSocieta] = useState<SocietaOption | null>(null);
  const [ricercaCliente, setRicercaCliente] = useState("");

  const [unlockedSocietaId, setUnlockedSocietaId] = useState<string | null>(null);
  const [av7ReauthRequired, setAv7ReauthRequired] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [showForgotPasswordInfo, setShowForgotPasswordInfo] = useState(false);

  const [amlAttivo, setAmlAttivo] = useState<boolean | null>(null);

  const REVISIONI_BYPASS_ID = "f9d3ca10-6134-4061-a2b4-0be74e8c7654";

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedUnlocked = sessionStorage.getItem(AML_SESSION_KEY);
    const savedSelected = sessionStorage.getItem(AML_SELECTED_SOCIETA_KEY);
    const requestedSocieta = typeof router.query.societa_id === "string" ? router.query.societa_id : "";
    if (requestedSocieta || savedSelected) setSocietaFilter(requestedSocieta || savedSelected || "");
    if (savedUnlocked) setUnlockedSocietaId(savedUnlocked);
  }, [router.isReady]);

  const formatDate = (dateString?: string | null) => {
    if (!dateString) return "-";
    const normalized = dateString.includes("T") ? dateString.split("T")[0] : dateString;
    const [y, m, d] = normalized.split("-");
    if (!y || !m || !d) return dateString;
    return `${d}/${m}/${y}`;
  };

  const getScadenzaStatus = (dateString?: string | null) => {
    if (!dateString) return "none";
    const normalized = dateString.includes("T") ? dateString.split("T")[0] : dateString;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const scadenza = new Date(normalized);
    scadenza.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((scadenza.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays <= 0) return "expired";
    if (diffDays <= 10) return "urgent";
    if (diffDays <= 45) return "warning";
    return "ok";
  };

  const getAV4Info = (row: AV1Row): AV4Info | null => {
    if (!row.av4_info) return null;
    return Array.isArray(row.av4_info) ? row.av4_info[0] : row.av4_info;
  };

  const getCliente = (row: AV1Row): Cliente | null => {
    if (!row.tbclienti) return null;
    return Array.isArray(row.tbclienti) ? row.tbclienti[0] : row.tbclienti;
  };

  const getResponsabileById = (id?: string | null) => {
    if (!id) return null;
    return responsabili.find((r) => r.id === id) || null;
  };

  const getRowClassName = (row: AV1Row) => {
    if (row.data_cessazione) return "bg-slate-100";
    if (row.is_pratica_only) return "bg-blue-50";
    const scadenzaStatus = getScadenzaStatus(row.ScadenzaVerifica);
    if (scadenzaStatus === "expired") return "bg-red-100";
    if (scadenzaStatus === "warning") return "bg-orange-50";
    if (!row.AV1Conferma || (!row.regola_condotta_applicabile && (!row.AV2Generato || !row.AV4Generato))) return "bg-red-50";
    return "";
  };

  const getScadenzaCellClassName = (dateString?: string | null) => {
    const status = getScadenzaStatus(dateString);
    if (status === "expired") return "font-bold text-red-700";
    if (status === "urgent") return "font-bold text-orange-600";
    if (status === "warning") return "font-semibold text-yellow-600";
    return "";
  };

  const getStatoInfo = (row: AV1Row) => {
    if (row.data_cessazione) return { dotClass: "bg-slate-500", text: "Chiusa · "+formatDate(row.data_cessazione), className: "font-semibold text-slate-700" };
    if (row.is_pratica_only) return { dotClass: "bg-blue-500", text: "Pratica aperta", className: "font-semibold text-blue-700" };
    const scadenzaStatus = getScadenzaStatus(row.ScadenzaVerifica);
    if (scadenzaStatus === "expired") return { dotClass: "bg-red-500", text: "Scaduta", className: "font-bold text-red-700" };
    if (scadenzaStatus === "warning") return { dotClass: "bg-orange-500", text: "In scadenza", className: "font-semibold text-orange-600" };
    if (!row.AV1Conferma) return { dotClass: "bg-orange-500", text: "AV1 da confermare", className: "font-semibold text-orange-700" };
    if (!row.regola_condotta_applicabile && !row.AV2Confermato) return { dotClass: "bg-red-500", text: "AV2 da confermare", className: "font-semibold text-red-700" };
    const av4Info = getAV4Info(row);
    // Lo stato pratica non basta a dichiarare AV4 ricevuto: il verde richiede
    // una compilazione reale del cliente oppure un caricamento manuale reale.
    const av4Ricevuto = !!row.av4_firmato_presente;
    const av4Inviato = !!(av4Info?.Av4InviatoCL || av4Info?.public_sent_at || av4Ricevuto);
    if (!row.regola_condotta_applicabile && !av4Inviato) return { dotClass: "bg-red-500", text: "AV4 da generare", className: "font-semibold text-red-700" };
    if (!row.regola_condotta_applicabile && !av4Ricevuto) return { dotClass: "bg-yellow-400", text: "AV4 inviato - in attesa", className: "font-semibold text-yellow-700" };
    if (row.fascicolo_completo === false) return { dotClass: "bg-yellow-500", text: "Fascicolo incompleto", className: "font-semibold text-yellow-700" };
    return { dotClass: "bg-green-500", text: "Completa", className: "font-semibold text-green-700" };
  };

  const getIconBorderClass = (enabled: boolean) => enabled
    ? "border-2 border-lime-500 shadow-[0_0_10px_rgba(132,204,22,0.9)]"
    : "border-2 border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]";

  const getAV4IconBorderClass = (row: AV1Row) => {
    if (row.regola_condotta_applicabile) return "border-2 border-sky-400";
    const av4Info = getAV4Info(row);
    const av4Ricevuto = !!row.av4_firmato_presente;
    const av4Inviato = !!(av4Info?.Av4InviatoCL || av4Info?.public_sent_at || av4Ricevuto);
    if (av4Ricevuto) return "border-2 border-lime-500 shadow-[0_0_10px_rgba(132,204,22,0.9)]";
    if (av4Inviato) return "border-2 border-yellow-400 shadow-[0_0_10px_rgba(250,204,21,0.9)]";
    return "border-2 border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]";
  };

  const loadSocietaOptions = async () => {
    try {
      const studioId = await getStudioId();
      if (!studioId) return;
      const supabase = getSupabaseClient() as any;
      const { data, error } = await supabase.from("tbRespAVSocieta").select("id, Denominazione, codice_fiscale, antiriciclaggio_enabled").eq("studio_id", studioId).order("Denominazione", { ascending: true });
      if (error) throw new Error(error.message);
      setSocietaOptions(data || []);
    } catch (err: any) {
      console.error("Errore caricamento società:", err?.message || err);
    }
  };

  const loadResponsabili = async () => {
    try {
      const studioId = await getStudioId();
      if (!studioId) return;
      const supabase = getSupabaseClient() as any;
      const { data, error } = await supabase.from("tbRespAV").select("id, cognome_nome, societa_id").eq("studio_id", studioId);
      if (error) throw new Error(error.message);
      setResponsabili(data || []);
    } catch (err: any) {
      console.error("Errore caricamento responsabili:", err?.message || err);
      setResponsabili([]);
    }
  };

  const loadLicenzaAML = async () => {
    try {
      const studioId = await getStudioId();
      if (!studioId) return;
      if (String(studioId) === REVISIONI_BYPASS_ID) {
        setAmlAttivo(true);
        return;
      }
      const supabase = getSupabaseClient() as any;
      const { data, error } = await supabase.from("tbsoftware_licenze").select("piano, prezzo_aml, stato").eq("studio_id", studioId).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      const piano = String(data?.piano || "");
      const prezzoAml = Number(data?.prezzo_aml || 0);
      const stato = String(data?.stato || "");
      setAmlAttivo(stato === "attivo" && (piano.includes("AML") || prezzoAml > 0));
    } catch (err) {
      console.error("Errore caricamento licenza AML:", err);
      setAmlAttivo(false);
    }
  };

  const checkFascicoloDocumenti = async (row: AV1Row) => {
    const supabase = getSupabaseClient() as any;
    let query = supabase.from("tbAVFascicoliDocumenti").select("tipo_documento, origine");
    if (row.pratica_id) query = query.eq("pratica_id", row.pratica_id);
    else if (row.id) query = query.eq("av1_id", row.id);
    else return { completo: false, mancanti: ["Fascicolo non collegato alla pratica"] };
    const { data, error } = await query;
    if (error) return { completo: false, mancanti: ["Errore controllo fascicolo"] };
    const docs = data || [];
    const normalizza = (value: any) => String(value || "").toLowerCase().trim();
    const hasDoc = (check: (doc: any) => boolean) => docs.some(check);

    let regolaDiCondotta = "";
    let av1EsclusoPerRegola = false;

    if (row.Prestazione) {
      const { data: prestazioneData } = await supabase
        .from("tbElencoPrestAR")
        .select("RischioTipoPrestAR, RegolaDiCondotta")
        .eq("TipoPrestazioneAR", row.Prestazione)
        .maybeSingle();

      regolaDiCondotta = String(prestazioneData?.RegolaDiCondotta || "").trim();
      av1EsclusoPerRegola =
        prestazioneData?.RischioTipoPrestAR === "Non significativo" &&
        regolaDiCondotta.length > 0;
    }

    const av1 =
      av1EsclusoPerRegola ||
      hasDoc((doc: any) =>
        ["av1_pdf", "av1 firmato"].includes(normalizza(doc.origine)) ||
        ["av1 firmato", "modulo firmato"].includes(normalizza(doc.tipo_documento))
      );

    const regolaPresente =
      !av1EsclusoPerRegola ||
      hasDoc((doc: any) => normalizza(doc.tipo_documento) === normalizza(regolaDiCondotta));

    const av4Info = getAV4Info(row);
    const av4PathPresente = !!String(
      av4Info?.pdf_firmato_cliente || av4Info?.allegato_pdf_cliente || ""
    ).trim();
    const av4 =
      hasDoc(
        (doc: any) =>
          ["av4_pdf", "av4 firmato"].includes(normalizza(doc.origine)) ||
          normalizza(doc.tipo_documento) === "av4 firmato"
      ) || av4PathPresente;
    const documentoIdentita = hasDoc((doc: any) => ["documento_rappresentante", "documento rappresentante"].includes(normalizza(doc.origine)) || ["documento identità", "documento identita"].includes(normalizza(doc.tipo_documento)));
    const cliente = getCliente(row);
    const nomeCliente = normalizza(cliente?.ragione_sociale || cliente?.cod_cliente);
    const isSocietaCliente = nomeCliente.includes("s.r.l") || nomeCliente.includes("srl") || nomeCliente.includes("s.p.a") || nomeCliente.includes("spa") || nomeCliente.includes("società") || nomeCliente.includes("societa");
    const visura = !isSocietaCliente || hasDoc((doc: any) => normalizza(doc.origine).includes("visura") || normalizza(doc.tipo_documento).includes("visura"));
    const contratto = hasDoc((doc: any) => normalizza(doc.origine).includes("contratto") || normalizza(doc.tipo_documento).includes("contratto"));
    const mancanti: string[] = [];
    if (!av1) mancanti.push("AV1 firmato");
    if (!regolaPresente) mancanti.push(regolaDiCondotta);
    if (!av1EsclusoPerRegola && !av4) mancanti.push("AV4 firmato");
    if (!av1EsclusoPerRegola && !documentoIdentita) mancanti.push("Documento identità");
    if (!av1EsclusoPerRegola && isSocietaCliente && !visura) mancanti.push("Visura camerale");
    if (!av1EsclusoPerRegola && !contratto) mancanti.push("Contratto professionale");
    return { completo: mancanti.length === 0, mancanti, av4Presente: av4, regolaCondottaApplicabile: av1EsclusoPerRegola };
  };

  const loadRowsBySocieta = async (societaId: string) => {
    try {
      setLoading(true);
      setRows([]);
      const supabaseAny = getSupabaseClient() as any;
      const { data: praticheData, error: praticheError } = await supabaseAny.from("tbPraticheAML").select(`id, studio_id, cliente_id, societa_id, data_apertura, data_cessazione, motivo_cessazione, note_cessazione, chiusa_at, chiusa_da, data_prossimo_rinnovo, tipo_prestazione, stato, stato_ciclo, av1_id, av1_corrente_id, av2_id, av2_corrente_id, av4_id, av4_corrente_id, tbclienti (id, cod_cliente, ragione_sociale, codice_fiscale, utente_operatore_id, utente_operatore:tbutenti!tbclienti_utente_operatore_id_fkey (nome, cognome))`).eq("societa_id", societaId).order("data_apertura", { ascending: false });
      if (praticheError) throw praticheError;
      const praticheRows = (praticheData as PraticaAMLRow[]) || [];
      const rowsBase: AV1Row[] = await Promise.all(praticheRows.map(async (pratica) => {
        const [{ data: av1 }, { data: av2 }, { data: av4 }, { data: av7 }] = await Promise.all([
          pratica.av1_corrente_id || pratica.av1_id
            ? supabaseAny.from("tbAV1").select("id, studio_id, cliente_id, societa_id, pratica_id, incaricato_adeguata_verifica_id, DataVerifica, ScadenzaVerifica, AV1Conferma, AV2Generato, AV4Generato, Prestazione").eq("id", pratica.av1_corrente_id || pratica.av1_id).eq("pratica_id", pratica.id).maybeSingle()
            : supabaseAny.from("tbAV1").select("id, studio_id, cliente_id, societa_id, pratica_id, incaricato_adeguata_verifica_id, DataVerifica, ScadenzaVerifica, AV1Conferma, AV2Generato, AV4Generato, Prestazione").eq("pratica_id", pratica.id).order("DataVerifica", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle(),
          pratica.av2_corrente_id || pratica.av2_id ? supabaseAny.from("tbAV2").select("id, confermato").eq("id", pratica.av2_corrente_id || pratica.av2_id).maybeSingle() : supabaseAny.from("tbAV2").select("id, confermato").eq("pratica_id", pratica.id).maybeSingle(),
          pratica.av4_corrente_id || pratica.av4_id
            ? supabaseAny.from("tbAV4").select("id, av1_id, Av4InviatoCL, public_sent_at, compilato_da_cliente, av4_caricato_manualmente, allegato_pdf_cliente, pdf_firmato_cliente").eq("id", pratica.av4_corrente_id || pratica.av4_id).eq("pratica_id", pratica.id).maybeSingle()
            : supabaseAny.from("tbAV4").select("id, av1_id, Av4InviatoCL, public_sent_at, compilato_da_cliente, av4_caricato_manualmente, allegato_pdf_cliente, pdf_firmato_cliente").eq("pratica_id", pratica.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
          supabaseAny.from("tbAMLControlliCostanti").select("data_controllo").eq("pratica_id", pratica.id).order("data_controllo", { ascending: false }).limit(1).maybeSingle(),
        ]);
        return {
          id: av1?.id ? String(av1.id) : "",
          pratica_id: pratica.id,
          societa_id: pratica.societa_id || null,
          studio_id: pratica.studio_id || null,
          cliente_id: pratica.cliente_id || null,
          incaricato_adeguata_verifica_id: av1?.incaricato_adeguata_verifica_id || null,
          DataVerifica: av1?.DataVerifica || pratica.data_apertura || null,
          ScadenzaVerifica: pratica.data_prossimo_rinnovo || av1?.ScadenzaVerifica || null,
          data_prossimo_rinnovo: pratica.data_prossimo_rinnovo || null,
          ultimo_av7: av7?.data_controllo || null,
          AV1Conferma: !!av1?.AV1Conferma,
          AV2Generato: !!av2?.confermato,
          AV2Confermato: !!av2?.confermato,
          AV4Generato: !!av4?.id,
          Prestazione: av1?.Prestazione || pratica.tipo_prestazione || null,
          tbclienti: pratica.tbclienti || null,
          av4_info: av4 || null,
          stato_pratica: pratica.stato || "aperta",
          data_apertura: pratica.data_apertura || null,
          data_cessazione: pratica.data_cessazione || null,
          motivo_cessazione: pratica.motivo_cessazione || null,
          note_cessazione: pratica.note_cessazione || null,
          chiusa_at: pratica.chiusa_at || null,
          chiusa_da: pratica.chiusa_da || null,
          av2_id: av2?.id ? String(av2.id) : null,
          is_pratica_only: !av1?.id,
        };
      }));
      const rowsConFascicolo = await Promise.all(rowsBase.map(async (row) => {
        const check = await checkFascicoloDocumenti(row);
        return { ...row, fascicolo_completo: check.completo, fascicolo_mancanti: check.mancanti, av4_firmato_presente: !!check.av4Presente, regola_condotta_applicabile: !!check.regolaCondottaApplicabile };
      }));
      setRows(rowsConFascicolo);
    } catch (err: any) {
      console.error("Errore loadRowsBySocieta:", err);
      alert(`Errore loadRowsBySocieta: ${err?.message || "errore sconosciuto"}`);
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  const clearAccessState = () => {
    setUnlockedSocietaId(null);
    setRows([]);
    setRicercaCliente("");
    setPassword("");
    setPasswordError("");
    setAv7ReauthRequired(false);
    setShowForgotPasswordInfo(false);
    setWorkingId(null);
    if (typeof window !== "undefined") {
      sessionStorage.removeItem(AML_SESSION_KEY);
      sessionStorage.removeItem(AML_AV7_PROOF_KEY);
    }
  };

  // Chiusura manuale esplicita: non è un timeout aggiuntivo.
  const handleCloseAccess = () => {
    clearAccessState();
    setSocietaFilter("");
    setSelectedSocieta(null);
    if (typeof window !== "undefined") {
      sessionStorage.removeItem(AML_SESSION_KEY);
      sessionStorage.removeItem(AML_SELECTED_SOCIETA_KEY);
    }
    router.replace(router.asPath);
  };

  const unlockSocietaDirectly = async (societa: SocietaOption) => {
    setUnlockedSocietaId(societa.id);
    if (typeof window !== "undefined") {
      sessionStorage.setItem(AML_SESSION_KEY, societa.id);
      sessionStorage.setItem(AML_SELECTED_SOCIETA_KEY, societa.id);
    }
    await loadRowsBySocieta(societa.id);
  };

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await loadSocietaOptions();
      await loadResponsabili();
      await loadLicenzaAML();
      setLoading(false);
    };
    void init();
  }, []);

  useEffect(() => {
    if (!societaFilter || societaOptions.length === 0) {
      setSelectedSocieta(null);
      return;
    }
    setSelectedSocieta(societaOptions.find((s) => s.id === societaFilter) || null);
  }, [societaFilter, societaOptions]);

  useEffect(() => {
    const tryRestoreAccess = async () => {
      if (!societaFilter || !selectedSocieta) {
        setRows([]);
        return;
      }
      if (!selectedSocieta.antiriciclaggio_enabled) {
        await unlockSocietaDirectly(selectedSocieta);
        return;
      }
      if (unlockedSocietaId === societaFilter) {
        await loadRowsBySocieta(societaFilter);
        return;
      }
      setRows([]);
    };
    void tryRestoreAccess();
  }, [societaFilter, selectedSocieta, unlockedSocietaId, responsabili]);

  const isProtectedSocieta = !!selectedSocieta?.antiriciclaggio_enabled;
  const canAccessAntiriciclaggio = !!societaFilter && !!selectedSocieta && (!isProtectedSocieta || unlockedSocietaId === societaFilter);
  const isSocietaSelectionLocked = !!societaFilter && !!selectedSocieta && !!isProtectedSocieta && unlockedSocietaId === societaFilter;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleRouteChangeStart = (url: string) => {
      if (!url.startsWith("/antiriciclaggio")) {
        clearAccessState();
        setSocietaFilter("");
        setSelectedSocieta(null);
        sessionStorage.removeItem(AML_SELECTED_SOCIETA_KEY);
      }
    };
    router.events.on("routeChangeStart", handleRouteChangeStart);
    return () => router.events.off("routeChangeStart", handleRouteChangeStart);
  }, [router.events]);

  const [letteraCliente, setLetteraCliente] = useState<string>("Tutte");
  const lettereAlfabeto = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

  const lettereDisponibili = useMemo(() => {
    const nomi = rows
      .filter((row) => row.societa_id === societaFilter)
      .map((row) => String(getCliente(row)?.ragione_sociale || "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase());
    return new Set(nomi.map((nome) => nome.charAt(0)).filter(Boolean));
  }, [rows, societaFilter]);

  const filteredRows = useMemo(() => {
    if (!societaFilter || !canAccessAntiriciclaggio) return [];
    const ricerca = ricercaCliente.trim().toLocaleLowerCase("it");
    return rows
      .filter((row) => {
        if (row.societa_id !== societaFilter) return false;
        if (filtroStato === "attive" && row.data_cessazione) return false;
        if (filtroStato === "chiuse" && !row.data_cessazione) return false;
        const nomeCliente = String(getCliente(row)?.ragione_sociale || "").trim()
          .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
        if (letteraCliente !== "Tutte" && !nomeCliente.startsWith(letteraCliente)) return false;
        if (!ricerca) return true;
        const cliente = getCliente(row);
        const valori = [cliente?.ragione_sociale, cliente?.cod_cliente, cliente?.codice_fiscale]
          .map((value) => String(value || "").toLocaleLowerCase("it"));
        return valori.some((value) => value.includes(ricerca));
      })
      .sort((a, b) => {
        const clienteA = getCliente(a);
        const clienteB = getCliente(b);
        const nomeA = String(clienteA?.ragione_sociale || clienteA?.cod_cliente || clienteA?.codice_fiscale || "").toLowerCase();
        const nomeB = String(clienteB?.ragione_sociale || clienteB?.cod_cliente || clienteB?.codice_fiscale || "").toLowerCase();
        return nomeA.localeCompare(nomeB, "it");
      });
  }, [rows, societaFilter, canAccessAntiriciclaggio, ricercaCliente, letteraCliente, filtroStato]);

  // Una riga per cliente: gli eventuali incarichi diversi sono selezionabili
  // nella stessa riga, senza duplicare il nominativo.
  const groupedRows = useMemo(() => {
    const grouped = new Map<string, { cliente_id: string; pratiche: AV1Row[] }>();
    for (const row of filteredRows) {
      const key = row.cliente_id || row.pratica_id || row.id;
      if (!grouped.has(key)) grouped.set(key, { cliente_id: key, pratiche: [] });
      grouped.get(key)!.pratiche.push(row);
    }
    return Array.from(grouped.values());
  }, [filteredRows]);

  useEffect(() => {
    if (!router.isReady || !rows.length) return;
    const newPraticaId = typeof router.query.pratica_id === "string" ? router.query.pratica_id : "";
    if (!newPraticaId) return;
    const matched = rows.find((row) => row.pratica_id === newPraticaId && row.societa_id === societaFilter);
    if (matched?.cliente_id) {
      setPraticaSelezionata((prev) => ({ ...prev, [matched.cliente_id!]: newPraticaId }));
    }
  }, [router.isReady, router.query.pratica_id, rows, societaFilter]);

  const handleSocietaChange = (societaId: string) => {
    if (isSocietaSelectionLocked) return;
    setRicercaCliente("");
    setSocietaFilter(societaId);
    if (typeof window !== "undefined") {
      if (societaId) sessionStorage.setItem(AML_SELECTED_SOCIETA_KEY, societaId);
      else sessionStorage.removeItem(AML_SELECTED_SOCIETA_KEY);
      sessionStorage.removeItem(AML_SESSION_KEY);
    }
    setRows([]);
    setPassword("");
    setPasswordError("");
    setShowForgotPasswordInfo(false);
    setWorkingId(null);
    setUnlockedSocietaId(null);
    if (!societaId) {
      setSelectedSocieta(null);
      setAv7ReauthRequired(false);
      return;
    }
    const societa = societaOptions.find((s) => s.id === societaId) || null;
    setSelectedSocieta(societa);
    setAv7ReauthRequired(false);
  };

  const handleUnlockSocieta = async () => {
    try {
      if (!selectedSocieta?.id) return setPasswordError("Seleziona una società.");
      if (!password.trim()) return setPasswordError("Inserisci la password.");
      setPasswordLoading(true);
      setPasswordError("");
      const supabase = getSupabaseClient() as any;
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return setPasswordError("Sessione scaduta. Accedi nuovamente.");
      const res = await fetch("/api/antiriciclaggio/verify-societa-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ societaId: selectedSocieta.id, password: password.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) return setPasswordError(data?.error || "Password non corretta.");
      setUnlockedSocietaId(selectedSocieta.id);
      if (typeof window !== "undefined") {
        sessionStorage.setItem(AML_SESSION_KEY, selectedSocieta.id);
        sessionStorage.setItem(AML_SELECTED_SOCIETA_KEY, selectedSocieta.id);
        if (data.av7AccessProof) sessionStorage.setItem(AML_AV7_PROOF_KEY, data.av7AccessProof);
      }
      setAv7ReauthRequired(false);
      setShowForgotPasswordInfo(false);
      setPassword("");
      await loadRowsBySocieta(selectedSocieta.id);
    } catch (err: any) {
      setPasswordError(err?.message || "Errore durante la verifica password.");
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleNuovoAV1 = () => {
    if (!canAccessAntiriciclaggio) return;
    router.push(selectedSocieta?.id ? `/antiriciclaggio/pratiche/nuovo?societa_id=${selectedSocieta.id}` : "/antiriciclaggio/pratiche/nuovo");
  };

  const handleAggiungiPrestazione = (row: AV1Row) => {
    if (!canAccessAntiriciclaggio || !row.cliente_id || !row.societa_id) return;
    const params = new URLSearchParams({
      cliente_id: row.cliente_id,
      societa_id: row.societa_id,
    });
    router.push(`/antiriciclaggio/pratiche/nuovo?${params.toString()}`);
  };

  const handleApriAV1 = (row: AV1Row) => {
    if (!canAccessAntiriciclaggio) return;
    if (row.id) return void router.push(`/antiriciclaggio/modello-av1?id=${row.id}&pratica_id=${row.pratica_id || ""}&societa_id=${row.societa_id || ""}`);
    if (row.pratica_id) return void router.push(`/antiriciclaggio/modello-av1?pratica_id=${row.pratica_id}&societa_id=${row.societa_id || ""}&cliente_id=${row.cliente_id || ""}&studio_id=${row.studio_id || ""}`);
  };

  const handleApriAV2 = (row: AV1Row) => {
    if (!canAccessAntiriciclaggio) return;
    router.push(`/antiriciclaggio/modello-av2?pratica_id=${row.pratica_id || ""}&societa_id=${row.societa_id || ""}&cliente_id=${row.cliente_id || ""}&studio_id=${row.studio_id || ""}`);
  };

  const handleApriAV4 = (row: AV1Row) => {
    if (!canAccessAntiriciclaggio) return;
    router.push(`/antiriciclaggio/modello-av4?pratica_id=${row.pratica_id || ""}&societa_id=${row.societa_id || ""}&cliente_id=${row.cliente_id || ""}&studio_id=${row.studio_id || ""}`);
  };

  const handleApriAV7 = (row: AV1Row) => {
    if (!canAccessAntiriciclaggio || !row.pratica_id) return;
    // La password già verificata nell'elenco può avere una sessione
    // precedente al nuovo token AV7: chiedere lo sblocco, non mostrare
    // una pagina con errore e non aggirare la protezione.
    if (isProtectedSocieta && !sessionStorage.getItem(AML_AV7_PROOF_KEY)) {
      setPasswordError("");
      setAv7ReauthRequired(true);
      return;
    }
    router.push(`/antiriciclaggio/controllo-costante?pratica_id=${row.pratica_id}`);
  };

  const handleApriDocumenti = (row: AV1Row) => {
    if (!canAccessAntiriciclaggio) return;
    const query = new URLSearchParams({ pratica_id: row.pratica_id || "", av1_id: row.id || "", cliente_id: row.cliente_id || "", societa_id: row.societa_id || "", studio_id: row.studio_id || "" });
    router.push(`/antiriciclaggio/fascicolo-documenti?${query.toString()}`);
  };

  const oggiRoma = () => new Intl.DateTimeFormat("sv-SE", { timeZone:"Europe/Rome", year:"numeric", month:"2-digit", day:"2-digit" }).format(new Date());
  const apriChiusura = (row: AV1Row) => {
    if (!canAccessAntiriciclaggio || !row.pratica_id) return;
    if (isProtectedSocieta && !sessionStorage.getItem(AML_AV7_PROOF_KEY)) { setPasswordError(""); setAv7ReauthRequired(true); return; }
    setChiusura(row); setDataCessazione(row.data_cessazione || oggiRoma()); setMotivoCessazione(row.motivo_cessazione || "Cessazione incarico professionale"); setNoteCessazione(row.note_cessazione || ""); setErroreChiusura("");
  };
  const confermaChiusura = async () => {
    if (!chiusura?.pratica_id || chiusura.data_cessazione || workingId) return;
    setWorkingId(chiusura.pratica_id); setErroreChiusura("");
    try {
      const {data:{session}}=await (getSupabaseClient() as any).auth.getSession();
      if (!session?.access_token) throw new Error("Sessione non valida");
      const response=await fetch("/api/antiriciclaggio/pratiche/chiudi",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.access_token}`,"x-aml-av7-proof":sessionStorage.getItem(AML_AV7_PROOF_KEY)||""},body:JSON.stringify({pratica_id:chiusura.pratica_id,data_cessazione:dataCessazione,motivo_cessazione:motivoCessazione,note_cessazione:noteCessazione})});
      const body=await response.json(); if (!response.ok||!body.ok) throw new Error(body.error||"Errore chiusura");
      setRows(prev=>prev.map(row=>row.pratica_id===chiusura.pratica_id?{...row,...body.chiusura}:row));
      setChiusura(null);
    } catch(e:any) {setErroreChiusura(e?.message||"Chiusura non riuscita");} finally {setWorkingId(null);}
  };
  const stampaCessazione = () => {
    if (!chiusura?.data_cessazione) return;
    const w=window.open("","_blank"); if(!w)return;
    w.document.title="Attestazione cessazione incarico AML";
    const h=w.document.createElement("h1"); h.textContent="Attestazione interna di cessazione incarico AML"; w.document.body.appendChild(h);
    const lines=["Cliente: "+(getCliente(chiusura)?.ragione_sociale||"-"),"Pratica: "+chiusura.pratica_id,"Prestazione: "+(chiusura.Prestazione||"-"),"Data cessazione: "+formatDate(chiusura.data_cessazione),"Motivazione: "+(chiusura.motivo_cessazione||"-"),"Note: "+(chiusura.note_cessazione||"-"),"Registrazione: "+(chiusura.chiusa_at?new Date(chiusura.chiusa_at).toLocaleString("it-IT"):"-"),"Operatore ID: "+(chiusura.chiusa_da||"-"),"La presente attestazione interna non costituisce marca temporale né prova autonoma della data certa in senso giuridico."];
    lines.forEach(line=>{const p=w.document.createElement("p");p.textContent=line;w.document.body.appendChild(p);});w.document.body.style.cssText="font:14px Arial;max-width:740px;margin:40px auto;line-height:1.6";w.opener=null;w.print();
  };
  const handleEliminaCompleto = async (row: AV1Row) => {
    if (!canAccessAntiriciclaggio || !row.pratica_id) return;
    if (row.data_cessazione) return alert("Pratica chiusa: non eliminabile.");
    if (!window.confirm("Eliminazione definitiva: usare solo per pratiche create per errore, mai per cessazione di un incarico. Confermi?")) return;
    const supabaseAny = getSupabaseClient() as any;
    setWorkingId(row.pratica_id);
    try {
      const { data: { session }, error: sessionError } = await supabaseAny.auth.getSession();
      if (sessionError || !session?.access_token) {
        return alert("Sessione non valida. Effettua nuovamente l'accesso.");
      }

      const response = await fetch("/api/antiriciclaggio/pratiche/delete", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ pratica_id: row.pratica_id }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body?.ok) {
        return alert(body?.error || "Errore eliminazione pratica AML");
      }
      await loadRowsBySocieta(societaFilter);
    } finally {
      setWorkingId(null);
    }
  };

  return (
    <div className="p-6">
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <h1 className="text-2xl font-bold">Elenco Antiriciclaggio</h1>
        <div className="flex items-center gap-2">
          {canAccessAntiriciclaggio && isProtectedSocieta && <button type="button" onClick={handleCloseAccess} className="rounded-xl border border-red-300 bg-white px-4 py-2 text-red-700 hover:bg-red-50">Chiudi accesso</button>}
          <button type="button" onClick={handleNuovoAV1} disabled={!canAccessAntiriciclaggio} className={`rounded-xl border px-4 py-2 font-semibold text-white ${canAccessAntiriciclaggio ? "border-[#0369a1] bg-[#0369a1] hover:border-[#0284c7] hover:bg-[#0284c7]" : "cursor-not-allowed border-gray-400 bg-gray-400"}`}>Nuova pratica</button>
        </div>
      </div>

      <div className="mb-4 max-w-md">
        <label className="mb-1 block text-sm font-medium">Seleziona soggetto responsabile</label>
        <select className={`w-full rounded-md border px-3 py-2 ${isSocietaSelectionLocked ? "cursor-not-allowed bg-gray-100 text-gray-500" : ""}`} value={societaFilter} onChange={(e) => handleSocietaChange(e.target.value)} disabled={isSocietaSelectionLocked}>
          <option value="">Seleziona soggetto responsabile</option>
          {societaOptions.map((soc) => <option key={soc.id} value={soc.id}>{soc.Denominazione}</option>)}
        </select>
        {isSocietaSelectionLocked && selectedSocieta && <div className="mt-2 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">Accesso attivo su <span className="font-semibold">{selectedSocieta.Denominazione}</span>. Per cambiare soggetto responsabile usa prima <span className="font-semibold">Chiudi accesso</span>.</div>}
        {selectedSocieta && isProtectedSocieta && (!canAccessAntiriciclaggio || av7ReauthRequired) && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
            <label htmlFor="aml-password-inline" className="mb-1 block text-sm font-semibold text-amber-900">
              {av7ReauthRequired ? "Verifica nuovamente la password per AV7" : "Password del soggetto responsabile"}
            </label>
            <form onSubmit={(e) => { e.preventDefault(); if (!passwordLoading) void handleUnlockSocieta(); }} className="flex flex-wrap gap-2">
              <input id="aml-password-inline" type="password" autoComplete="current-password"
                value={password} onChange={(e) => setPassword(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-500"
                aria-invalid={!!passwordError} aria-describedby={passwordError ? "aml-password-error" : undefined} />
              <button type="submit" disabled={passwordLoading || !password.trim()}
                className="rounded-lg bg-[#0369a1] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {passwordLoading ? "Verifica..." : "Sblocca"}
              </button>
            </form>
            {passwordError && <p id="aml-password-error" role="alert" className="mt-2 text-sm text-red-700">{passwordError}</p>}
          </div>
        )}
      </div>

      {canAccessAntiriciclaggio && <div className="mb-3 flex flex-wrap gap-2">{(["attive","chiuse","tutte"] as const).map(f=><button type="button" key={f} onClick={()=>{setFiltroStato(f);setLetteraCliente("Tutte");}} className={`rounded border px-3 py-1.5 text-sm ${filtroStato===f?"bg-sky-700 text-white border-sky-700":"bg-white text-slate-700 border-slate-300"}`}>{f==="attive"?"Pratiche attive":f==="chiuse"?"Pratiche chiuse":"Tutte le pratiche"}</button>)}</div>}
      {canAccessAntiriciclaggio && (
        <div className="mb-4 max-w-md">
          <label className="mb-1 block text-sm font-medium">Ricerca cliente</label>
          <input
            type="search"
            value={ricercaCliente}
            onChange={(e) => setRicercaCliente(e.target.value)}
            placeholder="Cerca nominativo, codice cliente o C.F...."
            className="w-full rounded-md border bg-white px-3 py-2 outline-none focus:border-blue-500"
          />
        </div>
      )}

      {canAccessAntiriciclaggio && (
        <div className="mb-4 rounded-lg border border-sky-200 bg-sky-50 p-2 shadow-sm">
          <style jsx global>{`
            button.aml-letter[data-state="selected"],
            button.aml-letter[data-state="selected"]:disabled {
              background: #0369a1 !important;
              background-color: #0369a1 !important;
              color: #ffffff !important;
              -webkit-text-fill-color: #ffffff !important;
              border-color: #075985 !important;
              opacity: 1 !important;
            }
            button.aml-letter[data-state="available"] {
              background: #ffffff !important;
              background-color: #ffffff !important;
              color: #075985 !important;
              -webkit-text-fill-color: #075985 !important;
              border-color: #7dd3fc !important;
              opacity: 1 !important;
            }
            button.aml-letter[data-state="unavailable"],
            button.aml-letter[data-state="unavailable"]:disabled {
              background: #cbd5e1 !important;
              background-color: #cbd5e1 !important;
              color: #475569 !important;
              -webkit-text-fill-color: #475569 !important;
              border-color: #94a3b8 !important;
              opacity: 1 !important;
              cursor: not-allowed !important;
            }
          `}</style>
          <div className="grid w-full grid-cols-[repeat(27,minmax(0,1fr))] gap-1">
            {["Tutte", ...lettereAlfabeto].map((lettera) => {
              const attiva = letteraCliente === lettera;
              const disponibile = lettera === "Tutte" || lettereDisponibili.has(lettera);
              return (
                <button
                  key={lettera}
                  type="button"
                  disabled={!disponibile}
                  data-state={attiva ? "selected" : disponibile ? "available" : "unavailable"}
                  style={{ background: attiva ? "#0369a1" : disponibile ? "#ffffff" : "#cbd5e1", backgroundColor: attiva ? "#0369a1" : disponibile ? "#ffffff" : "#cbd5e1", color: attiva ? "#ffffff" : disponibile ? "#075985" : "#475569", borderColor: attiva ? "#075985" : disponibile ? "#7dd3fc" : "#94a3b8", WebkitTextFillColor: attiva ? "#ffffff" : disponibile ? "#075985" : "#475569", opacity: 1 }}
                  onClick={() => setLetteraCliente(lettera)}
                  className="aml-letter relative flex h-9 min-w-0 w-full items-center justify-center rounded-md border px-0 text-[11px] font-bold"
                >
                  <span className="absolute inset-0 rounded-md" style={{ backgroundColor: attiva ? "#0369a1" : disponibile ? "#ffffff" : "#cbd5e1", border: `1px solid ${attiva ? "#075985" : disponibile ? "#7dd3fc" : "#94a3b8"}` }} />
                  <span className="relative z-10" style={{ color: attiva ? "#ffffff" : disponibile ? "#075985" : "#475569" }}>{lettera}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {selectedSocieta && isProtectedSocieta && !canAccessAntiriciclaggio && <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Per visualizzare le pratiche antiriciclaggio della società selezionata è necessaria l’autenticazione con password.</div>}

      {loading ? <div>Caricamento...</div> : !societaFilter ? <div>Seleziona un soggetto responsabile per visualizzare le pratiche</div> : !canAccessAntiriciclaggio ? <div>Accesso riservato: inserisci la password della società per consultare le pratiche.</div> : (
        <div className="overflow-x-auto rounded-lg border bg-white">
          <table className="w-full text-sm">
            <thead className="bg-gray-100"><tr><th className="p-3 text-left">Stato</th><th className="p-3 text-left">Cliente</th><th className="p-3 text-left">Utente di riferimento</th><th className="p-3 text-left">Data verifica</th><th className="p-3 text-left">Scadenza verifica</th><th className="p-3 text-center">Ultimo AV7</th><th className="p-2 text-center">AV1<br/>conferma</th><th className="p-2 text-center">AV2<br/>confermato</th><th className="p-2 text-center">AV4<br/>inviato</th><th className="p-2 text-center">AV4<br/>manuale</th><th className="p-2 text-center">AV4<br/>confermato</th><th className="p-3 text-center">Azioni</th></tr></thead>
            <tbody>
              {filteredRows.length === 0 ? <tr><td colSpan={12} className="p-4 text-center">{ricercaCliente ? "Nessun cliente corrisponde alla ricerca" : "Nessuna pratica trovata per il soggetto responsabile selezionato"}</td></tr> : groupedRows.map((group) => {
                const row = group.pratiche.find((pratica) => pratica.pratica_id === praticaSelezionata[group.cliente_id]) || group.pratiche[0];
                const cliente = getCliente(row);
                const av4Info = getAV4Info(row);
                const nomeCliente = cliente?.ragione_sociale || cliente?.cod_cliente || cliente?.codice_fiscale || "-";
                const statoInfo = getStatoInfo(row);
                return <tr key={row.pratica_id || row.id} className={`border-t ${getRowClassName(row)}`}>
                  <td className={`p-3 ${statoInfo.className}`}><div className="flex items-center gap-3"><span className={`inline-block h-5 w-5 rounded-full ${statoInfo.dotClass} shadow`}/><span>{statoInfo.text}</span></div></td>
                  <td className="p-3">
                    <div className="text-[15px] font-semibold leading-snug text-slate-900">{nomeCliente}</div>
                    <div className="mt-1 text-xs text-slate-600">Prestazione selezionata: <span className="font-semibold text-slate-800">{row.Prestazione || "Da definire"}</span></div>
                    <button type="button" onClick={() => handleAggiungiPrestazione(row)}
                      className="mt-2 rounded-md border border-sky-500 bg-white px-2 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-50"
                      title="Crea una nuova pratica AML per un'altra prestazione dello stesso cliente">
                      + Aggiungi prestazione
                    </button>
                    {group.pratiche.length > 1 && (
                      <label className="mt-2 block text-xs text-slate-600">
                        Incarichi AML ({group.pratiche.length})
                        <select
                          className="mt-1 block w-full max-w-xs rounded border border-sky-200 bg-white p-1 text-xs"
                          value={row.pratica_id || ""}
                          onChange={(event) => setPraticaSelezionata((prev) => ({
                            ...prev,
                            [group.cliente_id]: event.target.value,
                          }))}
                        >
                          {group.pratiche.map((pratica) => (
                            <option key={pratica.pratica_id || pratica.id} value={pratica.pratica_id || ""}>
                              {pratica.Prestazione || "Incarico"} · {formatDate(pratica.DataVerifica)}{pratica.data_cessazione?" · Chiusa "+formatDate(pratica.data_cessazione):""}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </td>
                  <td className="p-3">{cliente?.utente_operatore ? `${cliente.utente_operatore.nome || ""} ${cliente.utente_operatore.cognome || ""}`.trim() || "-" : "-"}</td>
                  <td className="p-3">{formatDate(row.DataVerifica)}</td>
                  <td className={`p-3 ${row.data_cessazione?"text-slate-500":getScadenzaCellClassName(row.ScadenzaVerifica)}`}>{row.data_cessazione?"—":formatDate(row.ScadenzaVerifica)}</td>
                  <td className="p-3 text-center">{formatDate(row.ultimo_av7)}</td>
                  <td className="p-2 text-center">{row.AV1Conferma ? "Sì" : "No"}</td>
                  <td className="p-2 text-center">{row.AV2Confermato ? "Sì" : "No"}</td>
                  <td className="p-2 text-center">{av4Info?.Av4InviatoCL || av4Info?.public_sent_at ? "Sì" : "No"}</td>
                  <td className="p-2 text-center">{av4Info?.av4_caricato_manualmente ? "Sì" : "-"}</td>
                  <td className="p-2 text-center">{row.av4_firmato_presente ? "Sì" : "No"}</td>
                  <td className="p-3"><div className="flex items-center justify-center gap-3">
                    <button disabled={!!row.data_cessazione&&!row.id} onClick={() => row.data_cessazione ? router.push("/antiriciclaggio/stampa-av1?id="+encodeURIComponent(String(row.id||""))) : handleApriAV1(row)} className={`rounded-[28px] bg-white p-1 ${getIconBorderClass(!!row.AV1Conferma)}`}>AV1</button>
                    <button disabled={!!row.data_cessazione&&!row.av2_id} onClick={() => row.data_cessazione ? router.push("/antiriciclaggio/stampa-av2?id="+encodeURIComponent(String(row.av2_id||""))) : handleApriAV2(row)} className={`rounded-[28px] bg-white p-1 ${getIconBorderClass(!!row.AV2Confermato)}`}>AV2</button>
                    <button disabled={!!row.data_cessazione&&!av4Info?.id} onClick={() => row.data_cessazione ? router.push("/antiriciclaggio/stampa-av4?id="+encodeURIComponent(String(av4Info?.id||""))) : handleApriAV4(row)} className={`rounded-[28px] bg-white p-1 ${getAV4IconBorderClass(row)}`}>AV4</button>
                    <button onClick={() => handleApriAV7(row)} className="rounded border border-sky-500 bg-white px-2 py-1 text-xs font-bold text-sky-700" title="Controllo costante e storico">AV7</button>
                    <button onClick={() => handleApriDocumenti(row)} className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-blue-500 bg-white"><FolderOpen className="h-4 w-4 text-blue-600"/></button>
                    <button type="button" title={row.data_cessazione?"Dettagli cessazione":"Chiudi pratica AML"} aria-label={row.data_cessazione?"Dettagli cessazione":"Chiudi pratica AML"} onClick={()=>apriChiusura(row)} className="flex h-8 w-8 items-center justify-center rounded-full border border-orange-500 bg-white text-orange-600"><LockKeyhole className="h-4 w-4"/></button>
                    {!row.data_cessazione&&<button title="Elimina pratica errata" onClick={() => handleEliminaCompleto(row)} className="flex h-8 w-8 items-center justify-center rounded-full bg-white"><Trash2 className="h-4 w-4 text-red-500"/></button>}
                  </div></td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      )}



      {chiusura&&<div role="dialog" aria-modal="true" aria-label="Chiusura pratica AML" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"><div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <h2 className="text-xl font-bold text-slate-900">{chiusura.data_cessazione?"Pratica AML chiusa":"Chiudi pratica AML"}</h2><p className="mt-1 text-sm text-slate-600">{getCliente(chiusura)?.ragione_sociale} · {chiusura.Prestazione}</p>
        <div className="mt-4 space-y-3"><label className="block text-sm">Data cessazione incarico *<input type="date" className="mt-1 block rounded border p-2" value={dataCessazione} min={chiusura.data_apertura?.slice(0,10)} max={oggiRoma()} disabled={!!chiusura.data_cessazione||!!workingId} onChange={e=>setDataCessazione(e.target.value)}/></label>
        <label className="block text-sm">Motivazione *<select className="mt-1 block w-full rounded border p-2" value={motivoCessazione} disabled={!!chiusura.data_cessazione||!!workingId} onChange={e=>setMotivoCessazione(e.target.value)}>{["Cessazione incarico professionale","Revoca del mandato","Rinuncia all'incarico","Cessazione attività del cliente","Altro"].map(m=><option key={m}>{m}</option>)}</select></label>
        <label className="block text-sm">Note e riferimenti alla PEC / documento di cessazione<textarea className="mt-1 block w-full rounded border p-2" rows={3} value={noteCessazione} disabled={!!chiusura.data_cessazione||!!workingId} onChange={e=>setNoteCessazione(e.target.value)}/></label>
        <p className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Conservazione minima: 10 anni dalla cessazione. Il fascicolo rimane consultabile. Per documentare la data certa allega la PEC o altro documento idoneo al fascicolo prima di chiuderlo. La registrazione interna non equivale a una marca temporale.</p>
        {chiusura.chiusa_at&&<p className="text-xs text-slate-600">Registrata il {new Date(chiusura.chiusa_at).toLocaleString("it-IT")} · Operatore {chiusura.chiusa_da}</p>}
        {erroreChiusura&&<p role="alert" className="text-sm text-red-700">{erroreChiusura}</p>}
        <div className="flex justify-end gap-2"><button type="button" disabled={!!workingId} className="rounded border px-4 py-2" onClick={()=>setChiusura(null)}>Chiudi finestra</button>{chiusura.data_cessazione?<button type="button" className="rounded bg-sky-700 px-4 py-2 text-white" onClick={stampaCessazione}>Stampa attestazione</button>:<button type="button" disabled={!!workingId||!dataCessazione||(motivoCessazione==="Altro"&&!noteCessazione.trim())} onClick={()=>void confermaChiusura()} className="rounded bg-orange-600 px-4 py-2 text-white disabled:opacity-50">{workingId?"Registrazione...":"Conferma cessazione"}</button>}</div></div></div></div>}
    </div>
  );
}
