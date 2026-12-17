export const SETTORI = ["Fiscale", "Lavoro", "Consulenza"] as const;
export type Settore = typeof SETTORI[number] | "Tutti";
export const CATEGORIE = ["Nuova funzionalità", "Miglioramento operativo", "Correzione"] as const;
export type Categoria = typeof CATEGORIE[number];
export const MODULI: { id: string; label: string; settori: Settore[] }[] = [
  { id: "lipe", label: "Liquidazioni IVA - LIPE", settori: ["Fiscale"] },
  { id: "fiscali", label: "Scadenzari fiscali", settori: ["Fiscale", "Consulenza"] },
  { id: "bilanci", label: "Bilanci e controllo di gestione", settori: ["Fiscale", "Consulenza"] },
  { id: "payroll", label: "Payroll e lavoro", settori: ["Lavoro"] },
  { id: "aml", label: "Antiriciclaggio (AML)", settori: ["Tutti"] },
  { id: "anagrafiche", label: "Anagrafiche", settori: ["Tutti"] },
  { id: "generale", label: "Funzioni generali", settori: ["Tutti"] },
  { id: "cespiti", label: "AmmortaPro", settori: ["Fiscale", "Consulenza"] },
  { id: "revisione", label: "Revisione e controllo", settori: ["Fiscale", "Consulenza"] },
  { id: "contenzioso", label: "Contenzioso", settori: ["Fiscale", "Consulenza"] },
  { id: "pratiche", label: "Pratiche", settori: ["Tutti"] },
];
export const moduloLabel = (id: string) => MODULI.find(m => m.id === id)?.label || id;
export type Operatore = { id: string; nome: string; cognome: string; email: string | null; settore: string | null };
export type Bozza = {
  titolo: string; modulo: string; categoria: Categoria; descrizione: string;
  settori: Settore[]; email: boolean; notifica: boolean; versione_richiesta: string | null;
};
export type Destinatario = {
  id: string; utente_id: string | null; nominativo: string; email: string | null;
  settore: string | null; notifica: boolean; letto_il: string | null;
  stato_email: "non_prevista" | "in_attesa" | "in_corso" | "inviata" | "errore";
  errore_email: string | null; email_inviata_il: string | null;
};
export type Aggiornamento = Bozza & {
  id: string; stato: "bozza" | "pubblicato"; versione: string | null;
  deployment_url: string | null; created_at: string; updated_at: string; pubblicato_il: string | null;
  destinatari?: Destinatario[];
};
export type Avviso = { id: string; letto_il: string | null; aggiornamento: Pick<Aggiornamento, "id" | "titolo" | "modulo" | "categoria" | "descrizione" | "versione" | "pubblicato_il"> };
export const destinatariPerSettori = (operatori: Operatore[], settori: Settore[]) =>
  operatori.filter(u => settori.includes("Tutti") || settori.some(s => s.toLowerCase() === (u.settore || "").trim().toLowerCase()));
export const BOZZA_LIPE: Bozza = {
  titolo: "Aggiornamento dello scadenzario IVA - LIPE",
  modulo: "lipe", categoria: "Miglioramento operativo",
  descrizione: "Gentili operatori,\n\nè stato aggiornato lo scadenzario IVA - LIPE per semplificare la gestione dell'acconto IVA.\n\nIl campo Acconto consente di selezionare il metodo Storico, Previsionale, Effettivo oppure Non dovuto. Il colore grigio identifica l'acconto non dovuto; l'arancione quello da comunicare e il verde quello già comunicato.\n\nPer le posizioni con acconto dovuto è disponibile, nella colonna Azioni, l'icona della busta per predisporre l'email al cliente direttamente dallo scadenzario. Il testo propone la spiegazione coerente con il metodo di calcolo selezionato e la scadenza ordinaria di dicembre. È possibile controllare e modificare il testo; prima di procedere all'invio occorre allegare il modello F24.\n\nVi invitiamo a utilizzare le nuove funzioni per la gestione delle comunicazioni relative agli acconti IVA.",
  settori: ["Fiscale"], email: true, notifica: true, versione_richiesta: null,
};
