import {importoContenzioso} from "@/utils/contenziosoDocumenti";
import { apriDocumentoContenzioso, caricaDocumentoContenzioso, nomeDocumento } from "@/utils/contenziosoDocumenti";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { getSupabaseClient } from "@/lib/supabaseClient";
import {
  calcolaGiorniResidui,
  getClasseGiorniResidui,
  getLabelGiorniResidui,
} from "@/utils/contenziosoScadenze";

type Cliente = {
  id: string;
  ragione_sociale?: string | null;
  email?: string | null;
};

type TipoAtto = {
  id: string;
  descrizione: string;
  giorni_scadenza: number;
};


type TributoConstatazione = {
  id: string;
  descrizione: string;
};

type Utente = {
  id: string;
  nome: string | null;
  cognome: string | null;
};

const TIPO_ATTO_AVVISO_BONARIO = "Avviso bonario";
const BUCKET = "messaggi-allegati";

const initialForm = {
  cliente_id: "",
  numero_atto: "",
  tributo_constatazione_id: "",
  anno_riferimento: "",
  data_emissione: "",
  data_ricezione: "",
  importo_dovuto: "",
  importo_sgravato: "",
  importo_residuo: "0",
  motivazione: "",
  contestazione: "No",
  tipo_contestazione: "",
  data_invio_contestazione: "",
  responso: "",
  comunicato_al_cliente: false,
  data_comunicazione: "",
  operatore_responsabile_id: "",
  pratica_chiusa: false,
  allegato_atto: "",
  allegato_civis: "",
  allegato_responso: "",
  rateizzato:false,
  allegato_piano_rateizzazione:"",
  allegati_modelli_rateizzazione:[] as string[],
};

export default function NuovoAvvisoBonario() {
  const router = useRouter();

  const [studioId, setStudioId] = useState("");
  const [tipoAtto, setTipoAtto] = useState<TipoAtto | null>(null);
  const [clienti, setClienti] = useState<Cliente[]>([]);
  const [tributiConstatazione, setTributiConstatazione] = useState<TributoConstatazione[]>([]);
  const [utenti, setUtenti] = useState<Utente[]>([]);
  const [form, setForm] = useState(initialForm);
  const schemaRate=false;
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const uploadLock=useRef(false);
  const [uploading,setUploading]=useState(false);
  const [errore, setErrore] = useState("");
  const [successo, setSuccesso] = useState("");

  useEffect(() => {
    loadData();
  }, []);

 const toNumber=importoContenzioso;

const formatCurrencyInput = (val: string) => {
  const num = toNumber(val);
  if (!num) return "";

  return num.toLocaleString("it-IT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

 const addDays = (dateString: string, days: number) => {
  if (!dateString) return "";

  const [yyyy, mm, dd] = dateString.split("-").map(Number);

  if (!yyyy || !mm || !dd) return "";

  const date = new Date(yyyy, mm - 1, dd);
  date.setDate(date.getDate() + days);

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const giorniScadenza = tipoAtto?.giorni_scadenza ?? 0;

const dataScadenza =
  form.data_ricezione && giorniScadenza > 0
    ? addDays(form.data_ricezione, giorniScadenza)
    : "";

const giorniResidui = calcolaGiorniResidui(dataScadenza);

  const loadData = async () => {
    const supabase = getSupabaseClient();

    setLoading(true);
    setErrore("");

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (session?.user?.email) {
      const { data: utente } = await supabase
        .from("tbutenti")
        .select("studio_id")
        .eq("email", session.user.email)
        .maybeSingle();

      if ((utente as any)?.studio_id) {
        setStudioId((utente as any).studio_id);
      }
    }

  const [clientiRes, tipoAttoRes, tributiConstatazioneRes, utentiRes] = await Promise.all([
  supabase
    .from("tbclienti")
    .select("id, ragione_sociale, email")
    .order("ragione_sociale", { ascending: true }),

  (supabase as any)
    .from("tbcontenzioso_tipi_atto")
    .select("id, descrizione, giorni_scadenza")
    .ilike("descrizione", TIPO_ATTO_AVVISO_BONARIO)
    .eq("attivo", true)
    .single(),

  (supabase as any)
    .from("tbcontenzioso_tributi_constatazione")
    .select("id, descrizione")
    .eq("attivo", true)
    .order("ordine", { ascending: true }),
    
    supabase
  .from("tbutenti")
  .select("id, nome, cognome")
  .order("cognome", { ascending: true }),
]);
    
    if (clientiRes.error) {
      setErrore("Errore nel caricamento dei clienti.");
      setLoading(false);
      return;
    }

    if (tipoAttoRes.error) {
      setErrore("Tipo atto Avviso bonario non trovato.");
      setLoading(false);
      return;
    }

    if (tributiConstatazioneRes.error) {
  setErrore("Errore nel caricamento dei tributi/contributi.");
  setLoading(false);
  return;
}

    if (utentiRes.error) {
  setErrore("Errore nel caricamento degli operatori.");
  setLoading(false);
  return;
}

    setClienti((clientiRes.data || []) as Cliente[]);
    setTributiConstatazione(
  (tributiConstatazioneRes.data || []) as TributoConstatazione[]
);
    setUtenti((utentiRes.data || []) as Utente[]);
    setTipoAtto(tipoAttoRes.data as TipoAtto);
    setLoading(false);
  };

  const handleChange = (
    field: keyof typeof initialForm,
    value: string | boolean
  ) => {
    setForm((prev) => {
      const next = {
        ...prev,
        [field]: value,
      };

      if(field==="contestazione"&&value==="Importo dovuto"){next.responso="";next.importo_sgravato="0";next.importo_residuo=String(toNumber(next.importo_dovuto));}
      if(field==="importo_dovuto"&&next.contestazione==="Importo dovuto"){next.importo_sgravato="0";next.importo_residuo=String(toNumber(next.importo_dovuto));return next;}
      if (field === "responso" && typeof value === "string") {
        const dovuto = toNumber(next.importo_dovuto);

        if (!value) {
          next.importo_sgravato = "";
          next.importo_residuo = "0";
        }

        if (value === "Sgravio totale") {
          next.importo_sgravato = String(dovuto);
          next.importo_residuo = "0";
        }

        if (value === "Sgravio parziale") {
          next.importo_sgravato = "";
          next.importo_residuo = "";
        }

        if (value === "Respinto") {
          next.importo_sgravato = "0";
          next.importo_residuo = String(dovuto);
        }
      }

      if (field === "importo_dovuto" && typeof value === "string") {
        const dovuto = toNumber(value);
        const sgravato = toNumber(next.importo_sgravato);

        if (!next.responso) {
          next.importo_residuo = "0";
        }

        if (next.responso === "Sgravio totale") {
          next.importo_sgravato = String(dovuto);
          next.importo_residuo = "0";
        }

        if (next.responso === "Respinto") {
          next.importo_sgravato = "0";
          next.importo_residuo = String(dovuto);
        }

        if (next.responso === "Sgravio parziale") {
          next.importo_residuo = String(Math.max(dovuto - sgravato, 0));
        }
      }

      if (field === "importo_sgravato" && typeof value === "string") {
        const dovuto = toNumber(next.importo_dovuto);
        const sgravato = toNumber(value);

        if (next.responso === "Sgravio parziale") {
          next.importo_residuo = String(Math.max(dovuto - sgravato, 0));
        }
      }

      return next;
    });
  };

  const openPdf = async (path:string) => { try { await apriDocumentoContenzioso(path); } catch(e:any) {setErrore(e.message||"Impossibile aprire il PDF.");} };

  const removePdf = async (field:"allegato_atto" | "allegato_civis" | "allegato_responso" | "allegato_piano_rateizzazione",path:string) => {
    if(path&&!uploadLock.current&&!saving)handleChange(field,"");
  };

  const handlePdfUpload = async (field: "allegato_atto" | "allegato_civis" | "allegato_responso" | "allegato_piano_rateizzazione",file:File|null) => {
    if(!file||uploadLock.current||saving)return;
    uploadLock.current=true;setUploading(true);setErrore("");
    try{const path=await caricaDocumentoContenzioso("avvisi-bonari",field,file);handleChange(field,path);}
    catch(e:any){setErrore("Caricamento non riuscito: "+(e.message||"errore storage"));}
    finally{uploadLock.current=false;setUploading(false);}
  };

  const handleSave = async (sendEmail=false) => {
    if(uploadLock.current||saving)return;
    const supabase = getSupabaseClient();

    setErrore("");
    setSuccesso("");

    if (!studioId) {
      setErrore("Studio non trovato.");
      return;
    }

    if (!tipoAtto?.id) {
      setErrore("Tipo atto Avviso bonario non trovato.");
      return;
    }

    if (!form.cliente_id) {
      setErrore("Seleziona un cliente.");
      return;
    }

 if (!form.operatore_responsabile_id) {
  setErrore("Seleziona l'operatore responsabile.");
  return;
}

if (!form.numero_atto.trim()) {
  setErrore("Inserisci il numero atto.");
  return;
}

if (!form.tributo_constatazione_id) {
  setErrore("Seleziona il tributo/contributo.");
  return;
}

if (!form.anno_riferimento) {
  setErrore("Inserisci l'anno di riferimento.");
  return;
}

if (!form.data_emissione) {
  setErrore("Inserisci la data di emissione.");
  return;
}

if (!form.data_ricezione) {
  setErrore("Inserisci la data di ricezione.");
  return;
}

if (!form.importo_dovuto || toNumber(form.importo_dovuto) <= 0) {
  setErrore("Inserisci l'importo dovuto.");
  return;
}

    setSaving(true);

    const payload = {
      studio_id: studioId,
      cliente_id: form.cliente_id,
      numero_atto: form.numero_atto.trim(),
      tipo_atto: TIPO_ATTO_AVVISO_BONARIO,
      tipo_atto_id: tipoAtto.id,
      tributo_constatazione_id: form.tributo_constatazione_id || null,
      anno_riferimento: form.anno_riferimento
        ? Number(form.anno_riferimento)
        : null,
      data_emissione: form.data_emissione || null,
      data_ricezione: form.data_ricezione,
      giorni_restanti: giorniResidui,
      importo_dovuto: form.importo_dovuto ? toNumber(form.importo_dovuto) : null,
      importo_sgravato: form.importo_sgravato
        ? toNumber(form.importo_sgravato)
        : null,
      importo_residuo: form.importo_residuo
        ? toNumber(form.importo_residuo)
        : null,
      motivazione: form.motivazione || null,
      contestazione: form.contestazione==="Importo dovuto"?"No":form.contestazione,
      ...((schemaRate||form.rateizzato||form.allegato_piano_rateizzazione||form.allegati_modelli_rateizzazione.length||form.contestazione==="Importo dovuto")?{rateizzato:form.rateizzato,allegato_piano_rateizzazione:form.allegato_piano_rateizzazione||null,allegati_modelli_rateizzazione:form.allegati_modelli_rateizzazione,importo_dovuto_confermato:form.contestazione==="Importo dovuto"}:{}),
      tipo_contestazione: form.tipo_contestazione || null,
      data_invio_contestazione: form.data_invio_contestazione || null,
      responso: form.responso || null,
      comunicato_al_cliente: form.comunicato_al_cliente,
      data_comunicazione: form.data_comunicazione || null,
      operatore_responsabile_id: form.operatore_responsabile_id || null,
      pratica_chiusa: form.pratica_chiusa,
      allegato_atto: form.allegato_atto || null,
      allegato_civis: form.allegato_civis || null,
      allegato_responso: form.allegato_responso || null,
    };

    const { data:saved,error } = await (supabase as any)
      .from("tbcontenzioso_avvisi_bonari")
      .insert(payload).select("id").single();

    setSaving(false);

    if (error||!saved?.id) {
      console.error(error);
      setErrore("Errore durante il salvataggio dell'avviso bonario.");
      return;
    }

    setSuccesso("Avviso bonario salvato correttamente.");
    if(sendEmail){void router.push("/contenzioso/avvisi-bonari/"+saved.id+"?email=1");return;}
    router.push("/contenzioso");
  };

  if (loading) {
    return <div className="p-6">Caricamento...</div>;
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="mx-auto max-w-6xl rounded-2xl bg-white p-6 shadow">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-bold text-gray-900">
            Nuovo avviso bonario
          </h1>

          <button
            type="button"
            onClick={() => router.push("/contenzioso")}
            className="rounded-lg border px-4 py-2 text-sm hover:bg-gray-100"
          >
            Indietro
          </button>
        </div>

        {errore && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {errore}
          </div>
        )}

        {successo && (
          <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
            {successo}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <label className="mb-1 block text-sm font-medium">Cliente</label>
            <select
              value={form.cliente_id}
              onChange={(e) => handleChange("cliente_id", e.target.value)}
              className="w-full rounded-lg border p-2"
            >
              <option value="">Seleziona cliente</option>
              {clienti.map((cliente) => (
                <option key={cliente.id} value={cliente.id}>
                  {cliente.ragione_sociale || "Cliente senza nome"}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Tipo atto</label>
            <input
              value={TIPO_ATTO_AVVISO_BONARIO}
              disabled
              className="w-full rounded-lg border bg-gray-100 p-2"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Numero atto</label>
            <input
              value={form.numero_atto}
              onChange={(e) => handleChange("numero_atto", e.target.value)}
              className="w-full rounded-lg border p-2"
            />
          </div>

          <div>
  <label className="mb-1 block text-sm font-medium">
    Tributo / contributo oggetto della constatazione
  </label>
  <select
    value={form.tributo_constatazione_id}
    onChange={(e) =>
      handleChange("tributo_constatazione_id", e.target.value)
    }
    className="w-full rounded-lg border p-2"
  >
    <option value="">Seleziona tributo/contributo</option>
    {tributiConstatazione.map((tributo) => (
      <option key={tributo.id} value={tributo.id}>
        {tributo.descrizione}
      </option>
    ))}
  </select>
</div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Anno riferimento
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={form.anno_riferimento}
              onChange={(e) =>
                handleChange(
                  "anno_riferimento",
                  e.target.value.replace(/\D/g, "").slice(0, 4)
                )
              }
              className="w-full rounded-lg border p-2"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Data emissione
            </label>
            <input
              type="date"
              value={form.data_emissione}
              onChange={(e) => handleChange("data_emissione", e.target.value)}
              className="w-full rounded-lg border p-2"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Data ricezione
            </label>
            <input
              type="date"
              value={form.data_ricezione}
              onChange={(e) => handleChange("data_ricezione", e.target.value)}
              className="w-full rounded-lg border p-2"
            />
          </div>

<div>
  <div className="grid grid-cols-2 gap-2 items-start">
    <div>
      <label className="mb-1 block text-sm font-medium">
        Data scadenza automatica
      </label>

      <input
        type="date"
        value={dataScadenza}
        disabled
        className="w-full rounded-lg border bg-gray-100 p-2"
      />
    </div>

    <div>
      <label className="mb-1 block text-sm font-medium">
        Giorni restanti
      </label>

      <div
        className={`h-[42px] flex items-center justify-center rounded-lg px-3 text-sm font-semibold ${getClasseGiorniResidui(
          giorniResidui
        )}`}
      >
        {getLabelGiorniResidui(giorniResidui)}
      </div>
    </div>
  </div>

  <p className="mt-1 text-xs text-gray-500">
    Calcolata automaticamente: data ricezione + {giorniScadenza} giorni
  </p>
</div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Importo dovuto
            </label>
         <input
  type="text"
  inputMode="decimal"
  value={form.importo_dovuto}
  onChange={(e) =>
    handleChange(
      "importo_dovuto",
      e.target.value.replace(/[^0-9.,]/g, "")
    )
  }
  onBlur={() =>
    handleChange("importo_dovuto", formatCurrencyInput(form.importo_dovuto))
  }
  className="w-full rounded-lg border p-2"
  placeholder="0,00"
/>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-sm font-medium">Motivazione</label>
            <input
              type="text"
              value={form.motivazione}
              onChange={(e) => handleChange("motivazione", e.target.value)}
              className="w-full rounded-lg border p-2"
              placeholder="Motivazione"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Contestazione
            </label>
            <select
              value={form.contestazione}
              onChange={(e) => handleChange("contestazione", e.target.value)}
              className="w-full rounded-lg border p-2"
            >
              <option value="No">No</option>
              <option value="Si">Sì</option>
              <option value="Parziale">Parziale</option>
              <option value="Importo dovuto">Importo dovuto</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Tipo contestazione
            </label>
            <select
              value={form.tipo_contestazione}
              onChange={(e) =>
                handleChange("tipo_contestazione", e.target.value)
              }
              className="w-full rounded-lg border p-2"
            >
              <option value="">---</option>
              <option value="CIVIS">CIVIS</option>
              <option value="Autotutela PEC">Autotutela PEC</option>
              <option value="Autotutela ufficio">Autotutela ufficio</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Data invio contestazione
            </label>
            <input
              type="date"
              value={form.data_invio_contestazione}
              onChange={(e) =>
                handleChange("data_invio_contestazione", e.target.value)
              }
              className="w-full rounded-lg border p-2"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Responso</label>
            <select
              disabled={form.contestazione==="Importo dovuto"}
              value={form.responso}
              onChange={(e) => handleChange("responso", e.target.value)}
              className="w-full rounded-lg border p-2"
            >
              <option value="">---</option>
              <option value="Sgravio totale">Sgravio totale</option>
              <option value="Sgravio parziale">Sgravio parziale</option>
              <option value="Respinto">Respinto</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Importo sgravato
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={form.importo_sgravato}
              onChange={(e) =>
                handleChange(
                  "importo_sgravato",
                  e.target.value.replace(/[^0-9.,]/g, "")
                )
              }
              className="w-full rounded-lg border p-2"
              disabled={
                form.responso === "Sgravio totale" ||
                form.responso === "Respinto"
              }
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Importo residuo
            </label>
            <input
              type="text"
              value={form.importo_residuo}
              disabled
              className="w-full rounded-lg border bg-gray-100 p-2"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Comunicato al cliente
            </label>
            <select
              value={form.comunicato_al_cliente ? "Si" : "No"}
              onChange={(e) =>
                handleChange("comunicato_al_cliente", e.target.value === "Si")
              }
              className="w-full rounded-lg border p-2"
            >
              <option value="No">No</option>
              <option value="Si">Sì</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Data comunicazione
            </label>
            <input
              type="date"
              value={form.data_comunicazione}
              onChange={(e) =>
                handleChange("data_comunicazione", e.target.value)
              }
              className="w-full rounded-lg border p-2"
            />
          </div>

 <div>
  <label className="mb-1 block text-sm font-medium">
    Operatore responsabile
  </label>

  <select
    value={form.operatore_responsabile_id}
    onChange={(e) =>
      handleChange("operatore_responsabile_id", e.target.value)
    }
    className="w-full rounded-lg border p-2"
  >
    <option value="">Seleziona operatore</option>
    {utenti.map((utente) => (
      <option key={utente.id} value={utente.id}>
        {`${utente.nome || ""} ${utente.cognome || ""}`.trim() || "Operatore"}
      </option>
    ))}
  </select>
</div>

           {[
            ["allegato_atto", "Allegato atto"],
            ["allegato_civis", "Allegato CIVIS"],
            ["allegato_responso", "Allegato responso"],
            ["allegato_piano_rateizzazione", "Piano di rateizzazione"],
          ].map(([field, label]) => {
            const path = form[field as keyof typeof form] as string;

            return (
              <div key={field}>
                <label className="mb-1 block text-sm font-medium">
                  {label}
                </label>

                <div className="flex gap-2">
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    disabled={uploading||saving}
                    onChange={(e) =>
                      handlePdfUpload(
                        field as
                          | "allegato_atto"
                          | "allegato_civis"
                          | "allegato_responso" | "allegato_piano_rateizzazione",
                        e.target.files?.[0] || null
                      )
                    }
                    className="w-full rounded-lg border p-2"
                  />

                  <button
                    type="button"
                    disabled={!path||uploading||saving}
                    onClick={() => openPdf(path)}
                    className="rounded-lg border px-4 py-2 text-sm disabled:opacity-40"
                  >
                    Apri
                  </button>

                  <button
                    type="button"
                    disabled={!path||uploading||saving}
                    onClick={() =>
                      removePdf(
                        field as
                          | "allegato_atto"
                          | "allegato_civis"
                          | "allegato_responso" | "allegato_piano_rateizzazione",
                        path
                      )
                    }
                    className="rounded-lg border border-red-300 px-4 py-2 text-sm text-red-600 disabled:opacity-40"
                  >
                    Elimina
                  </button>
                </div>
                <p className="mt-1 text-xs text-slate-500">{path?"Caricato: "+nomeDocumento(path):"Nessun PDF associato"}</p>
              </div>
            );
          })}
          <div className="md:col-span-3 rounded-lg border p-3">
            <label className="flex items-center gap-3 text-sm font-medium">Rateizzato
              <select value={form.rateizzato?"Si":"No"} onChange={e=>handleChange("rateizzato",e.target.value==="Si")} className="rounded-lg border p-2"><option value="No">No</option><option value="Si">Sì</option></select>
            </label>
            <label className="mt-3 mb-1 block text-sm font-medium">Modelli della rateizzazione (F24 PDF, uno o più file)</label>
            <input type="file" accept="application/pdf,.pdf" multiple disabled={uploading||saving} className="w-full rounded-lg border p-2" onChange={async e=>{
              const files=Array.from(e.target.files||[]);e.target.value="";
              if(!files.length||uploadLock.current||saving)return;
              uploadLock.current=true;setUploading(true);setErrore("");
              try{for(const file of files){const path=await caricaDocumentoContenzioso("avvisi-bonari","allegati_modelli_rateizzazione",file);setForm(prev=>({...prev,allegati_modelli_rateizzazione:[...prev.allegati_modelli_rateizzazione,path]}));}}
              catch(err:any){setErrore("Caricamento modelli: "+(err.message||"errore"));}
              finally{uploadLock.current=false;setUploading(false);}
            }}/>
            <div className="mt-2 space-y-1">{form.allegati_modelli_rateizzazione.map((path,i)=><div key={path} className="flex items-center gap-2 rounded border p-2 text-sm"><span className="flex-1 break-all">{nomeDocumento(path)}</span><button type="button" className="rounded border px-3 py-1" onClick={()=>openPdf(path)}>Apri</button><button type="button" disabled={uploading||saving} className="rounded border border-red-300 px-3 py-1 text-red-600" onClick={()=>setForm(prev=>({...prev,allegati_modelli_rateizzazione:prev.allegati_modelli_rateizzazione.filter((_,j)=>i!==j)}))}>Elimina</button></div>)}</div>
            {uploading&&<p role="status" className="mt-2 text-sm text-sky-700">Caricamento PDF in corso…</p>}
          </div>

        </div>

       <div className="mt-8 flex items-center justify-between gap-3">
  <div className="flex items-center gap-3">
    <label className="text-sm font-medium">Pratica chiusa</label>

    <select
      value={form.pratica_chiusa ? "Si" : "No"}
      onChange={(e) =>
        handleChange("pratica_chiusa", e.target.value === "Si")
      }
      className="rounded-lg border p-2"
    >
      <option value="No">No</option>
      <option value="Si">Sì</option>
    </select>
  </div>

  <div className="flex justify-end gap-3">
    <button
      type="button"
      onClick={() => router.push("/contenzioso")}
      className="rounded-lg border px-5 py-2 hover:bg-gray-100"
    >
      Annulla
    </button>

    <button type="button" onClick={()=>void handleSave(true)} disabled={saving||uploading} className="rounded-lg bg-orange-600 px-5 py-2 text-white disabled:opacity-50">Salva e invia documentazione</button>
            <button
      type="button"
      onClick={()=>void handleSave()}
      disabled={saving||uploading}
      className="rounded-lg bg-blue-600 px-5 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
    >
      {saving ? "Salvataggio..." : "Salva avviso bonario"}
    </button>
  </div>
</div>
      </div>
    </div>
  );
}
