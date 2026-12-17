import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { supabase } from "@/lib/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Search, Trash2, Printer, FileSpreadsheet } from "lucide-react";
import ExcelJS from "exceljs";
import { useToast } from "@/hooks/use-toast";
import type { Database } from "@/lib/supabase/types";

type ScadenzaBilancio = Database["public"]["Tables"]["tbscadbilanci"]["Row"];
type ScadenzaBilancioExt = Omit<
  ScadenzaBilancio,
  "relazione_gest" | "relazione_sindaci" | "relazione_revisore"
> & {
  consorzio?: boolean | null;
  anno_riferimento?: number | null;
  archiviato?: boolean | null;
  tipo_bilancio?: "micro" | "abbreviato" | "ordinario" | null;
  relazione_gest?: "SI" | "NO" | "NP" | null;
  relazione_sindaci?: "SI" | "NO" | "NP" | null;
  relazione_revisore?: "SI" | "NO" | "NP" | null;
};
type Utente = Database["public"]["Tables"]["tbutenti"]["Row"];

export default function ScadenzeBilanciPage() {
  const router = useRouter();
  const { toast } = useToast();

  const currentYear = new Date().getFullYear();

  const [loading, setLoading] = useState(true);
  const [scadenze, setScadenze] = useState<ScadenzaBilancioExt[]>([]);
  const [utenti, setUtenti] = useState<Utente[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterOperatore, setFilterOperatore] = useState("__all__");
  const [filterConferma, setFilterConferma] = useState("__all__");
  const [annoConsultazione, setAnnoConsultazione] = useState(currentYear);
  const [anniDisponibili, setAnniDisponibili] = useState<number[]>([]);

  const [dataApprovazioneInputs, setDataApprovazioneInputs] = useState<
    Record<string, string>
  >({});
  const [dataInvioInputs, setDataInvioInputs] = useState<Record<string, string>>(
    {}
  );

  const [localNotes, setLocalNotes] = useState<Record<string, string>>({});
  const [noteTimers, setNoteTimers] = useState<
    Record<string, ReturnType<typeof setTimeout>>
  >({});
  const [stats, setStats] = useState({
    totale: 0,
    confermate: 0,
    nonConfermate: 0,
  });

  useEffect(() => {
    checkAuthAndLoad();
  }, [annoConsultazione]);

  const checkAuthAndLoad = async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        router.push("/login");
        return;
      }

      await loadData();
    } catch (error) {
      console.error("Errore:", error);
      router.push("/login");
    }
  };

  const loadData = async () => {
    try {
      setLoading(true);

      const [scadenzeData, utentiData] = await Promise.all([
        loadScadenze(),
        loadUtenti(),
      ]);

      setScadenze(scadenzeData);
      setUtenti(utentiData);

      setDataApprovazioneInputs(
        Object.fromEntries(
          scadenzeData.map((s) => [s.id, formatFromISODate(s.data_approvazione)])
        )
      );

      setDataInvioInputs(
        Object.fromEntries(
          scadenzeData.map((s) => [s.id, formatFromISODate(s.data_invio)])
        )
      );

      const confermate = scadenzeData.filter((s) => s.conferma_riga).length;

      setStats({
        totale: scadenzeData.length,
        confermate,
        nonConfermate: scadenzeData.length - confermate,
      });
    } catch (error) {
      console.error("Errore caricamento:", error);
      toast({
        title: "Errore",
        description: "Impossibile caricare i dati",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

const loadScadenze = async (): Promise<ScadenzaBilancioExt[]> => {
  const { data: anniData, error: anniError } = await supabase
    .from("tbscadbilanci" as any)
    .select("anno_riferimento")
    .order("anno_riferimento", { ascending: true });

  if (anniError) throw anniError;

  const anni = Array.from(
    new Set(
      (((anniData ?? []) as any[]) || [])
        .map((r) => r.anno_riferimento)
        .filter((a): a is number => typeof a === "number")
    )
  ).sort((a, b) => a - b);

  setAnniDisponibili(anni);

  const annoDaUsare =
    anni.length > 0 && !anni.includes(annoConsultazione)
      ? anni[anni.length - 1]
      : annoConsultazione;

  if (annoDaUsare !== annoConsultazione) {
    setAnnoConsultazione(annoDaUsare);
  }

  const { data, error } = await supabase
    .from("tbscadbilanci" as any)
    .select("*")
    .eq("anno_riferimento", annoDaUsare)
    .order("nominativo", { ascending: true });

  if (error) throw error;

  return ((data ?? []) as unknown) as ScadenzaBilancioExt[];
};

 const loadUtenti = async (): Promise<Utente[]> => {
  const { data, error } = await supabase
    .from("tbutenti")
    .select("*")
      .eq("attivo", true)
      .in("settore", ["Fiscale", "Consulenza"])
    .order("nome", { ascending: true }).order("cognome", { ascending: true });

  if (error) throw error;

  return ((data ?? []) as unknown) as Utente[];
};
  
  const addDaysToISODate = (isoDate: string, days: number): string => {
    const [y, m, d] = isoDate.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + days);
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(dt.getUTCDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  };

  const formatToISODate = (date: string): string | null => {
    if (!date) return null;

    const parts = date.split("/");
    if (parts.length !== 3) return null;

    const [dd, mm, yyyy] = parts;

    if (dd.length !== 2 || mm.length !== 2 || yyyy.length !== 4) return null;

    const day = Number(dd);
    const month = Number(mm);
    const year = Number(yyyy);

    if (
      Number.isNaN(day) ||
      Number.isNaN(month) ||
      Number.isNaN(year) ||
      day < 1 ||
      day > 31 ||
      month < 1 ||
      month > 12
    ) {
      return null;
    }

    return `${yyyy}-${mm}-${dd}`;
  };

  const formatFromISODate = (iso: string | null): string => {
    if (!iso) return "";
    if (!iso.includes("-")) return "";

    const parts = iso.split("-");
    if (parts.length !== 3) return "";

    const [yyyy, mm, dd] = parts;
    if (!yyyy || !mm || !dd) return "";

    return `${dd}/${mm}/${yyyy}`;
  };

  const formatDateInput = (value: string): string => {
    const numbersOnly = value.replace(/\D/g, "").slice(0, 8);

    if (numbersOnly.length <= 2) return numbersOnly;
    if (numbersOnly.length <= 4) {
      return `${numbersOnly.slice(0, 2)}/${numbersOnly.slice(2)}`;
    }

    return `${numbersOnly.slice(0, 2)}/${numbersOnly.slice(
      2,
      4
    )}/${numbersOnly.slice(4, 8)}`;
  };

  const handleToggleField = async (
    scadenzaId: string,
    field: keyof ScadenzaBilancioExt,
    currentValue: any
  ) => {
    try {
      const newValue = !currentValue;
      const dataConsorzio = `${annoConsultazione}-02-28`;

      setScadenze((prev) =>
        prev.map((s) => {
          if (s.id !== scadenzaId) return s;

          if (field === "consorzio") {
            return {
              ...s,
              consorzio: newValue,
              data_scad_pres: newValue
                ? dataConsorzio
                : s.data_approvazione
                ? addDaysToISODate(s.data_approvazione, 30)
                : null,
            };
          }

          return { ...s, [field]: newValue };
        })
      );

      if (field === "conferma_riga") {
        setStats((prev) => ({
          ...prev,
          confermate: newValue ? prev.confermate + 1 : prev.confermate - 1,
          nonConfermate: newValue
            ? prev.nonConfermate - 1
            : prev.nonConfermate + 1,
        }));
      }

      const updates: any = { [field]: newValue };

      if (field === "consorzio") {
        const record = scadenze.find((s) => s.id === scadenzaId);

        updates.data_scad_pres = newValue
          ? dataConsorzio
          : record?.data_approvazione
          ? addDaysToISODate(record.data_approvazione, 30)
          : null;
      }

      const { error } = await supabase
        .from("tbscadbilanci" as any)
        .update(updates)
        .eq("id", scadenzaId);

      if (error) throw error;
    } catch (error) {
      console.error("Errore aggiornamento:", error);
      toast({
        title: "Errore",
        description: "Impossibile aggiornare il campo",
        variant: "destructive",
      });
      await loadData();
    }
  };

  const handleTipoBilancioChange = async (
    scadenza: ScadenzaBilancioExt,
    value: "micro" | "abbreviato" | "ordinario"
  ) => {
    try {
      const payload: any = { tipo_bilancio: value };

      if (value === "micro") {
        payload.relazione_gest = "NP";
        payload.relazione_sindaci = "NP";
        payload.relazione_revisore = "NP";
      }

      const { error } = await supabase
        .from("tbscadbilanci" as any)
        .update(payload)
        .eq("id", scadenza.id);

      if (error) throw error;

      setScadenze((prev) =>
        prev.map((row) =>
          row.id === scadenza.id ? { ...row, ...payload } : row
        )
      );
    } catch (error) {
      console.error("Errore aggiornamento tipo bilancio:", error);
      toast({
        title: "Errore",
        description: "Impossibile aggiornare il tipo bilancio",
        variant: "destructive",
      });
      await loadData();
    }
  };

  const handleRelazioneChange = async (
    scadenzaId: string,
    field: "relazione_gest" | "relazione_sindaci" | "relazione_revisore",
    value: "SI" | "NO" | "NP"
  ) => {
    try {
      const { error } = await supabase
        .from("tbscadbilanci" as any)
        .update({ [field]: value })
        .eq("id", scadenzaId);

      if (error) throw error;

      setScadenze((prev) =>
        prev.map((row) =>
          row.id === scadenzaId ? { ...row, [field]: value } : row
        )
      );
    } catch (error) {
      console.error("Errore aggiornamento relazione:", error);
      toast({
        title: "Errore",
        description: "Impossibile aggiornare la relazione",
        variant: "destructive",
      });
      await loadData();
    }
  };

  const handleUpdateField = async (
    scadenzaId: string,
    field: keyof ScadenzaBilancioExt,
    value: any
  ) => {
    try {
      const record = scadenze.find((s) => s.id === scadenzaId);
      if (!record) return;

      if (field === "data_approvazione") {
        const isoDate = formatToISODate(value);
        const newDataScadPres = record.consorzio
          ? `${annoConsultazione}-02-28`
          : isoDate
          ? addDaysToISODate(isoDate, 30)
          : null;

        setScadenze((prev) =>
          prev.map((s) =>
            s.id === scadenzaId
              ? {
                  ...s,
                  data_approvazione: isoDate,
                  data_scad_pres: newDataScadPres,
                }
              : s
          )
        );

        const { error } = await supabase
          .from("tbscadbilanci" as any)
          .update({
            data_approvazione: isoDate,
            data_scad_pres: newDataScadPres,
          })
          .eq("id", scadenzaId);

        if (error) throw error;
        return;
      }

      if (field === "data_invio") {
        const isoDate = formatToISODate(value);

        setScadenze((prev) =>
          prev.map((s) =>
            s.id === scadenzaId
              ? {
                  ...s,
                  data_invio: isoDate,
                }
              : s
          )
        );

        const { error } = await supabase
          .from("tbscadbilanci" as any)
          .update({ data_invio: isoDate })
          .eq("id", scadenzaId);

        if (error) throw error;
        return;
      }

      setScadenze((prev) =>
        prev.map((s) =>
          s.id === scadenzaId ? { ...s, [field]: value || null } : s
        )
      );

      const updates: any = { [field]: value || null };

      const { error } = await supabase
        .from("tbscadbilanci" as any)
        .update(updates)
        .eq("id", scadenzaId);

      if (error) throw error;
    } catch (error) {
      console.error("Errore aggiornamento:", error);
      toast({
        title: "Errore",
        description: "Impossibile aggiornare il campo",
        variant: "destructive",
      });
      await loadData();
    }
  };

  const handleNoteChange = (scadenzaId: string, value: string) => {
    setLocalNotes((prev) => ({ ...prev, [scadenzaId]: value }));

    if (noteTimers[scadenzaId]) {
      clearTimeout(noteTimers[scadenzaId]);
    }

    const timer = setTimeout(async () => {
      try {
        const { error } = await supabase
          .from("tbscadbilanci" as any)
          .update({ note: value || null })
          .eq("id", scadenzaId);

        if (error) throw error;

        setScadenze((prev) =>
          prev.map((s) => (s.id === scadenzaId ? { ...s, note: value } : s))
        );
      } catch (error) {
        console.error("Errore salvataggio nota:", error);
        toast({
          title: "Errore",
          description: "Impossibile salvare la nota",
          variant: "destructive",
        });
      }
    }, 1000);

    setNoteTimers((prev) => ({ ...prev, [scadenzaId]: timer }));
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Sei sicuro di voler eliminare questo record?")) return;

    try {
      const { error } = await supabase
        .from("tbscadbilanci" as any)
        .delete()
        .eq("id", id);

      if (error) throw error;

      toast({
        title: "Successo",
        description: "Record eliminato",
      });

      await loadData();
    } catch (error) {
      console.error("Errore eliminazione:", error);
      toast({
        title: "Errore",
        description: "Impossibile eliminare il record",
        variant: "destructive",
      });
    }
  };

  const filteredScadenze = scadenze.filter((s) => {
    const matchSearch = (s.nominativo || "")
      .toLowerCase()
      .includes(searchQuery.toLowerCase());

    const matchOperatore =
      filterOperatore === "__all__" ||
      s.utente_operatore_id === filterOperatore;

    const matchConferma =
      filterConferma === "__all__" ||
      (filterConferma === "true" ? s.conferma_riga : !s.conferma_riga);

    return matchSearch && matchOperatore && matchConferma;
  });

  const getUtenteNome = (utenteId: string | null): string => {
    if (!utenteId) return "-";
    const utente = utenti.find((u) => u.id === utenteId);
    return utente ? `${utente.nome} ${utente.cognome}` : "-";
  };

 const handlePrintOperatore = () => {
  if (filterOperatore === "__all__") return;

  const operatoreNome = getUtenteNome(filterOperatore);

  const righeHtml = filteredScadenze
    .map(
      (scadenza, index) => `
        <tr>
          <td>${index + 1}</td>
          <td>${scadenza.nominativo ?? ""}</td>
          <td style="text-align:center; font-weight:700;">${
            scadenza.conferma_riga ? "✓" : "X"
          }</td>
          <td>${formatFromISODate(scadenza.data_approvazione)}</td>
          <td>${formatFromISODate(scadenza.data_scad_pres)}</td>
          <td>${formatFromISODate(scadenza.data_invio)}</td>
        </tr>
      `
    )
    .join("");

   

  const printWindow = window.open("", "_blank", "width=1000,height=700");
  if (!printWindow) return;

  printWindow.document.write(`
    <html>
      <head>
        <title>Stampa Scadenzario Bilanci</title>
        <style>
          body {
            font-family: Arial, sans-serif;
            padding: 18px;
            color: #111;
            font-size: 11px;
          }
          h1 {
            font-size: 18px;
            margin-bottom: 4px;
          }
          .meta {
            margin-bottom: 12px;
            color: #444;
            font-size: 12px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 11px;
            table-layout: fixed;
          }
          th, td {
            border: 1px solid #999;
            padding: 6px;
            text-align: left;
            vertical-align: top;
            word-wrap: break-word;
          }
          th {
            background: #f3f4f6;
          }
          .count {
            margin-bottom: 10px;
            font-weight: bold;
            font-size: 12px;
          }
          .col-num {
            width: 40px;
            text-align: center;
          }
          .col-nominativo {
            width: 42%;
          }
          .col-conferma {
            width: 70px;
            text-align: center;
          }
          .col-data {
            width: 15%;
          }
          @media print {
            body {
              padding: 0;
            }
          }
        </style>
      </head>
      <body>
        <h1>Scadenzario Bilanci</h1>
        <div class="meta">Anno consultazione: ${annoConsultazione}</div>
        <div class="meta">Operatore: ${operatoreNome}</div>
        <div class="count">Totale record stampati: ${filteredScadenze.length}</div>

        <table>
          <thead>
            <tr>
              <th class="col-num">#</th>
              <th class="col-nominativo">Nominativo</th>
              <th class="col-conferma">Conf.</th>
              <th class="col-data">Data approvazione</th>
              <th class="col-data">Data scadenza</th>
              <th class="col-data">Data invio</th>
            </tr>
          </thead>
          <tbody>
            ${
              righeHtml ||
              `<tr><td colspan="6">Nessun record trovato</td></tr>`
            }
          </tbody>
        </table>
      </body>
    </html>
  `);

  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
  printWindow.close();
};

  const handleExportExcelOperatore = async () => {
  if (filterOperatore === "__all__") return;

  const operatoreNome = getUtenteNome(filterOperatore);

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Bilanci");

  worksheet.columns = [
    { header: "#", key: "num", width: 6 },
    { header: "Nominativo", key: "nominativo", width: 45 },
    { header: "Operatore", key: "operatore", width: 25 },
    { header: "Tipo bilancio", key: "tipo_bilancio", width: 16 },
    { header: "Confermato", key: "confermato", width: 14 },
    { header: "Data approvazione", key: "data_approvazione", width: 18 },
    { header: "Data scadenza", key: "data_scadenza", width: 18 },
    { header: "Data invio", key: "data_invio", width: 18 },
    { header: "Consorzio", key: "consorzio", width: 12 },
    { header: "Bilancio def", key: "bilancio_def", width: 14 },
    { header: "Verbale def", key: "verbale_def", width: 14 },
    { header: "Rel. gestione", key: "rel_gestione", width: 14 },
    { header: "Rel. Sindaci", key: "rel_sindaci", width: 14 },
    { header: "Rel. Revisore", key: "rel_revisore", width: 14 },
    { header: "Approvato", key: "approvato", width: 12 },
    { header: "Inviato", key: "inviato", width: 12 },
    { header: "Ricevuta", key: "ricevuta", width: 12 },
    { header: "Note", key: "note", width: 50 },
  ];

  filteredScadenze.forEach((s, index) => {
    worksheet.addRow({
      num: index + 1,
      nominativo: s.nominativo || "",
      operatore: operatoreNome,
      tipo_bilancio: s.tipo_bilancio || "ordinario",
      confermato: s.conferma_riga ? "SI" : "NO",
      data_approvazione: formatFromISODate(s.data_approvazione),
      data_scadenza: formatFromISODate(s.data_scad_pres),
      data_invio: formatFromISODate(s.data_invio),
      consorzio: s.consorzio ? "SI" : "NO",
      bilancio_def: s.bilancio_def ? "SI" : "NO",
      verbale_def: s.verbale_app ? "SI" : "NO",
      rel_gestione: s.relazione_gest || "NO",
      rel_sindaci: s.relazione_sindaci || "NO",
      rel_revisore: s.relazione_revisore || "NO",
      approvato: s.bil_approvato ? "SI" : "NO",
      inviato: s.invio_bil ? "SI" : "NO",
      ricevuta: s.ricevuta ? "SI" : "NO",
      note: s.note || "",
    });
  });

  worksheet.getRow(1).font = { bold: true };
  worksheet.getRow(1).alignment = { vertical: "middle", horizontal: "center" };

  worksheet.eachRow((row) => {
    row.eachCell((cell) => {
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
      cell.alignment = { vertical: "top", wrapText: true };
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `scadenzario_bilanci_${operatoreNome.replace(/\s+/g, "_")}_${annoConsultazione}.xlsx`;
  link.click();

  window.URL.revokeObjectURL(url);
};
  
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="text-center">
          <div className="inline-block h-12 w-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="text-gray-600">Caricamento...</p>
        </div>
      </div>
    );
  }

  const dateInputClass = (_value?: string | null, locked: boolean = false) =>
    ["w-full", locked ? "bg-gray-100 cursor-not-allowed" : ""]
      .filter(Boolean)
      .join(" ");

  const anni = anniDisponibili;

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-hidden bg-slate-200/70 px-3 pb-3 pt-2">
      <div className="flex shrink-0 items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">
            Scadenzario Bilanci
          </h1>
          <p className="text-gray-500 mt-1">
            Gestione bilanci annuali e documentazione contabile
          </p>
        </div>
{filterOperatore !== "__all__" && (
  <div className="flex gap-2">
    <Button
      type="button"
      onClick={handleExportExcelOperatore}
      className="bg-green-600 text-white hover:bg-green-700"
    >
      <FileSpreadsheet className="h-4 w-4 mr-2" />
      Esporta Excel
    </Button>

    <Button
      type="button"
      onClick={handlePrintOperatore}
      className="bg-black text-white hover:bg-zinc-800"
    >
      <Printer className="h-4 w-4 mr-2" />
      Stampa elenco operatore
    </Button>
  </div>
)}
      </div>

      <div className="grid shrink-0 grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="border border-sky-200 bg-slate-50 shadow-sm">
          <CardContent className="pt-5">
            <div className="text-sm text-gray-600 mb-1">Totale Bilanci</div>
            <div className="text-3xl font-bold text-gray-900">
              {stats.totale}
            </div>
          </CardContent>
        </Card>
        <Card className="border border-sky-200 bg-slate-50 shadow-sm">
          <CardContent className="pt-5">
            <div className="text-sm text-gray-600 mb-1">Confermate</div>
            <div className="text-3xl font-bold text-green-600">
              {stats.confermate}
            </div>
          </CardContent>
        </Card>
        <Card className="border border-sky-200 bg-slate-50 shadow-sm">
          <CardContent className="pt-5">
            <div className="text-sm text-gray-600 mb-1">Non Confermate</div>
            <div className="text-3xl font-bold text-orange-600">
              {stats.nonConfermate}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="shrink-0 border border-sky-200 bg-slate-50 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle>Filtri e Ricerca</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="text-sm font-medium mb-2 block">
                Cerca Nominativo
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                <Input
                  placeholder="Cerca..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-9 border-slate-300 bg-white pl-10"
                />
              </div>
            </div>

            <div>
              <label className="text-sm font-medium mb-2 block">
                Utente Operatore
              </label>
              <Select value={filterOperatore} onValueChange={setFilterOperatore}>
                <SelectTrigger className="h-9 border-slate-300 bg-white">
                  <SelectValue placeholder="Tutti" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Tutti</SelectItem>
                  {utenti.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.nome} {u.cognome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-sm font-medium mb-2 block">
                Stato Conferma
              </label>
              <Select value={filterConferma} onValueChange={setFilterConferma}>
                <SelectTrigger className="h-9 border-slate-300 bg-white">
                  <SelectValue placeholder="Tutti" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Tutti</SelectItem>
                  <SelectItem value="true">Confermate</SelectItem>
                  <SelectItem value="false">Non Confermate</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-sm font-medium mb-2 block">
                Anno consultazione
              </label>
             <Select
  value={annoConsultazione.toString()}
  onValueChange={(value) => setAnnoConsultazione(parseInt(value))}
>
  <SelectTrigger className="h-9 border-slate-300 bg-white">
    <SelectValue placeholder="Seleziona anno" />
  </SelectTrigger>
  <SelectContent>
    {anni.map((anno) => (
      <SelectItem key={anno} value={anno.toString()}>
        {anno}
      </SelectItem>
    ))}
  </SelectContent>
</Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden border border-sky-200 bg-slate-50 shadow-sm">
        <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
          <div className="h-full w-full overflow-auto">
            <table className="w-full caption-bottom text-sm">
              <thead className="sticky top-0 z-30 bg-slate-600 text-white shadow-sm [&_tr]:border-b [&_tr]:border-slate-500">
                <tr className="border-b border-slate-600">
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 sticky-col-header min-w-[200px]">
                    Nominativo
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 min-w-[180px]">
                    Operatore
                  </th>
                  <th className="h-9 px-2 text-center align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 min-w-[135px]">
                    Tipo bilancio
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 text-center min-w-[120px]">
                    Consorzio
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 text-center min-w-[120px]">
                    Bilancio def
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 text-center min-w-[120px]">
                    Verbale def
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 text-center min-w-[120px]">
                    Rel. gestione
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 text-center min-w-[120px]">
                    Rel. Sindaci
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 text-center min-w-[120px]">
                    Rel. Revisore
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 min-w-[150px]">
                    Data approvazione
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 min-w-[150px]">
                    Data scadenza
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 text-center min-w-[120px]">
                    Approvato
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 text-center min-w-[120px]">
                    Inviato
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 min-w-[150px]">
                    Data invio
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 text-center min-w-[120px]">
                    Ricevuta
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 min-w-[300px]">
                    Note
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 min-w-[120px] text-center">
                    Conferma
                  </th>
                  <th className="h-9 px-2 text-left align-middle font-semibold text-slate-50 border-r border-slate-500 bg-slate-600 min-w-[100px] text-center">
                    Azioni
                  </th>
                </tr>
              </thead>

              <tbody className="[&_tr:last-child]:border-0">
                {filteredScadenze.length === 0 ? (
                  <tr className="border-b border-slate-600 transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted">
                    <td
                      colSpan={18}
                      className="px-2 py-1 align-middle text-center py-8 text-gray-500"
                    >
                      Nessun record trovato
                    </td>
                  </tr>
                ) : (
                  filteredScadenze.map((scadenza) => (
                    <tr
                      key={scadenza.id}
                      className={[
                        "border-b border-slate-600 transition-colors",
                        scadenza.conferma_riga
                          ? "bg-blue-100 hover:bg-blue-100"
                          : "bg-white hover:bg-white",
                      ].join(" ")}
                    >
                      <td
                        className={[
                          "px-2 py-1 align-middle sticky-col-cell border-r-2 border-gray-300 font-medium min-w-[300px]",
                          scadenza.conferma_riga ? "!bg-blue-100" : "!bg-white",
                        ].join(" ")}
                      >
                        {scadenza.nominativo}
                      </td>

                      <td className="px-2 py-1 align-middle min-w-[180px]">
                        {getUtenteNome(scadenza.utente_operatore_id)}
                      </td>

                      <td className="px-2 py-1 align-middle text-center min-w-[135px]">
                        <select
                          value={scadenza.tipo_bilancio || "ordinario"}
                          onChange={(e) =>
                            void handleTipoBilancioChange(
                              scadenza,
                              e.target.value as "micro" | "abbreviato" | "ordinario"
                            )
                          }
                          className="h-8 w-[110px] rounded-md border border-slate-300 bg-white px-2 text-center text-xs font-semibold text-slate-700"
                        >
                          <option value="micro">Micro</option>
                          <option value="abbreviato">Abbreviato</option>
                          <option value="ordinario">Ordinario</option>
                        </select>
                      </td>

                      <td className="px-2 py-1 align-middle text-center min-w-[120px]">
                        <select
                          value={scadenza.consorzio ? "SI" : "NO"}
                          onChange={(e) => {
                            const nextValue = e.target.value === "SI";
                            if (nextValue !== Boolean(scadenza.consorzio)) {
                              handleToggleField(scadenza.id, "consorzio", scadenza.consorzio);
                            }
                          }}
                          className="h-8 w-[70px] rounded-md border border-slate-300 bg-white px-2 text-center text-xs font-semibold text-slate-700"
                        >
                          <option value="NO">NO</option>
                          <option value="SI">SI</option>
                        </select>
                      </td>

                      <td className="px-2 py-1 align-middle text-center min-w-[120px]">
                        <select
                          value={scadenza.bilancio_def ? "SI" : "NO"}
                          onChange={(e) => {
                            const nextValue = e.target.value === "SI";
                            if (nextValue !== Boolean(scadenza.bilancio_def)) {
                              handleToggleField(scadenza.id, "bilancio_def", scadenza.bilancio_def);
                            }
                          }}
                          className="h-8 w-[70px] rounded-md border border-slate-300 bg-white px-2 text-center text-xs font-semibold text-slate-700"
                        >
                          <option value="NO">NO</option>
                          <option value="SI">SI</option>
                        </select>
                      </td>

                      <td className="px-2 py-1 align-middle text-center min-w-[120px]">
                        <select
                          value={scadenza.verbale_app ? "SI" : "NO"}
                          onChange={(e) => {
                            const nextValue = e.target.value === "SI";
                            if (nextValue !== Boolean(scadenza.verbale_app)) {
                              handleToggleField(scadenza.id, "verbale_app", scadenza.verbale_app);
                            }
                          }}
                          className="h-8 w-[70px] rounded-md border border-slate-300 bg-white px-2 text-center text-xs font-semibold text-slate-700"
                        >
                          <option value="NO">NO</option>
                          <option value="SI">SI</option>
                        </select>
                      </td>

                      <td className="px-2 py-1 align-middle text-center min-w-[120px]">
                        <select
                          disabled={scadenza.tipo_bilancio === "micro"}
                          value={
                            scadenza.tipo_bilancio === "micro"
                              ? "NP"
                              : scadenza.relazione_gest || "NO"
                          }
                          onChange={(e) =>
                            void handleRelazioneChange(
                              scadenza.id,
                              "relazione_gest",
                              e.target.value as "SI" | "NO" | "NP"
                            )
                          }
                          className="h-8 w-[70px] rounded-md border border-slate-300 bg-white px-2 text-center text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
                        >
                          <option value="NO">NO</option>
                          <option value="SI">SI</option>
                          <option value="NP">NP</option>
                        </select>
                      </td>

                      <td className="px-2 py-1 align-middle text-center min-w-[120px]">
                        <select
                          disabled={scadenza.tipo_bilancio === "micro"}
                          value={
                            scadenza.tipo_bilancio === "micro"
                              ? "NP"
                              : scadenza.relazione_sindaci || "NO"
                          }
                          onChange={(e) =>
                            void handleRelazioneChange(
                              scadenza.id,
                              "relazione_sindaci",
                              e.target.value as "SI" | "NO" | "NP"
                            )
                          }
                          className="h-8 w-[70px] rounded-md border border-slate-300 bg-white px-2 text-center text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
                        >
                          <option value="NO">NO</option>
                          <option value="SI">SI</option>
                          <option value="NP">NP</option>
                        </select>
                      </td>

                      <td className="px-2 py-1 align-middle text-center min-w-[120px]">
                        <select
                          disabled={scadenza.tipo_bilancio === "micro"}
                          value={
                            scadenza.tipo_bilancio === "micro"
                              ? "NP"
                              : scadenza.relazione_revisore || "NO"
                          }
                          onChange={(e) =>
                            void handleRelazioneChange(
                              scadenza.id,
                              "relazione_revisore",
                              e.target.value as "SI" | "NO" | "NP"
                            )
                          }
                          className="h-8 w-[70px] rounded-md border border-slate-300 bg-white px-2 text-center text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
                        >
                          <option value="NO">NO</option>
                          <option value="SI">SI</option>
                          <option value="NP">NP</option>
                        </select>
                      </td>

                      <td className="px-2 py-1 align-middle min-w-[150px]">
                        <Input
                          type="text"
                          value={dataApprovazioneInputs[scadenza.id] ?? ""}
                          maxLength={10}
                          onChange={(e) => {
                            const formatted = formatDateInput(e.target.value);
                            setDataApprovazioneInputs((prev) => ({
                              ...prev,
                              [scadenza.id]: formatted,
                            }));
                          }}
                          onBlur={() =>
                            handleUpdateField(
                              scadenza.id,
                              "data_approvazione",
                              dataApprovazioneInputs[scadenza.id] ?? ""
                            )
                          }
                          placeholder="DD/MM/YYYY"
                          inputMode="numeric"
                          className={`${dateInputClass(scadenza.data_approvazione)} h-8 border-slate-300 bg-white text-xs`}
                        />
                      </td>

                      <td className="px-2 py-1 align-middle min-w-[150px]">
                        <Input
                          type="text"
                          value={formatFromISODate(scadenza.data_scad_pres)}
                          readOnly
                          placeholder="DD/MM/YYYY"
                          inputMode="numeric"
                          className={`${dateInputClass(
                            scadenza.data_scad_pres,
                            true
                          )} h-8 border-slate-300 text-xs`}
                        />
                      </td>

                      <td className="px-2 py-1 align-middle text-center min-w-[120px]">
                        <select
                          value={scadenza.bil_approvato ? "SI" : "NO"}
                          onChange={(e) => {
                            const nextValue = e.target.value === "SI";
                            if (nextValue !== Boolean(scadenza.bil_approvato)) {
                              handleToggleField(scadenza.id, "bil_approvato", scadenza.bil_approvato);
                            }
                          }}
                          className="h-8 w-[70px] rounded-md border border-slate-300 bg-white px-2 text-center text-xs font-semibold text-slate-700"
                        >
                          <option value="NO">NO</option>
                          <option value="SI">SI</option>
                        </select>
                      </td>

                      <td className="px-2 py-1 align-middle text-center min-w-[120px]">
                        <select
                          value={scadenza.invio_bil ? "SI" : "NO"}
                          onChange={(e) => {
                            const nextValue = e.target.value === "SI";
                            if (nextValue !== Boolean(scadenza.invio_bil)) {
                              handleToggleField(scadenza.id, "invio_bil", scadenza.invio_bil);
                            }
                          }}
                          className="h-8 w-[70px] rounded-md border border-slate-300 bg-white px-2 text-center text-xs font-semibold text-slate-700"
                        >
                          <option value="NO">NO</option>
                          <option value="SI">SI</option>
                        </select>
                      </td>

                      <td className="px-2 py-1 align-middle min-w-[150px]">
                        <Input
                          type="text"
                          value={dataInvioInputs[scadenza.id] ?? ""}
                          maxLength={10}
                          onChange={(e) => {
                            const formatted = formatDateInput(e.target.value);
                            setDataInvioInputs((prev) => ({
                              ...prev,
                              [scadenza.id]: formatted,
                            }));
                          }}
                          onBlur={() =>
                            handleUpdateField(
                              scadenza.id,
                              "data_invio",
                              dataInvioInputs[scadenza.id] ?? ""
                            )
                          }
                          placeholder="DD/MM/YYYY"
                          inputMode="numeric"
                          className={`${dateInputClass(scadenza.data_invio)} h-8 border-slate-300 bg-white text-xs`}
                        />
                      </td>

                      <td className="px-2 py-1 align-middle text-center min-w-[120px]">
                        <select
                          value={scadenza.ricevuta ? "SI" : "NO"}
                          onChange={(e) => {
                            const nextValue = e.target.value === "SI";
                            if (nextValue !== Boolean(scadenza.ricevuta)) {
                              handleToggleField(scadenza.id, "ricevuta", scadenza.ricevuta);
                            }
                          }}
                          className="h-8 w-[70px] rounded-md border border-slate-300 bg-white px-2 text-center text-xs font-semibold text-slate-700"
                        >
                          <option value="NO">NO</option>
                          <option value="SI">SI</option>
                        </select>
                      </td>

                      <td className="px-2 py-1 align-middle min-w-[300px]">
                        <Textarea
                          value={localNotes[scadenza.id] ?? scadenza.note ?? ""}
                          onChange={(e) =>
                            handleNoteChange(scadenza.id, e.target.value)
                          }
                          placeholder="Aggiungi note..."
                          rows={1}
                          className="h-8 min-h-8 resize-none border-slate-300 bg-white py-1.5"
                        />
                      </td>

                      <td className="px-2 py-1 align-middle text-center min-w-[120px]">
                        <select
                          value={scadenza.conferma_riga ? "SI" : "NO"}
                          onChange={(e) => {
                            const nextValue = e.target.value === "SI";
                            if (nextValue !== Boolean(scadenza.conferma_riga)) {
                              handleToggleField(scadenza.id, "conferma_riga", scadenza.conferma_riga);
                            }
                          }}
                          className="h-8 w-[70px] rounded-md border border-slate-300 bg-white px-2 text-center text-xs font-semibold text-slate-700"
                        >
                          <option value="NO">NO</option>
                          <option value="SI">SI</option>
                        </select>
                      </td>

                      <td className="px-2 py-1 align-middle text-center min-w-[100px]">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(scadenza.id)}
                          className="text-red-600 hover:text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
