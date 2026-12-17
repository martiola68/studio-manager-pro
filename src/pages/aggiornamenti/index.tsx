import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { aggiornamentiApi, aggiornaBadge } from "@/services/aggiornamentiService";
import { moduloLabel, type Avviso } from "@/lib/aggiornamenti";

export default function IMieiAggiornamenti() {
  const [avvisi, setAvvisi] = useState<Avviso[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [onlyUnread, setOnlyUnread] = useState(false);
  useEffect(() => {
    let alive = true;
    aggiornamentiApi<{ avvisi: Avviso[]; isAdmin: boolean }>("inbox").then(data => {
      if (!alive) return;
      setAvvisi(data.avvisi.sort((a,b) => (b.aggiornamento.pubblicato_il || "").localeCompare(a.aggiornamento.pubblicato_il || "")));
      setIsAdmin(data.isAdmin);
    }).catch(e => { if (alive) setError(e.message); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);
  const markRead = async (id: string) => {
    setBusy(id); setError("");
    try {
      await aggiornamentiApi(undefined, { action: "read", id });
      setAvvisi(items => items.map(item => item.id === id ? { ...item, letto_il: new Date().toISOString() } : item));
      aggiornaBadge();
    } catch (e) { setError(e instanceof Error ? e.message : "Impossibile confermare la lettura"); }
    finally { setBusy(null); }
  };
  const unread = avvisi.filter(a => !a.letto_il).length;
  return <div className="mx-auto max-w-5xl space-y-4 py-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><Bell className="h-6 w-6 text-blue-700" />Aggiornamenti software</h1>
        <p className="mt-1 text-sm text-slate-600">{unread} aggiornamenti da leggere</p></div>
      {isAdmin && <Link href="/impostazioni/aggiornamenti" className="rounded-md border bg-white px-3 py-2 text-sm font-medium text-blue-700">Gestisci aggiornamenti</Link>}
    </div>
    {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <div className="flex justify-end"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyUnread} onChange={e => setOnlyUnread(e.target.checked)} />Solo da leggere</label></div>
    {loading ? <p className="text-sm text-slate-600">Caricamento…</p> : !error && !avvisi.filter(a => !onlyUnread || !a.letto_il).length ?
      <Card><CardContent className="p-6 text-center text-sm text-slate-600">Nessun aggiornamento {onlyUnread ? "da leggere" : "disponibile"}.</CardContent></Card> : null}
    {avvisi.filter(a => !onlyUnread || !a.letto_il).map(({ id, letto_il, aggiornamento: a }) => <Card key={id} className={!letto_il ? "border-l-4 border-l-orange-400" : "border-l-4 border-l-green-500"}>
      <CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="text-lg">{a.titolo}</CardTitle><span className={"rounded-full px-3 py-1 text-xs font-medium " + (letto_il ? "bg-green-100 text-green-800" : "bg-orange-100 text-orange-800")}>{letto_il ? "Letto" : "Da leggere"}</span></div>
        <p className="text-xs text-slate-600">{moduloLabel(a.modulo)} · {a.categoria}{a.pubblicato_il && " · " + new Date(a.pubblicato_il).toLocaleDateString("it-IT")}{a.versione && " · Versione " + a.versione.slice(0,12)}</p></CardHeader>
      <CardContent><p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{a.descrizione}</p>
        <div className="mt-4 flex justify-end">{letto_il ? <span className="flex items-center gap-1 text-xs text-green-700"><CheckCircle2 className="h-4 w-4" />Lettura confermata il {new Date(letto_il).toLocaleString("it-IT")}</span> :
          <Button size="sm" disabled={busy !== null} onClick={() => void markRead(id)}><CheckCircle2 className="mr-2 h-4 w-4" />Conferma lettura</Button>}</div>
      </CardContent>
    </Card>)}
  </div>;
}
