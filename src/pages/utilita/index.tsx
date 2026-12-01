import Link from "next/link";
import { useRouter } from "next/router";
import { ArrowLeft, BarChart3, Calendar, FileCheck, Calculator } from "lucide-react";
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
  const selected = strumenti.find(s => s.id === router.query.strumento && s.file);
  return (
    <div className="w-full min-w-0 space-y-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-slate-50 p-4">
        <h1 className="text-2xl font-bold text-slate-900">Utilità{selected ? " — " + selected.titolo : ""}</h1>
        {selected && <Link href="/utilita" className="inline-flex items-center gap-2 rounded-md border border-sky-200 bg-white px-3 py-2 text-sm text-sky-700"><ArrowLeft className="h-4 w-4"/> Torna a Utilità</Link>}
      </div>
      {selected ? <iframe key={selected.id} src={"/utilita-smp/" + selected.file} title={selected.titolo} className="block h-[78vh] min-h-[480px] w-full rounded-lg border border-sky-200 bg-white" /> :
        <div className="grid gap-3 md:grid-cols-2">
          {strumenti.map(s => {
            const Icon = s.icon;
            const href = s.id === "bilancio" ? (hasModule("controllo_gestione") ? "/controllo-gestione/indici" : null) : s.file ? "/utilita?strumento=" + s.id : null;
            return <section key={s.id} className="rounded-lg border border-sky-200 bg-slate-50 p-5">
              <div className="flex items-center gap-3"><Icon className="h-6 w-6 text-sky-700"/><h2 className="text-xl font-semibold text-slate-900">{s.titolo}</h2></div>
              <p className="my-3 text-sm text-slate-600">{s.descrizione}</p>
              {href ? <Link href={href} className="inline-block rounded-md bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800">Apri strumento</Link> : <span className="text-sm font-medium text-slate-500">Modulo non incluso nella licenza</span>}
            </section>;
          })}
        </div>}
    </div>
  );
}
