import Link from "next/link";
import { useRouter } from "next/router";
import { ArrowLeft, ArrowRight, BarChart3, Calendar, FileCheck, Calculator, LayoutGrid, ShieldCheck } from "lucide-react";
import { useStudio } from "@/contexts/StudioContext";

const strumenti = [
  { id: "f24", titolo: "Controllo e verifica F24", descrizione: "Lettura PDF digitale, controllo quadratura, anteprima e verifica F24A0.", icon: FileCheck, file: "convertitore-f24.html" },
  { id: "avvisi", titolo: "Rateizzazione avvisi bonari", descrizione: "Simulazione delle rate trimestrali, interessi e stampa del piano.", icon: Calendar, file: "simulatore-avviso-bonario.html" },
  { id: "rdg", titolo: "Indici di liquidità e Alfa (RDG)", descrizione: "Prospetti RDG 6 e 7, dettaglio delle 27 voci contabili, calcolo e stampa.", icon: Calculator, file: "calcolo-indici-rdg.html" },
  { id: "bilancio", titolo: "Indici di bilancio", descrizione: "Richiamo al modulo di controllo di gestione già presente in Studio Manager Pro.", icon: BarChart3, file: null },
] as const;

export default function UtilitaPage() {
  const router = useRouter();
  const { hasModule } = useStudio();
  const themes = { f24: { bg: "bg-sky-50", icon: "bg-sky-100 text-sky-700", edge: "border-l-sky-600", category: "DOCUMENTI TELEMATICI" }, avvisi: { bg: "bg-amber-50/60", icon: "bg-amber-100 text-amber-700", edge: "border-l-amber-500", category: "SCADENZE FISCALI" }, rdg: { bg: "bg-emerald-50/60", icon: "bg-emerald-100 text-emerald-700", edge: "border-l-emerald-600", category: "RATEIZZAZIONE AdER" }, bilancio: { bg: "bg-indigo-50/60", icon: "bg-indigo-100 text-indigo-700", edge: "border-l-indigo-500", category: "ANALISI ECONOMICO-FINANZIARIA" } };
  const selected = strumenti.find(s => s.id === router.query.strumento && s.file);
  return (
    <div className="w-full min-w-0 space-y-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-gradient-to-r from-[#0b4f7d] via-[#0d6f9f] to-[#1688b7] px-6 py-5 text-white shadow-sm">
        <div className="flex items-center gap-4"><div className="rounded-lg bg-white/15 p-3 ring-1 ring-white/25"><LayoutGrid className="h-8 w-8"/></div><div><div className="text-[11px] font-semibold tracking-widest text-cyan-100">OPERATIVITÀ · STUDIO MANAGER PRO</div><h1 className="text-2xl font-bold">Utilità{selected ? " — " + selected.titolo : ""}</h1>{!selected && <p className="mt-1 text-sm text-cyan-50">Strumenti di lavoro per gli adempimenti fiscali, le verifiche e le analisi di bilancio.</p>}</div></div>
        {selected && <Link href="/utilita" className="inline-flex items-center gap-2 rounded-md border border-sky-200 bg-white px-3 py-2 text-sm text-sky-700"><ArrowLeft className="h-4 w-4"/> Torna a Utilità</Link>}
      </div>
      {selected ? <iframe key={selected.id} src={"/utilita-smp/" + selected.file} title={selected.titolo} className="block h-[78vh] min-h-[480px] w-full rounded-lg border border-sky-200 bg-white" /> :
        <div className="grid gap-4 md:grid-cols-2">
          {strumenti.map(s => {
            const Icon = s.icon;
            const href = s.id === "bilancio" ? (hasModule("controllo_gestione") ? "/controllo-gestione/indici" : null) : s.file ? "/utilita?strumento=" + s.id : null;
            const theme = themes[s.id];
            return <section key={s.id} className={`group flex min-h-[205px] flex-col rounded-xl border border-slate-200 border-l-4 p-5 shadow-sm transition-shadow hover:shadow-md ${theme.edge} ${theme.bg}`}>
              <div className="flex items-center gap-4"><div className={`rounded-xl p-3 ${theme.icon}`}><Icon className="h-8 w-8"/></div><div><div className="text-[10px] font-bold tracking-wider text-slate-500">{theme.category}</div><h2 className="mt-1 text-lg font-bold text-slate-900 lg:text-xl">{s.titolo}</h2></div></div>
              <p className="my-4 flex-1 text-sm leading-relaxed text-slate-600">{s.descrizione}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">{href ? <Link href={href} className="inline-flex items-center gap-2 rounded-md bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800">Apri strumento <ArrowRight className="h-4 w-4"/></Link> : <span className="text-sm font-medium text-slate-500">Modulo non incluso nella licenza</span>}{s.file && <span className="inline-flex items-center gap-1 text-xs text-slate-500"><ShieldCheck className="h-4 w-4"/> Elaborazione locale</span>}</div>
            </section>;
          })}
        </div>}
    </div>
  );
}
