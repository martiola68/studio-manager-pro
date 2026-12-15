import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useToast } from "@/hooks/use-toast";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Plus, Edit, Trash2, FileText } from "lucide-react";

const formatDate = (date?: string | null) => {
  if (!date) return "-";
  return new Date(date).toLocaleDateString("it-IT");
};

type Scadenza = {
  id: string;
  archivio: "avvisi" | "cartelle" | "processo";
  cliente_id: string;
  tipo_atto_id: string;
  numero_atto?: string | null;
  numero_cartella?: string | null;
  tributo_constatazione_id?: string | null;
  anno_riferimento: number | null;
  data_ricezione: string | null;
  data_scadenza: string | null;
  contestazione?: string | null;
  importo_dovuto_confermato?: boolean | null;
  contestabile?: string | null;
  responso?: string | null;
  esito_contestazione?: string | null;
  fare_ricorso?: boolean | null;
  genera_ricorso?: boolean | null;
  pratica_chiusa?: boolean | null;
  tbclienti?: { id: string; ragione_sociale: string | null } | null;
  tbcontenzioso_tipi_atto?: {
    id: string;
    descrizione: string;
    giorni_scadenza: number;
  } | null;

tbcontenzioso_codici_tributo?: {
  id: string;
  descrizione: string | null;
} | null;
  
};

type TipoAtto = {
  id: string;
  descrizione: string;
};

export default function ContenziosoIndexPage() {
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [scadenze, setScadenze] = useState<Scadenza[]>([]);
  const [tipiAtto, setTipiAtto] = useState<TipoAtto[]>([]);
  const [conteggi, setConteggi] = useState({ avvisi: 0, cartelle: 0, processo: 0 });
  const [erroriArchivi, setErroriArchivi] = useState<string[]>([]);

  const [search, setSearch] = useState("");
  const [archivioFiltro, setArchivioFiltro] = useState("all");
  const [tipoFiltro, setTipoFiltro] = useState("all");
  const [statoFiltro, setStatoFiltro] = useState("all");
  const [cardFiltro,setCardFiltro]=useState<"all"|"totale"|"parziale"|"dovuti"|"respinti"|"scadenza">("all");

 async function loadData() {
  const supabase = getSupabaseClient();

  try {
    setLoading(true);
    setErroriArchivi([]);

    const {
      data: { session },
    } = await supabase.auth.getSession();

    let studioId = "";
    if (session?.user?.email) {
      const { data: utente } = await supabase
        .from("tbutenti")
        .select("studio_id")
        .eq("email", session.user.email)
        .maybeSingle();

      studioId = String((utente as any)?.studio_id || "");
    }

    const tipiRes = await (supabase as any)
      .from("tbcontenzioso_tipi_atto")
      .select("id, descrizione")
      .eq("attivo", true)
      .order("descrizione");

    if (tipiRes.error) throw tipiRes.error;

    let risultati: Scadenza[] = [];

    const caricaArchivio = async (
      tabella: string,
      archivio: "avvisi" | "cartelle" | "processo"
    ) => {
      let query = (supabase as any)
        .from(tabella)
        .select("*");

      if (studioId) {
        query = query.eq("studio_id", studioId);
      }

      const { data, error } = await query;

      if (error) {
        console.error(`Errore caricamento archivio ${archivio}:`, error);
        setErroriArchivi((prev) => [
          ...prev,
          `${archivio}: ${error.message || "Archivio non disponibile"}`,
        ]);
        toast({
          title: `Errore caricamento ${archivio}`,
          description: error.message || "Archivio non disponibile.",
          variant: "destructive",
        });
        return;
      }

      risultati = [
        ...risultati,
        ...((data || []).map((row: any) => ({
          ...row,
          archivio,
        })) as Scadenza[]),
      ];
    };

    if (archivioFiltro === "all" || archivioFiltro === "avvisi") {
      await caricaArchivio("tbcontenzioso_avvisi_bonari", "avvisi");
    }

    if (archivioFiltro === "all" || archivioFiltro === "cartelle") {
      await caricaArchivio("tbcontenzioso_cartelle", "cartelle");
    }

    if (archivioFiltro === "all" || archivioFiltro === "processo") {
      await caricaArchivio("tbcontenzioso_processo", "processo");
    }

    const clienteIds = Array.from(
      new Set(risultati.map((row) => row.cliente_id).filter(Boolean))
    );
    const tipoIds = Array.from(
      new Set(risultati.map((row) => row.tipo_atto_id).filter(Boolean))
    );
    const tributoIds = Array.from(
      new Set(
        risultati
          .map((row) => row.tributo_constatazione_id)
          .filter(Boolean)
      )
    );

    const [clientiRes, tipiDettaglioRes, tributiRes] = await Promise.all([
      clienteIds.length
        ? (supabase as any)
            .from("tbclienti")
            .select("id, ragione_sociale")
            .in("id", clienteIds)
        : Promise.resolve({ data: [], error: null }),
      tipoIds.length
        ? (supabase as any)
            .from("tbcontenzioso_tipi_atto")
            .select("id, descrizione, giorni_scadenza")
            .in("id", tipoIds)
        : Promise.resolve({ data: [], error: null }),
      tributoIds.length
        ? (supabase as any)
            .from("tbcontenzioso_tributi_constatazione")
            .select("id, descrizione")
            .in("id", tributoIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    const clientiMap = new Map<
      string,
      { id: string; ragione_sociale: string | null }
    >(
      ((clientiRes.data || []) as Array<{
        id: string;
        ragione_sociale: string | null;
      }>).map((row) => [row.id, row])
    );

    const tipiMap = new Map<
      string,
      { id: string; descrizione: string; giorni_scadenza: number }
    >(
      ((tipiDettaglioRes.data || []) as Array<{
        id: string;
        descrizione: string;
        giorni_scadenza: number;
      }>).map((row) => [row.id, row])
    );

    const tributiMap = new Map<
      string,
      { id: string; descrizione: string | null }
    >(
      ((tributiRes.data || []) as Array<{
        id: string;
        descrizione: string | null;
      }>).map((row) => [row.id, row])
    );

    risultati = risultati.map((row) => ({
      ...row,
      tbclienti: clientiMap.get(row.cliente_id) || null,
      tbcontenzioso_tipi_atto: tipiMap.get(row.tipo_atto_id) || null,
      tbcontenzioso_codici_tributo: row.tributo_constatazione_id
        ? tributiMap.get(row.tributo_constatazione_id) || null
        : null,
    }));

    setConteggi({
      avvisi: risultati.filter((r) => r.archivio === "avvisi").length,
      cartelle: risultati.filter((r) => r.archivio === "cartelle").length,
      processo: risultati.filter((r) => r.archivio === "processo").length,
    });

    risultati.sort((a, b) => {
      const da = a.data_scadenza || "9999-12-31";
      const db = b.data_scadenza || "9999-12-31";
      return da.localeCompare(db);
    });

    setTipiAtto(((tipiRes.data || []) as unknown) as TipoAtto[]);
    setScadenze(risultati);
  } catch (error: any) {
    toast({
      title: "Errore",
      description: error?.message || "Impossibile caricare il contenzioso",
      variant: "destructive",
    });
  } finally {
    setLoading(false);
  }
}

  useEffect(() => {
    void loadData();
  }, [archivioFiltro]);

 function getStatoScadenza(row: Scadenza) {
  if (row.pratica_chiusa) return "Chiusa";

  const dataScadenza = row.data_scadenza;

  if (!dataScadenza) return "Senza scadenza";

  const oggi = new Date();
  oggi.setHours(0, 0, 0, 0);

  const scad = new Date(dataScadenza);
  scad.setHours(0, 0, 0, 0);

  if (scad < oggi) return "Scaduta";

  const diff = Math.ceil(
    (scad.getTime() - oggi.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diff <= 15) return "In scadenza";

  return "Aperta";
}

 function getStatoStyle(stato: string): React.CSSProperties {
  if (stato === "Chiusa") return { backgroundColor: "#16a34a", color: "#ffffff", borderColor: "#15803d" };
  if (stato === "Scaduta") return { backgroundColor: "#dc2626", color: "#ffffff", borderColor: "#b91c1c" };
  if (stato === "In scadenza") return { backgroundColor: "#f97316", color: "#ffffff", borderColor: "#ea580c" };
  if (stato === "Senza scadenza") return { backgroundColor: "#64748b", color: "#ffffff", borderColor: "#475569" };
  return { backgroundColor: "#1d4ed8", color: "#ffffff", borderColor: "#1e40af" };
}

 function getResponsoStyle(responso: string): React.CSSProperties {
  const value = responso.toLowerCase();
  if (value.includes("sgravio totale")) return { backgroundColor: "#16a34a", color: "#ffffff", borderColor: "#15803d" };
  if (value.includes("sgravio parziale")) return { backgroundColor: "#f97316", color: "#ffffff", borderColor: "#ea580c" };
  if (value.includes("respinto")) return { backgroundColor: "#dc2626", color: "#ffffff", borderColor: "#b91c1c" };
  return { backgroundColor: "#334155", color: "#ffffff", borderColor: "#1e293b" };
}

 function getBadgeClass(stato: string) {
  if (stato === "Chiusa") return "!bg-green-600 !text-white border-green-700 font-semibold";
  if (stato === "Scaduta") return "!bg-red-600 !text-white border-red-700 font-semibold";
  if (stato === "In scadenza") return "!bg-orange-500 !text-white border-orange-600 font-semibold";
  if (stato === "Senza scadenza") return "!bg-slate-500 !text-white border-slate-600 font-semibold";
  return "!bg-blue-700 !text-white border-blue-800 font-semibold";
}

  function getArchivioLabel(row: Scadenza) {
    if (row.archivio === "avvisi") return "Avviso bonario";
    if (row.archivio === "cartelle") return "Cartella esattoriale";
    return "Processo tributario";
  }

  function getNumero(row: Scadenza) {
    return row.numero_cartella || row.numero_atto || "-";
  }

  function getContestazione(row: Scadenza) {
    return row.importo_dovuto_confermato||row.contestazione==="Importo dovuto"?"No":row.contestazione || row.contestabile || "-";
  }

  function getResponso(row: Scadenza) {
    if(row.archivio==="avvisi"&&(row.importo_dovuto_confermato||row.contestazione?.trim().toLowerCase()==="no"||row.contestazione==="Importo dovuto"))return "Importo totale dovuto";
    if(row.archivio==="cartelle"&&row.contestabile?.trim().toLowerCase()==="no")return "Importo totale dovuto";
    return row.responso || row.esito_contestazione || "-";
  }

  function getResponsoClass(responso: string) {
  const value = responso.toLowerCase();

  if (value.includes("sgravio totale")) {
    return "!bg-green-600 !text-white border-green-700 font-semibold";
  }

  if (value.includes("sgravio parziale")) {
    return "!bg-orange-500 !text-white border-orange-600 font-semibold";
  }

  if (value.includes("respinto")) {
    return "!bg-red-600 !text-white border-red-700 font-semibold";
  }

  return "";
}

  function getRicorso(row: Scadenza) {
    return row.fare_ricorso || row.genera_ricorso ? "Sì" : "No";
  }

 function getEditHref(row: Scadenza) {
  if (row.archivio === "avvisi") {
    return `/contenzioso/avvisi-bonari/${row.id}`;
  }


  if (row.archivio === "cartelle") {
    return `/contenzioso/cartelle/${row.id}`;
  }

  return `/contenzioso/atti/${row.id}`;
}

  function getRiepilogoHref(row: Scadenza) {
  return `/contenzioso/pratica/${row.archivio}/${row.id}`;
}

  async function handleDelete(row: Scadenza) {
  const supabase = getSupabaseClient();

  const conferma = confirm("Vuoi eliminare questo elemento?");
  if (!conferma) return;

  const tabella =
    row.archivio === "avvisi"
      ? "tbcontenzioso_avvisi_bonari"
      : row.archivio === "cartelle"
      ? "tbcontenzioso_cartelle"
      : "tbcontenzioso_processo";

  const { error } = await (supabase as any)
    .from(tabella)
    .delete()
    .eq("id", row.id);

  if (error) {
    console.error(error);
    toast({
      title: "Errore",
      description: "Errore durante eliminazione.",
      variant: "destructive",
    });
    return;
  }

  toast({
    title: "Eliminato",
    description: "Record eliminato correttamente.",
  });

  await loadData();
}

  const baseFiltered = useMemo(() => {
    return scadenze.filter((row) => {
      const cliente = row.tbclienti?.ragione_sociale || "";
      const numero = getNumero(row);
      const tipo = row.tbcontenzioso_tipi_atto?.descrizione || "";
      const stato = getStatoScadenza(row);

      const searchOk =
        !search.trim() ||
        cliente.toLowerCase().includes(search.toLowerCase()) ||
        numero.toLowerCase().includes(search.toLowerCase()) ||
        tipo.toLowerCase().includes(search.toLowerCase());

      const tipoOk = tipoFiltro === "all" || row.tipo_atto_id === tipoFiltro;
      const statoOk = statoFiltro === "all" || stato === statoFiltro;

      return searchOk && tipoOk && statoOk && (archivioFiltro==="all"||row.archivio===archivioFiltro);
    });
  }, [scadenze, search, tipoFiltro, statoFiltro, archivioFiltro]);

  function matchesCard(row:Scadenza, key:typeof cardFiltro):boolean {
    const esito=getResponso(row).trim().toLowerCase();
    switch(key){
      case "totale":return esito==="sgravio totale";
      case "parziale":return esito==="sgravio parziale";
      case "dovuti":return ["importo totale dovuto","importo dovuto","dovuto"].includes(esito);
      case "respinti":return esito==="respinto";
      case "scadenza":return getStatoScadenza(row)==="In scadenza";
      default:return true;
    }
  }
  const cards:Array<{key:typeof cardFiltro;label:string;color:string}>=[
    {key:"all",label:"Totale atti",color:"#0369a1"},
    {key:"totale",label:"Sgravati totali",color:"#15803d"},
    {key:"parziale",label:"Sgravati parziali",color:"#a16207"},
    {key:"dovuti",label:"Dovuti",color:"#475569"},
    {key:"respinti",label:"Respinti",color:"#b91c1c"},
    {key:"scadenza",label:"In scadenza",color:"#c2410c"}
  ];
  const filtered=baseFiltered.filter(row=>matchesCard(row,cardFiltro));

  if (loading) {
    return (
      <div className="container mx-auto py-8 px-4">
        Caricamento contenzioso...
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 px-4 max-w-7xl">
      <div className="mb-8 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Contenzioso</h1>
          <p className="text-muted-foreground mt-1">
            Registro atti del contenzioso
          </p>
        </div>

           <div className="flex gap-2">
<Link href="/contenzioso/scadenze">
  <Button variant="destructive">
    Scadenze automatiche
  </Button>
</Link>
          <Link href="/contenzioso/avvisi-bonari/nuovo">
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              Avviso bonario
            </Button>
          </Link>
        
          <Link href="/contenzioso/cartelle/nuovo">
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              Cartella esattoriale
            </Button>
          </Link>
                   
          <Link href="/contenzioso/atti/nuovo">
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              Processo tributario
            </Button>
          </Link>
          
        </div>
      </div>

      <div className="mb-4" style={{display:"grid",gridTemplateColumns:"repeat(6,minmax(0,1fr))",gap:10}} aria-label="Riepilogo atti filtrati">
        {cards.map(c=>{
          const active=cardFiltro===c.key;
          const count=baseFiltered.filter(row=>matchesCard(row,c.key)).length;
          return <button type="button" key={c.key} aria-pressed={active} aria-label={c.label+": "+count} title={c.key==="all"?"Mostra tutti gli atti dei filtri correnti":active?"Rimuovi filtro "+c.label:"Filtra "+c.label} onClick={()=>setCardFiltro(prev=>prev===c.key?"all":c.key)}
            className="rounded-lg border border-sky-200 bg-white px-3 py-2 text-left transition-colors hover:bg-sky-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-600"
            style={{borderLeft:"4px solid "+c.color,minWidth:0,cursor:"pointer",outline:active?"2px solid "+c.color:undefined,outlineOffset:active?"-2px":undefined,backgroundColor:active?"#e0f2fe":undefined}}>
            <div className="text-xs font-medium" style={{color:c.color,overflowWrap:"anywhere"}}>{c.label}</div>
            <div className="text-2xl font-semibold" style={{color:c.color}}>{count}</div>
          </button>;
        })}
      </div>
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Filtri</CardTitle>
        </CardHeader>

        <CardContent className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Select value={archivioFiltro} onValueChange={setArchivioFiltro}>
            <SelectTrigger>
              <SelectValue placeholder="Archivio" />
            </SelectTrigger>
            <SelectContent>
               <SelectItem value="all">Tutti</SelectItem>
              <SelectItem value="avvisi">Avvisi bonari</SelectItem>
              <SelectItem value="cartelle">Cartelle esattoriali</SelectItem>
              <SelectItem value="processo">Processo tributario</SelectItem>
            </SelectContent>
          </Select>

          <Input
            placeholder="Cerca cliente, numero atto, tipo..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <Select value={tipoFiltro} onValueChange={setTipoFiltro}>
            <SelectTrigger>
              <SelectValue placeholder="Tipo atto" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tutti i tipi atto</SelectItem>
              {tipiAtto.map((tipo) => (
                <SelectItem key={tipo.id} value={tipo.id}>
                  {tipo.descrizione}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={statoFiltro} onValueChange={setStatoFiltro}>
            <SelectTrigger>
              <SelectValue placeholder="Stato scadenza" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tutti gli stati</SelectItem>
              <SelectItem value="Aperta">Aperta</SelectItem>
              <SelectItem value="In scadenza">In scadenza</SelectItem>
              <SelectItem value="Scaduta">Scaduta</SelectItem>
              <SelectItem value="Chiusa">Chiusa</SelectItem>
              <SelectItem value="Senza scadenza">Senza scadenza</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3"><CardTitle>Elenco atti</CardTitle>{cardFiltro!=="all"&&<button type="button" onClick={()=>setCardFiltro("all")} className="rounded-md border border-sky-200 px-2 py-1 text-xs text-sky-800">Filtro: {cards.find(c=>c.key===cardFiltro)?.label} · Rimuovi ×</button>}</div>
            <div className="text-xs text-muted-foreground">
              Totale {filtered.length} · Avvisi {filtered.filter(r=>r.archivio==="avvisi").length} · Cartelle {filtered.filter(r=>r.archivio==="cartelle").length} · Processo {filtered.filter(r=>r.archivio==="processo").length}
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {erroriArchivi.length > 0 && (
            <div className="mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
              {erroriArchivi.join(" | ")}
            </div>
          )}
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              Nessun atto trovato.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-sm font-semibold">Cliente</TableHead>
                    <TableHead className="text-sm font-semibold">Archivio</TableHead>
                    <TableHead className="text-sm font-semibold">Tipo atto</TableHead>
                    <TableHead className="text-sm font-semibold">Numero</TableHead>
                    <TableHead className="text-sm font-semibold">Imposta</TableHead>
                    <TableHead className="text-sm font-semibold">Anno</TableHead>
                    <TableHead className="text-sm font-semibold">Ricezione</TableHead>
                    <TableHead className="text-sm font-semibold">Scadenza</TableHead>
                    <TableHead className="text-sm font-semibold">Stato</TableHead>
                    <TableHead className="text-sm font-semibold">Contestazione</TableHead>
                    <TableHead className="text-sm font-semibold">Responso</TableHead>
                    <TableHead className="text-sm font-semibold">Ricorso</TableHead>
                    <TableHead className="text-right text-sm font-semibold">Azioni</TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {filtered.map((row) => {
                    const stato = getStatoScadenza(row);

                    return (
                      <TableRow key={`${row.archivio}-${row.id}`} className="text-sm">
                        <TableCell className="font-medium">
                          {row.tbclienti?.ragione_sociale || "-"}
                        </TableCell>
                        <TableCell>{getArchivioLabel(row)}</TableCell>
                        <TableCell>
                          {row.tbcontenzioso_tipi_atto?.descrizione || "-"}
                        </TableCell>
                        <TableCell>{getNumero(row)}</TableCell>
                       <TableCell>
                        {row.tbcontenzioso_codici_tributo?.descrizione || "-"}
                        </TableCell>
                        <TableCell>{row.anno_riferimento || "-"}</TableCell>
                        <TableCell>{formatDate(row.data_ricezione)}</TableCell>
                        <TableCell>{formatDate(row.data_scadenza)}</TableCell>
                        <TableCell>
                          <span
                            className="text-sm font-bold"
                            style={{
                              color:
                                stato === "Chiusa"
                                  ? "#15803d"
                                  : stato === "Scaduta"
                                    ? "#b91c1c"
                                    : stato === "In scadenza"
                                      ? "#c2410c"
                                      : stato === "Senza scadenza"
                                        ? "#475569"
                                        : "#1d4ed8",
                            }}
                          >
                            {stato}
                          </span>
                        </TableCell>
                        <TableCell>{getContestazione(row)}</TableCell>
                       <TableCell>
  {getResponso(row) !== "-" ? (
    <span
      className="text-sm font-bold"
      style={{
        color: getResponso(row).toLowerCase().includes("sgravio totale")
          ? "#15803d"
          : getResponso(row).toLowerCase().includes("sgravio parziale")
            ? "#c2410c"
            : getResponso(row).toLowerCase().includes("respinto")
              ? "#b91c1c"
              : "#334155",
      }}
    >
      {getResponso(row)}
    </span>
  ) : (
    "-"
  )}
</TableCell>
                        <TableCell>{getRicorso(row)}</TableCell>
<TableCell className="text-right">
  <div className="flex justify-end gap-2">
    <Link href={getRiepilogoHref(row)}>
      <Button variant="ghost" size="icon" title="Riepilogo pratica">
        <FileText className="h-4 w-4" />
      </Button>
    </Link>

    <Link href={getEditHref(row)}>
      <Button variant="ghost" size="icon" title="Modifica atto">
        <Edit className="h-4 w-4" />
      </Button>
    </Link>

    <Button
      variant="ghost"
      size="icon"
      onClick={() => handleDelete(row)}
      className="text-red-600 hover:text-red-700"
      title="Elimina"
    >
      <Trash2 className="h-4 w-4" />
    </Button>
  </div>
</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
