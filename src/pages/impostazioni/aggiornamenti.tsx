import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCircle2, Mail, Save, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { emailService } from "@/services/emailService";
import { aggiornamentiApi, aggiornaBadge } from "@/services/aggiornamentiService";
import { BOZZA_LIPE, CATEGORIE, MODULI, SETTORI, destinatariPerSettori, moduloLabel,
  type Aggiornamento, type Bozza, type Destinatario, type Operatore, type Settore } from "@/lib/aggiornamenti";

type AdminData = {
  operatori: Operatore[]; aggiornamenti: Aggiornamento[];
  mappings: { modulo: string; settori: Settore[] }[];
  release: { production: boolean; sha: string | null; url: string | null };
};
type Claim = { claimed: false } | { claimed: true; attempt: string; utente_id: string; aggiornamento: Bozza & { versione: string } };
const isoDate = (value: string | null) => value ? new Date(value).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) : "—";
const empty = (): Bozza => ({ titolo: "", modulo: "generale", categoria: "Miglioramento operativo", descrizione: "",
  settori: ["Tutti"], email: true, notifica: true, versione_richiesta: null });
const emailLabel: Record<Destinatario["stato_email"], string> = {
  non_prevista: "Non prevista", in_attesa: "In attesa", in_corso: "Esito da verificare", inviata: "Inviata", errore: "Non inviata / da verificare",
};
const emailClass: Record<Destinatario["stato_email"], string> = {
  non_prevista: "text-slate-500", in_attesa: "text-amber-700", in_corso: "text-amber-700", inviata: "text-green-700", errore: "text-red-700",
};
const field = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";

export default function CentroAggiornamenti() {
  const [data, setData] = useState<AdminData | null>(null);
  const [bozza, setBozza] = useState<Bozza>(empty);
  const [editing, setEditing] = useState<Aggiornamento | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [filter, setFilter] = useState("tutti");
  const [loading, setLoading] = useState(true);
  const recipients = useMemo(() => destinatariPerSettori(data?.operatori || [], bozza.settori), [data, bozza.settori]);
  const defaults = (module: string) => data?.mappings.find(m => m.modulo === module)?.settori ||
    MODULI.find(m => m.id === module)?.settori || ["Tutti" as Settore];
  const refresh = async () => {
    const next = await aggiornamentiApi<AdminData>("admin");
    setData(next);
    aggiornaBadge();
    return next;
  };
  useEffect(() => {
    let alive = true;
    aggiornamentiApi<AdminData>("admin").then(result => {
      if (alive) { setData(result); setBozza(b => ({ ...b, settori: result.mappings.find(m => m.modulo === b.modulo)?.settori || b.settori })); }
    }).catch(e => { if (alive) setError(e.message); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);
  const patch = <K extends keyof Bozza>(key: K, value: Bozza[K]) => setBozza(b => ({ ...b, [key]: value }));
  const changeModule = (modulo: string) => setBozza(b => ({ ...b, modulo, settori: [...defaults(modulo)] }));
  const toggleSector = (sector: Settore) => setBozza(b => ({
    ...b, settori: sector === "Tutti" ? (b.settori.includes("Tutti") ? [] : ["Tutti"]) :
      b.settori.includes(sector) ? b.settori.filter(s => s !== sector) :
      [...b.settori.filter(s => s !== "Tutti"), sector],
  }));
  function newDraft() { setEditing(null); setBozza({ ...empty(), settori: [...defaults("generale")] }); }
  function loadDraft(item: Aggiornamento) {
    setEditing(item);
    const { titolo, modulo, categoria, descrizione, settori, email, notifica, versione_richiesta } = item;
    setBozza({ titolo, modulo, categoria, descrizione, settori, email, notifica, versione_richiesta });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  async function perform(task: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true); setError(""); setNotice("");
    try { await task(); } catch (e) { setError(e instanceof Error ? e.message : "Operazione non riuscita"); }
    finally { busyRef.current = false; setBusy(false); }
  }
  async function saveDraft() {
    const response = await aggiornamentiApi<{ aggiornamento: Aggiornamento }>(undefined, {
      action: "save", id: editing?.id, updated_at: editing?.updated_at, bozza,
    });
    setEditing(response.aggiornamento);
    return response.aggiornamento;
  }
  async function sendPending(pending: Destinatario[]) {
    let sent = 0, failed = 0;
    for (let i = 0; i < pending.length; i++) {
      const row = pending[i];
      setNotice("Invio email " + (i + 1) + " di " + pending.length + "… Non chiudere la pagina.");
      const claim = await aggiornamentiApi<Claim>(undefined, { action: "claim-email", id: row.id });
      if (!claim.claimed) { failed++; continue; }
      let success = false;
      let errorMessage = "";
      try {
        const a = claim.aggiornamento;
        // Gli ID sono restituiti dall'API solo per gli operatori attivi del proprio studio.
        // MAI invocare il servizio interno con una lista vuota (significherebbe tutti).
        if (!claim.utente_id) throw new Error("Destinatario non disponibile");
        const result = await emailService.sendComunicazioneEmail({
          tipo: "interna", destinatariIds: [claim.utente_id],
          oggetto: "Studio Manager Pro – " + a.titolo,
          messaggio: "Aggiornamento software – " + moduloLabel(a.modulo) + "\n" + a.categoria +
            "\n\n" + a.descrizione + "\n\nVersione: " + a.versione.slice(0, 12) +
            (a.notifica ? "\nConsulta l'avviso nella campanella di Studio Manager Pro e conferma la lettura." : ""),
        });
        success = result.success && result.sent === 1;
        errorMessage = result.error || "Invio non riuscito";
      } catch (e) { errorMessage = e instanceof Error ? e.message : "Invio non riuscito"; }
      await aggiornamentiApi(undefined, { action: "finish-email", id: row.id, attempt: claim.attempt, success, error: errorMessage });
      if (success) sent++; else failed++;
    }
    await refresh();
    setNotice("Email inviate: " + sent + ". Non inviate o da verificare: " + failed + ".");
  }
  const valid = Boolean(bozza.titolo.trim() && bozza.descrizione.trim() && bozza.settori.length && (bozza.email || bozza.notifica));
  const canPublish = Boolean(data?.release.production && data.release.sha &&
    (!bozza.versione_richiesta || bozza.versione_richiesta.trim().toLowerCase() === data.release.sha));
  const publish = () => perform(async () => {
    if (!valid || !recipients.length || !canPublish) return;
    if (!window.confirm("Pubblicare questo aggiornamento per " + recipients.length + " operatori? " +
      (bozza.email ? "Saranno inviate email tramite il tuo account Microsoft 365. " : "") +
      (bozza.notifica ? "Gli operatori riceveranno anche l'avviso nel gestionale." : "") +
      "\n\nControlla il contenuto e la versione prima di confermare.")) return;
    const saved = await saveDraft();
    const result = await aggiornamentiApi<{ count: number; pending: Destinatario[] }>(undefined, {
      action: "publish", id: saved.id, updated_at: saved.updated_at, destinatari: recipients.map(u => u.id), conferma: true,
    });
    newDraft();
    setExpanded(saved.id);
    await refresh();
    if (result.pending.length) await sendPending(result.pending);
    else setNotice("Aggiornamento pubblicato per " + result.count + " operatori. Controlla gli esiti nello storico.");
  });
  const visible = data?.aggiornamenti.filter(a => filter === "tutti" || a.stato === filter) || [];

  if (loading) return <div className="p-6 text-slate-600">Caricamento centro aggiornamenti…</div>;
  if (!data) return <div className="mx-auto max-w-3xl p-6"><Card><CardHeader><CardTitle>Centro aggiornamenti</CardTitle></CardHeader>
    <CardContent className="space-y-4"><p role="alert" className="text-red-700">{error || "Accesso non disponibile"}</p>
      <Link href="/dashboard" className="text-blue-700 underline">Torna alla dashboard</Link></CardContent></Card></div>;

  return <div className="mx-auto max-w-7xl space-y-5 py-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><Bell className="h-6 w-6 text-blue-700" />Centro aggiornamenti software</h1>
        <p className="mt-1 text-sm text-slate-600">Prepara e pubblica gli avvisi di aggiornamento per settore.</p></div>
      <Link href="/aggiornamenti" className="rounded-md border bg-white px-3 py-2 text-sm font-medium text-blue-700">I miei aggiornamenti</Link>
    </div>
    <div className={"rounded-md border px-4 py-3 text-sm " + (data.release.production ? "border-green-200 bg-green-50 text-green-800" : "border-amber-200 bg-amber-50 text-amber-900")}>
      {data.release.production ? <><CheckCircle2 className="mr-2 inline h-4 w-4" />Versione in produzione: <a className="font-mono underline" href={"https://github.com/martiola68/studio-manager-pro/commit/" + data.release.sha} target="_blank" rel="noreferrer">{data.release.sha?.slice(0, 12)}</a>
        {data.release.url && <a className="ml-3 underline" href={data.release.url} target="_blank" rel="noreferrer">Deployment Vercel</a>}</> :
        "Ambiente non di produzione: è possibile preparare bozze, ma pubblicazione e invio sono bloccati."}
    </div>
    {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
    {notice && <div role="status" className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">{notice}</div>}
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2"><CardTitle>{editing ? "Modifica bozza" : "Nuovo aggiornamento"}</CardTitle>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => { setEditing(null); setBozza({ ...BOZZA_LIPE, settori: [...defaults("lipe")] }); }}>Carica esempio LIPE</Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={newDraft}>Nuova bozza</Button>
        </div></CardHeader>
      <CardContent className="space-y-4">
        <fieldset disabled={busy} className="grid gap-4 md:grid-cols-2">
          <label className="space-y-1"><span className="text-sm font-medium">Titolo</span><Input value={bozza.titolo} onChange={e => patch("titolo", e.target.value)} maxLength={180} placeholder="Titolo dell'aggiornamento" /></label>
          <label className="space-y-1"><span className="text-sm font-medium">Modulo</span><select className={field} value={bozza.modulo} onChange={e => changeModule(e.target.value)}>{MODULI.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
          <label className="space-y-1"><span className="text-sm font-medium">Tipologia</span><select className={field} value={bozza.categoria} onChange={e => patch("categoria", e.target.value as Bozza["categoria"])}>{CATEGORIE.map(c => <option key={c}>{c}</option>)}</select></label>
          <label className="space-y-1"><span className="text-sm font-medium">SHA della versione prevista (facoltativo)</span><Input value={bozza.versione_richiesta || ""} onChange={e => patch("versione_richiesta", e.target.value || null)} placeholder="Automatico: versione in produzione" maxLength={40} /></label>
          <label className="space-y-1 md:col-span-2"><span className="text-sm font-medium">Testo della comunicazione</span><Textarea rows={9} value={bozza.descrizione} onChange={e => patch("descrizione", e.target.value)} maxLength={12000} /></label>
          <div className="space-y-2"><div className="text-sm font-medium">Settori destinatari</div>
            <div className="flex flex-wrap gap-4">{(["Tutti", ...SETTORI] as Settore[]).map(s => <label key={s} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={bozza.settori.includes(s)} onChange={() => toggleSector(s)} />{s}</label>)}</div>
            <Button type="button" variant="outline" size="sm" disabled={!bozza.settori.length || busy} onClick={() => void perform(async () => {
              await aggiornamentiApi(undefined, { action: "mapping", modulo: bozza.modulo, settori: bozza.settori }); await refresh(); setNotice("Associazione modulo-settori salvata.");
            })}>Salva settori predefiniti per il modulo</Button>
          </div>
          <div className="space-y-2"><div className="text-sm font-medium">Canali di comunicazione</div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={bozza.notifica} onChange={e => patch("notifica", e.target.checked)} /><Bell className="h-4 w-4" />Avviso nel gestionale</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={bozza.email} onChange={e => patch("email", e.target.checked)} /><Mail className="h-4 w-4" />Email interna</label>
            </div><p className="text-xs text-slate-500">Le email utilizzano l'account Microsoft 365 personale dell'amministratore che avvia l'invio.</p>
          </div>
        </fieldset>
        <div className="rounded-md border bg-slate-50 p-3">
          <h3 className="mb-2 text-sm font-semibold">Anteprima destinatari attivi ({recipients.length})</h3>
          {!recipients.length ? <p className="text-sm text-slate-500">Nessun operatore corrisponde ai settori selezionati.</p> :
          <div className="max-h-48 overflow-auto"><table className="w-full text-left text-sm"><thead className="sticky top-0 bg-slate-50"><tr><th className="py-1 pr-3">Operatore</th><th className="pr-3">Settore</th><th>Email</th></tr></thead>
          <tbody>{recipients.map(u => <tr key={u.id} className="border-t"><td className="py-1 pr-3">{u.cognome} {u.nome}</td><td className="pr-3">{u.settore || "—"}</td><td className="break-all">{u.email || "Non disponibile"}</td></tr>)}</tbody></table></div>}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button variant="outline" disabled={!valid || busy} onClick={() => void perform(async () => { await saveDraft(); await refresh(); setNotice("Bozza salvata. Nessun avviso inviato."); })}><Save className="mr-2 h-4 w-4" />Salva bozza</Button>
          <Button className="bg-blue-700 hover:bg-blue-800 text-white" disabled={!valid || !recipients.length || !canPublish || busy} onClick={() => void publish()}><Send className="mr-2 h-4 w-4" />Pubblica e avvisa</Button>
        </div>
        {!canPublish && bozza.versione_richiesta && <p className="text-right text-xs text-amber-700">La versione indicata deve essere disponibile in produzione prima di pubblicare.</p>}
      </CardContent>
    </Card>
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2"><CardTitle>Storico aggiornamenti</CardTitle>
        <select className="rounded-md border px-3 py-2 text-sm" value={filter} onChange={e => setFilter(e.target.value)}><option value="tutti">Tutti</option><option value="bozza">Bozze</option><option value="pubblicato">Pubblicati</option></select>
      </CardHeader>
      <CardContent className="space-y-3">
        {!visible.length && <p className="text-sm text-slate-500">Nessun aggiornamento presente.</p>}
        {visible.map(a => {
          const targets = a.destinatari || [];
          const pending = targets.filter(d => d.stato_email === "in_attesa");
          const reads = targets.filter(d => d.notifica && d.letto_il).length;
          const internal = targets.filter(d => d.notifica).length;
          const sent = targets.filter(d => d.stato_email === "inviata").length;
          const issues = targets.filter(d => d.stato_email === "errore" || d.stato_email === "in_corso").length;
          return <div key={a.id} className="rounded-md border p-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{a.titolo}</h3><span className={"rounded-full px-2 py-0.5 text-xs font-medium " + (a.stato === "bozza" ? "bg-amber-100 text-amber-900" : "bg-green-100 text-green-800")}>{a.stato === "bozza" ? "Bozza" : "Pubblicato"}</span></div>
                <p className="mt-1 text-xs text-slate-600">{moduloLabel(a.modulo)} · {a.categoria} · {a.settori.join(", ")} · {isoDate(a.pubblicato_il || a.created_at)}
                  {a.versione && <> · <a className="underline" href={"https://github.com/martiola68/studio-manager-pro/commit/" + a.versione} target="_blank" rel="noreferrer">{a.versione.slice(0,12)}</a></>}
                </p>
                {a.stato === "pubblicato" && <p className="mt-2 text-sm">{targets.length} destinatari{a.notifica && <> · {reads}/{internal} letture confermate</>}{a.email && <> · {sent} email inviate · {pending.length} in attesa · <span className={issues ? "text-red-700" : ""}>{issues} da verificare</span></>}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {a.stato === "bozza" ? <><Button size="sm" variant="outline" disabled={busy} onClick={() => loadDraft(a)}>Modifica</Button>
                  <Button size="icon" variant="outline" className="border-red-300 text-red-700" disabled={busy} aria-label="Elimina bozza" onClick={() => void perform(async () => {
                    if (!window.confirm("Eliminare questa bozza?")) return;
                    await aggiornamentiApi(undefined, { action: "delete", id: a.id, updated_at: a.updated_at });
                    if (editing?.id === a.id) newDraft(); await refresh();
                  })}><Trash2 className="h-4 w-4" /></Button></> :
                  <Button size="sm" variant="outline" onClick={() => setExpanded(expanded === a.id ? null : a.id)}>{expanded === a.id ? "Chiudi dettagli" : "Dettagli"}</Button>}
                {pending.length > 0 && <Button size="sm" disabled={busy || !data.release.production} onClick={() => void perform(async () => {
                  if (window.confirm("Inviare le " + pending.length + " email ancora in attesa con il proprio account Microsoft 365?")) await sendPending(pending);
                })}>Invia email in attesa</Button>}
              </div>
            </div>
            {expanded === a.id && <div className="mt-3 space-y-3 border-t pt-3">
              <p className="whitespace-pre-wrap break-words text-sm">{a.descrizione}</p>
              <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-xs"><thead className="bg-slate-100"><tr><th className="p-2">Operatore</th><th className="p-2">Settore</th><th className="p-2">Email</th><th className="p-2">Lettura</th><th className="p-2">Esito email</th></tr></thead>
                <tbody>{targets.map(d => <tr key={d.id} className="border-b"><td className="p-2">{d.nominativo}</td><td className="p-2">{d.settore || "—"}</td><td className="p-2">{d.email || "—"}</td>
                  <td className="p-2">{!d.notifica ? "Non prevista" : d.letto_il ? <span className="text-green-700">{isoDate(d.letto_il)}</span> : "Da leggere"}</td>
                  <td className={"p-2 " + emailClass[d.stato_email]}>{emailLabel[d.stato_email]}{d.email_inviata_il && <div>{isoDate(d.email_inviata_il)}</div>}{d.errore_email && <div className="max-w-[260px] break-words">{d.errore_email}</div>}
                    {d.stato_email === "errore" && d.utente_id && <Button variant="outline" size="sm" className="mt-1 h-7" disabled={busy || !data.release.production} onClick={() => void perform(async () => {
                      if (!window.confirm("Verifica nella posta inviata Microsoft 365 che questa email non sia già stata spedita. Confermi un nuovo tentativo per " + d.nominativo + "?")) return;
                      const retry = await aggiornamentiApi<{ destinatario: Destinatario }>(undefined, { action: "retry-email", id: d.id, conferma: true });
                      await sendPending([retry.destinatario]);
                    })}>Riprova</Button>}</td>
                </tr>)}</tbody></table></div>
              {issues > 0 && <p className="text-xs text-amber-800">Gli invii con esito incerto non vengono ripetuti automaticamente, per evitare duplicati. Verificare la posta inviata.</p>}
            </div>}
          </div>;
        })}
      </CardContent>
    </Card>
  </div>;
}
