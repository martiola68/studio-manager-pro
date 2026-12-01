'use client';

import { useEffect, useMemo, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabaseClient';
import Head from 'next/head';
import Link from 'next/link';

type FormData = {
  societa: string;
  codice_fiscale: string;
  anno: string;

  ricavi: number;
  costi_operativi: number;
  ammortamenti: number;
  accantonamenti: number;
  oneri_finanziari: number;
  imposte: number;
  utile_netto: number;

  totale_attivo: number;
  capitale_investito: number;
  patrimonio_netto: number;
  debiti_totali: number;
  attivo_corrente: number;
  passivo_corrente: number;

  cash_flow_operativo: number;
  rate_finanziarie_annue: number;
};


type ClienteControllo = {
  id: string;
  cliente_id: string;
  controllo_gestione_id?: string | null;
  ragione_sociale?: string | null;
  societa?: string | null;
  cliente?: string | null;
};

const initialData: FormData = {
  societa: '',
  codice_fiscale: '',
  anno: '',

  ricavi: 0,
  costi_operativi: 0,
  ammortamenti: 0,
  accantonamenti: 0,
  oneri_finanziari: 0,
  imposte: 0,
  utile_netto: 0,

  totale_attivo: 0,
  capitale_investito: 0,
  patrimonio_netto: 0,
  debiti_totali: 0,
  attivo_corrente: 0,
  passivo_corrente: 0,

  cash_flow_operativo: 0,
  rate_finanziarie_annue: 0,
};

function num(value: any) {
  const n = Number(String(value ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

function formatEuro(value: number) {
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(value || 0);
}

function formatPercent(value: number) {
  if (!Number.isFinite(value)) return '-';
  return `${value.toFixed(2).replace('.', ',')}%`;
}

function formatNumber(value: number) {
  if (!Number.isFinite(value)) return '-';
  return value.toFixed(2).replace('.', ',');
}

function safeDiv(a: number, b: number) {
  if (!b) return 0;
  return a / b;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function decodeXmlText(value: string) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

function findXmlValues(xmlText: string, name: string) {
  const safeName = escapeRegExp(name);
  const tagPattern = new RegExp(
    `<(?:[\\w.-]+:)?${safeName}\\b([^>]*)>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${safeName}\\s*>`,
    'gi'
  );

  return Array.from(xmlText.matchAll(tagPattern), (match) => ({
    attributes: match[1] || '',
    rawValue: match[2] || '',
    value: decodeXmlText(match[2] || ''),
  }));
}

function getTagValue(xmlText: string, names: string[], context = 'Corrente') {
  for (const name of names) {
    const fact = findXmlValues(xmlText, name).find(({ attributes }) => {
      const contextMatch = attributes.match(/\bcontextRef\s*=\s*["']([^"']*)["']/i);
      return (contextMatch?.[1] || '').includes(context);
    });

    if (fact) return num(fact.value);
  }

  return 0;
}

function getStringTagValue(xmlText: string, names: string[]) {
  for (const name of names) {
    const value = findXmlValues(xmlText, name)[0]?.value;
    if (value) return value;
  }

  return '';
}

function getContextYear(xmlText: string) {
  const context = findXmlValues(xmlText, 'context').find(({ attributes }) => {
    const idMatch = attributes.match(/\bid\s*=\s*["']([^"']*)["']/i);
    return (idMatch?.[1] || '').includes('Corrente');
  });

  if (!context) return '';

  return (
    getStringTagValue(context.rawValue, ['instant', 'endDate']).match(/\b\d{4}\b/)?.[0] ||
    ''
  );
}

function statoIndicatore(tipo: string, valore: number) {
  if (!Number.isFinite(valore)) return { label: '-', cls: 'bg-slate-100 text-slate-700' };

  if (tipo === 'dscr') {
    if (valore >= 1.2) return { label: 'Buono', cls: 'bg-green-100 text-green-800' };
    if (valore >= 1) return { label: 'Attenzione', cls: 'bg-yellow-100 text-yellow-800' };
    return { label: 'Critico', cls: 'bg-red-100 text-red-800' };
  }

  if (tipo === 'liquidita') {
    if (valore >= 1.5) return { label: 'Buono', cls: 'bg-green-100 text-green-800' };
    if (valore >= 1) return { label: 'Attenzione', cls: 'bg-yellow-100 text-yellow-800' };
    return { label: 'Critico', cls: 'bg-red-100 text-red-800' };
  }

  if (tipo === 'indebitamento') {
    if (valore <= 1.5) return { label: 'Buono', cls: 'bg-green-100 text-green-800' };
    if (valore <= 3) return { label: 'Attenzione', cls: 'bg-yellow-100 text-yellow-800' };
    return { label: 'Critico', cls: 'bg-red-100 text-red-800' };
  }

  if (valore >= 10) return { label: 'Buono', cls: 'bg-green-100 text-green-800' };
  if (valore >= 3) return { label: 'Attenzione', cls: 'bg-yellow-100 text-yellow-800' };
  return { label: 'Critico', cls: 'bg-red-100 text-red-800' };
}

export default function CalcoloIndiciPage() {
 const [form, setForm] = useState<FormData>(initialData);
const [fileName, setFileName] = useState('');
const [errore, setErrore] = useState('');
const [messaggio, setMessaggio] = useState('');

const [clientiControllo, setClientiControllo] = useState<ClienteControllo[]>([]);
const [clienteSelezionato, setClienteSelezionato] = useState('');
const [loadingClienti, setLoadingClienti] = useState(false);
const [salvando, setSalvando] = useState(false);

  async function getCurrentStudioId() {
  const supabase = getSupabaseClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: utente, error } = await supabase
    .from('tbutenti')
    .select('studio_id')
    .eq('id', user.id)
    .single();

  if (error || !utente?.studio_id) {
    console.error('Errore recupero studio_id:', error);
    return null;
  }

  return utente.studio_id;
}

useEffect(() => {
  async function loadClientiControllo() {
    try {
      setLoadingClienti(true);

      const studioId = await getCurrentStudioId();

      if (!studioId) return;

      const res = await fetch(
        `/api/controllo-gestione/indici?studio_id=${studioId}`
      );

      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Errore caricamento clienti');
      }

      setClientiControllo(json.data || []);
    } catch (error: any) {
      console.error(error);
      setErrore(
        error?.message || 'Errore caricamento clienti controllo gestione'
      );
    } finally {
      setLoadingClienti(false);
    }
  }

  loadClientiControllo();
}, []);

const risultati = useMemo(() => {
    const ebitda = form.ricavi - form.costi_operativi;
    const ebit = ebitda - form.ammortamenti - form.accantonamenti;
    const ebt = ebit - form.oneri_finanziari;
    const utileNetto = form.utile_netto || ebt - form.imposte;

    return {
      ebitda,
      ebit,
      ebt,
      utileNetto,
      roi: safeDiv(ebit, form.capitale_investito) * 100,
      roe: safeDiv(utileNetto, form.patrimonio_netto) * 100,
      ros: safeDiv(ebit, form.ricavi) * 100,
      roa: safeDiv(utileNetto, form.totale_attivo) * 100,
      indebitamento: safeDiv(form.debiti_totali, form.patrimonio_netto),
      liquidita: safeDiv(form.attivo_corrente, form.passivo_corrente),
      dscr: safeDiv(form.cash_flow_operativo, form.rate_finanziarie_annue),
    };
  }, [form]);

  async function importaXbrl(file: File) {
    setErrore('');
    setFileName(file.name);

    try {
      if (file.size > 10 * 1024 * 1024) {
        throw new Error('Il file XBRL supera il limite di 10 MB.');
      }

      const xmlText = await file.text();

      if (!/<(?:[\w.-]+:)?xbrl\b/i.test(xmlText)) {
        throw new Error('File XML/XBRL non leggibile.');
      }

      const societa = getStringTagValue(xmlText, [
        'DatiAnagraficiDenominazione',
      ]);

      const codiceFiscale = getStringTagValue(xmlText, ['identifier']);
      const anno = getContextYear(xmlText);

      const ricavi = getTagValue(xmlText, [
        'RicaviVenditePrestazioni',
        'ValoreProduzioneRicaviVenditePrestazioni',
      ]);

      const totaleCostiProduzione = Math.abs(
        getTagValue(xmlText, ['TotaleCostiProduzione'])
      );

     const ammortamenti = Math.abs(
  getTagValue(xmlText, [
    'CostiProduzioneAmmortamentiSvalutazioniTotaleAmmortamentiSvalutazioni',
    'TotaleAmmortamentiSvalutazioni',
    'AmmortamentiSvalutazioni',
  ])
);

      const accantonamenti = Math.abs(
        getTagValue(xmlText, [
          'AccantonamentiPerRischi',
          'AltriAccantonamenti',
        ])
      );

      const oneriFinanziari = Math.abs(
        getTagValue(xmlText, [
          'InteressiAltriOneriFinanziari',
          'TotaleProventiOneriFinanziari',
        ])
      );

     const imposte = Math.abs(
  getTagValue(xmlText, [
    'ImposteRedditoEsercizioCorrentiDifferiteAnticipateTotaleImposteRedditoEsercizioCorrentiDifferiteAnticipate',
    'ImposteRedditoEsercizioCorrentiDifferiteAnticipate',
    'TotaleImposteRedditoEsercizioCorrentiDifferiteAnticipate',
  ])
);

      const utileNetto = getTagValue(xmlText, [
        'UtilePerditaEsercizio',
        'UtilePerditaDellEsercizio',
      ]);

      const totaleAttivo = getTagValue(xmlText, ['TotaleAttivo']);
      const patrimonioNetto = getTagValue(xmlText, ['TotalePatrimonioNetto']);
const debitiTotali = getTagValue(xmlText, ['TotaleDebiti']);
const attivoCorrente = getTagValue(xmlText, ['TotaleAttivoCircolante']);

const passivoCorrente =
  getTagValue(xmlText, ['DebitiDebitiVersoBancheEsigibiliEntroEsercizioSuccessivo']) +
  getTagValue(xmlText, ['DebitiDebitiVersoAltriFinanziatoriEsigibiliEntroEsercizioSuccessivo']) +
  getTagValue(xmlText, ['DebitiAccontiEsigibiliEntroEsercizioSuccessivo']) +
  getTagValue(xmlText, ['DebitiDebitiVersoFornitoriEsigibiliEntroEsercizioSuccessivo']) +
  getTagValue(xmlText, ['DebitiDebitiTributariEsigibiliEntroEsercizioSuccessivo']) +
  getTagValue(xmlText, ['DebitiDebitiVersoIstitutiPrevidenzaSicurezzaSocialeEsigibiliEntroEsercizioSuccessivo']) +
  getTagValue(xmlText, ['DebitiAltriDebitiEsigibiliEntroEsercizioSuccessivo']);

      setForm((prev) => ({
        ...prev,
        societa,
        codice_fiscale: codiceFiscale,
        anno,
        ricavi,
        costi_operativi: totaleCostiProduzione,
        ammortamenti,
        accantonamenti,
        oneri_finanziari: oneriFinanziari,
        imposte,
        utile_netto: utileNetto,
        totale_attivo: totaleAttivo,
        patrimonio_netto: patrimonioNetto,
        debiti_totali: debitiTotali,
       attivo_corrente: attivoCorrente,
passivo_corrente: passivoCorrente,
capitale_investito: totaleAttivo - debitiTotali,
      }));
    } catch (err: any) {
      setErrore(err?.message || 'Errore importazione XBRL.');
    }
  }

  function updateField(field: keyof FormData, value: string) {
    setForm((prev) => ({
      ...prev,
      [field]: field === 'societa' || field === 'codice_fiscale' || field === 'anno'
        ? value
        : num(value),
    }));
  }

  const indicatori = [
    {
      nome: 'ROI',
      valore: formatPercent(risultati.roi),
      stato: statoIndicatore('percentuale', risultati.roi),
      descrizione: 'Redditività del capitale investito.',
    },
    {
      nome: 'ROE',
      valore: formatPercent(risultati.roe),
      stato: statoIndicatore('percentuale', risultati.roe),
      descrizione: 'Rendimento del patrimonio netto.',
    },
    {
      nome: 'ROS',
      valore: formatPercent(risultati.ros),
      stato: statoIndicatore('percentuale', risultati.ros),
      descrizione: 'Marginalità operativa sui ricavi.',
    },
    {
      nome: 'ROA',
      valore: formatPercent(risultati.roa),
      stato: statoIndicatore('percentuale', risultati.roa),
      descrizione: 'Redditività del totale attivo.',
    },
    {
      nome: 'Indebitamento',
      valore: formatNumber(risultati.indebitamento),
      stato: statoIndicatore('indebitamento', risultati.indebitamento),
      descrizione: 'Rapporto debiti totali / patrimonio netto.',
    },
    {
      nome: 'Liquidità corrente',
      valore: formatNumber(risultati.liquidita),
      stato: statoIndicatore('liquidita', risultati.liquidita),
      descrizione: 'Attivo corrente / passivo corrente.',
    },
    {
      nome: 'DSCR',
      valore: formatNumber(risultati.dscr),
      stato: statoIndicatore('dscr', risultati.dscr),
      descrizione: 'Cash flow operativo / rate finanziarie annue.',
    },
  ];

  async function generaPdf() {
  try {
    const res = await fetch("/api/controllo-gestione/indici-report", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        form,
        risultati,
        indicatori,
      }),
    });

  if (!res.ok) {
  const text = await res.text();
  console.error("Errore PDF API:", text);
  throw new Error(text || "Errore generazione PDF");
}

    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `analisi_indici_${form.anno || "report"}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();

    window.URL.revokeObjectURL(url);
  } catch (err: any) {
    setErrore(err?.message || "Errore generazione PDF");
  }
}
 async function salvaAnalisi() {
  try {
    setErrore('');
    setMessaggio('');
    setSalvando(true);

    if (!clienteSelezionato) {
      setErrore('Seleziona un cliente con controllo di gestione per salvare.');
      return;
    }

    const studioId = await getCurrentStudioId();

    if (!studioId) {
      throw new Error('Studio non trovato');
    }

    const cliente = clientiControllo.find(
      (c) =>
        c.cliente_id === clienteSelezionato ||
        c.id === clienteSelezionato
    );

    const res = await fetch('/api/controllo-gestione/indici', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        studio_id: studioId,
        cliente_id: clienteSelezionato,
        controllo_gestione_id:
          cliente?.controllo_gestione_id ||
          cliente?.id ||
          null,
        form,
        risultati,
        origine: fileName ? 'xbrl' : 'manuale',
      }),
    });

    const json = await res.json();

    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Errore salvataggio');
    }

    setMessaggio('Analisi salvata correttamente.');
  } catch (error: any) {
    setErrore(error?.message || 'Errore salvataggio analisi');
  } finally {
    setSalvando(false);
  }
}

  function azzeraDati() {
  if (
    !confirm(
      "Azzerare tutti i dati caricati e riportare il form ai valori iniziali?"
    )
  ) {
    return;
  }

  setForm(initialData);
  setFileName("");
  setErrore("");
  setMessaggio("");
}

const canPrint =
  !!form.societa?.trim() &&
  !!form.codice_fiscale?.trim();

const canSave =
  canPrint &&
  !!clienteSelezionato;
  return (
    <>
      <Head>
        <title>Calcolo indici - Controllo di gestione</title>
      </Head>
      <div className="px-4 pt-3"><Link href="/utilita" className="inline-flex items-center gap-2 rounded-md border border-sky-200 bg-white px-3 py-2 text-sm text-sky-700">← Torna a Utilità</Link></div>

      <main className="min-h-screen bg-slate-50 p-6">
        <div className="mx-auto max-w-7xl space-y-6">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">
              Calcolo indici economico-finanziari
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Importa un XBRL per precompilare i dati oppure inserisci i valori manualmente.
            </p>
    <div className="mt-4 flex flex-wrap gap-2">
<div className="mt-4 flex flex-wrap gap-2">
  <button
    type="button"
    onClick={generaPdf}
    disabled={!canPrint}
    title={!canPrint ? 'Importare prima un file XBRL' : ''}
    className={`rounded-lg px-4 py-2 text-sm font-semibold text-white ${
      canPrint
        ? 'bg-blue-600 hover:bg-blue-700'
        : 'cursor-not-allowed bg-slate-400'
    }`}
  >
    Genera report PDF
  </button>

  <button
    type="button"
    onClick={salvaAnalisi}
    disabled={!canSave || salvando}
    title={
      !canSave
        ? 'Selezionare un cliente con Controllo di Gestione attivo'
        : ''
    }
    className={`rounded-lg px-4 py-2 text-sm font-semibold text-white ${
      canSave && !salvando
        ? 'bg-green-600 hover:bg-green-700'
        : 'cursor-not-allowed bg-slate-400'
    }`}
  >
    {salvando ? 'Salvataggio...' : 'Salva analisi'}
  </button>

  <button
    type="button"
    onClick={azzeraDati}
    className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
  >
    Azzera dati
  </button>
</div>
</div>
          </div>

        {errore && (
  <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
    {errore}
  </div>
)}

{messaggio && (
  <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
    {messaggio}
  </div>
)}

         <section className="rounded-xl border bg-white p-5 shadow-sm">
  <h2 className="mb-4 text-lg font-semibold">
    Cliente collegato al Controllo di Gestione
  </h2>

  <select
    value={clienteSelezionato}
    onChange={(e) => setClienteSelezionato(e.target.value)}
    disabled={loadingClienti}
    className="w-full rounded-lg border px-3 py-2 text-sm"
  >
    <option value="">
      Nessun cliente selezionato - calcolo libero senza salvataggio
    </option>

    {clientiControllo.map((cliente) => {
      const nome =
        cliente.ragione_sociale ||
        cliente.societa ||
        cliente.cliente ||
        'Cliente senza nome';

      const value = cliente.cliente_id || cliente.id;

      return (
        <option key={value} value={value}>
          {nome}
        </option>
      );
    })}
  </select>

  <p className="mt-2 text-xs text-slate-500">
    Il calcolo e la stampa funzionano anche senza cliente. Il salvataggio è disponibile solo se selezioni un cliente con Controllo di Gestione attivo.
  </p>
</section>

<section className="rounded-xl border bg-white p-5 shadow-sm">
  <h2 className="mb-4 text-lg font-semibold">Import XBRL</h2>

  <input
    type="file"
    accept=".xml,.xbrl"
    onChange={(e) => {
      const file = e.target.files?.[0];
      if (file) importaXbrl(file);
    }}
    className="block w-full rounded-lg border p-2 text-sm"
  />

  {fileName && (
    <p className="mt-2 text-sm text-slate-500">
      File importato: <strong>{fileName}</strong>
    </p>
  )}
</section>
         <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
  <Box title="Dati generali">
    <div className="space-y-4">

    <div className="md:col-span-2">
  <Input
    label="Società"
    value={form.societa}
    onChange={(v) => updateField('societa', v)}
  />
</div>

<Input
  label="Codice fiscale"
  value={form.codice_fiscale}
  onChange={(v) => updateField('codice_fiscale', v)}
/>

<Input
  label="Anno"
  value={form.anno}
  onChange={(v) => updateField('anno', v)}
/>

    </div>
  </Box>

            <Box title="Conto economico">
              <Money label="Ricavi" value={form.ricavi} onChange={(v) => updateField('ricavi', v)} />
              <Money label="Costi operativi" value={form.costi_operativi} onChange={(v) => updateField('costi_operativi', v)} />
              <Money label="Ammortamenti" value={form.ammortamenti} onChange={(v) => updateField('ammortamenti', v)} />
              <Money label="Accantonamenti" value={form.accantonamenti} onChange={(v) => updateField('accantonamenti', v)} />
              <Money label="Oneri finanziari" value={form.oneri_finanziari} onChange={(v) => updateField('oneri_finanziari', v)} />
              <Money label="Imposte" value={form.imposte} onChange={(v) => updateField('imposte', v)} />
              <Money label="Utile netto" value={form.utile_netto} onChange={(v) => updateField('utile_netto', v)} />
            </Box>

            <Box title="Stato patrimoniale">
              <Money label="Totale attivo" value={form.totale_attivo} onChange={(v) => updateField('totale_attivo', v)} />
              <Money label="Capitale investito" value={form.capitale_investito} onChange={(v) => updateField('capitale_investito', v)} />
              <Money label="Patrimonio netto" value={form.patrimonio_netto} onChange={(v) => updateField('patrimonio_netto', v)} />
              <Money label="Debiti totali" value={form.debiti_totali} onChange={(v) => updateField('debiti_totali', v)} />
              <Money label="Attivo corrente" value={form.attivo_corrente} onChange={(v) => updateField('attivo_corrente', v)} />
              <Money label="Passivo corrente" value={form.passivo_corrente} onChange={(v) => updateField('passivo_corrente', v)} />
            </Box>

           <Box title="Dati finanziari manuali">
  <div>
  <Money
    label="Cash flow operativo"
    value={form.cash_flow_operativo}
    onChange={(v) => updateField("cash_flow_operativo", v)}
    manuale={true}
  />

  <p className="mt-1 text-xs text-slate-500">
    Cassa generata dall'attività operativa. Se non disponibile,
    può essere stimata come: Utile netto + Ammortamenti + Accantonamenti.
  </p>
</div>
           
<Money
  label="Rate finanziarie annue"
  value={form.rate_finanziarie_annue}
  onChange={(v) => updateField("rate_finanziarie_annue", v)}
  manuale={true}
/>
            </Box>
          </section>

          <section className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <Kpi title="MOL / EBITDA" value={formatEuro(risultati.ebitda)} />
            <Kpi title="EBIT" value={formatEuro(risultati.ebit)} />
            <Kpi title="EBT" value={formatEuro(risultati.ebt)} />
            <Kpi title="Utile netto" value={formatEuro(risultati.utileNetto)} />
          </section>

          <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
            <div className="border-b p-4">
              <h2 className="text-lg font-semibold">Indicatori</h2>
            </div>

            <table className="w-full text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-3 text-left">Indicatore</th>
                  <th className="px-4 py-3 text-left">Valore</th>
                  <th className="px-4 py-3 text-left">Stato</th>
                  <th className="px-4 py-3 text-left">Descrizione</th>
                </tr>
              </thead>
              <tbody>
                {indicatori.map((item) => (
                  <tr key={item.nome} className="border-t">
                    <td className="px-4 py-3 font-semibold">{item.nome}</td>
                    <td className="px-4 py-3">{item.valore}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${item.stato.cls}`}>
                        {item.stato.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{item.descrizione}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      </main>
    </>
  );
}
type BoxProps = {
  title: string;
  children: React.ReactNode;
};

function Box({ title, children }: BoxProps) {
  return (
    <section className="rounded-xl border bg-white p-5 shadow-sm">
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">{children}</div>
    </section>
  );
}

type InputProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
};

function Input({ label, value, onChange }: InputProps) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-600">{label}</span>
     <input
  value={value ?? ""}
  onChange={(e) => onChange(e.target.value)}
  className="
    w-full
    rounded-lg
    border-2
    border-red-300
    bg-red-50
    text-red-700
    font-semibold
    px-3
    py-2
  "
/>
    </label>
  );
}

type MoneyProps = {
  label: string;
  value: number;
  onChange: (value: string) => void;
};

function Money({
  label,
  value,
  onChange,
  manuale = false,
}: MoneyProps & { manuale?: boolean }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-600">
        {label}
      </span>

      <input
        type="text"
        value={Number(value || 0).toLocaleString("it-IT")}
        onChange={(e) =>
          onChange(
            e.target.value
              .replace(/\./g, "")
              .replace(",", ".")
          )
        }
        className={`
          w-full
          rounded-lg
          border-2
          font-semibold
          px-3
          py-2
          text-right
          ${
            manuale
              ? "border-sky-400 bg-sky-50 text-sky-900"
              : "border-red-300 bg-red-50 text-red-700"
          }
        `}
      />
    </label>
  );
}

type KpiProps = {
  title: string;
  value: string;
};

function Kpi({ title, value }: KpiProps) {
  return (
    <div className="rounded-xl border bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-500">{title}</p>
      <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
    </div>
  );
}
