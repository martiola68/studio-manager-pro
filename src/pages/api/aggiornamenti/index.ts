import type { NextApiRequest, NextApiResponse } from "next";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { CATEGORIE, MODULI, SETTORI, type Bozza, type Settore } from "@/lib/aggiornamenti";

const A = "tbaggiornamenti_software";
const D = "tbaggiornamenti_destinatari";
const M = "tbaggiornamenti_settori";
const VERSION = /^[0-9a-f]{40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
function requireId(value: unknown): string {
  if (typeof value !== "string" || !UUID.test(value)) throw new ApiError(400, "Identificativo non valido");
  return value;
}
function sectors(value: unknown): Settore[] {
  if (!Array.isArray(value) || !value.length || value.some(s => s !== "Tutti" && !SETTORI.includes(s))) {
    throw new ApiError(400, "Selezionare almeno un settore valido");
  }
  return value.includes("Tutti") ? ["Tutti"] : [...new Set(value)] as Settore[];
}
function moduleId(value: unknown): string {
  if (typeof value !== "string" || !MODULI.some(m => m.id === value)) throw new ApiError(400, "Modulo non valido");
  return value;
}
function draft(b: any): Bozza {
  const title = typeof b.titolo === "string" ? b.titolo.trim() : "";
  const description = typeof b.descrizione === "string" ? b.descrizione.trim() : "";
  if (!title || title.length > 180 || !description || description.length > 12000) {
    throw new ApiError(400, "Titolo e descrizione obbligatori (massimo 180 e 12.000 caratteri)");
  }
  if (!CATEGORIE.includes(b.categoria)) throw new ApiError(400, "Categoria non valida");
  if (typeof b.email !== "boolean" || typeof b.notifica !== "boolean" || (!b.email && !b.notifica)) {
    throw new ApiError(400, "Selezionare almeno un canale");
  }
  const version = typeof b.versione_richiesta === "string" ? b.versione_richiesta.trim().toLowerCase() : "";
  if (version && !VERSION.test(version)) throw new ApiError(400, "Inserire lo SHA GitHub completo (40 caratteri)");
  return { titolo: title, descrizione: description, modulo: moduleId(b.modulo), categoria: b.categoria,
    settori: sectors(b.settori), email: b.email, notifica: b.notifica, versione_richiesta: version || null };
}
function release() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA || "";
  const production = process.env.VERCEL_ENV === "production" && VERSION.test(sha);
  const host = process.env.VERCEL_URL || "";
  return { production, sha: VERSION.test(sha) ? sha : null,
    url: production && /^[a-z0-9.-]+\.vercel\.app$/i.test(host) ? "https://" + host : null };
}
function dbError(error: { message: string; code?: string } | null) {
  if (!error) return;
  if (["42P01", "PGRST205", "PGRST202", "42883"].includes(error.code || "")) {
    throw new ApiError(503, "Centro aggiornamenti non ancora attivato: eseguire la migrazione Supabase dedicata");
  }
  console.error("[centro-aggiornamenti]", error.code, error.message);
  throw new ApiError(500, "Errore durante l'accesso al registro aggiornamenti");
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Metodo non consentito" });
  }
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !secret) throw new ApiError(503, "Configurazione Supabase non disponibile");
    const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) throw new ApiError(401, "Sessione non disponibile");
    const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user }, error: authError } = await db.auth.getUser(token);
    if (authError || !user) throw new ApiError(401, "Sessione non valida");
    const { data: linkedProfile, error: profileError } = await db.from("tbutenti")
      .select("id,studio_id,tipo_utente,attivo").eq("user_id", user.id).maybeSingle();
    dbError(profileError);
    let profile = linkedProfile;
    // Compatibilità con gli utenti legacy non ancora collegati a user_id.
    // L'indirizzo deve provenire da una sessione Supabase con email verificata.
    if (!profile && user.email && user.email_confirmed_at) {
      const legacy = await db.from("tbutenti").select("id,studio_id,tipo_utente,attivo")
        .eq("email", user.email).is("user_id", null).maybeSingle();
      dbError(legacy.error);
      profile = legacy.data;
    }
    if (!profile?.studio_id || profile.attivo !== true) throw new ApiError(403, "Utente non abilitato");
    const studio = String(profile.studio_id);
    const uid = String(profile.id);
    const isAdmin = profile.tipo_utente === "Admin";
    const adminOnly = () => { if (!isAdmin) throw new ApiError(403, "Funzione riservata agli amministratori"); };
    const productionOnly = () => {
      const current = release();
      if (!current.production || !current.sha) throw new ApiError(409, "Pubblicazione e invio consentiti solo dalla versione Vercel in produzione");
      return { sha: current.sha, url: current.url };
    };

    if (req.method === "GET") {
      const view = req.query.view || "inbox";
      if (view === "count") {
        const { count, error } = await db.from(D).select("id", { count: "exact", head: true })
          .eq("studio_id", studio).eq("utente_id", uid).eq("notifica", true).is("letto_il", null);
        dbError(error);
        return res.status(200).json({ count: count || 0 });
      }
      if (view === "inbox") {
        const { data, error } = await db.from(D)
          .select("id,letto_il,aggiornamento:tbaggiornamenti_software!inner(id,titolo,modulo,categoria,descrizione,versione,pubblicato_il)")
          .eq("studio_id", studio).eq("utente_id", uid).eq("notifica", true)
          .eq("aggiornamento.studio_id", studio).eq("aggiornamento.stato", "pubblicato");
        dbError(error);
        return res.status(200).json({ avvisi: data || [], isAdmin });
      }
      if (view !== "admin") throw new ApiError(400, "Vista non valida");
      adminOnly();
      const [users, items, maps] = await Promise.all([
        db.from("tbutenti").select("id,nome,cognome,email,settore").eq("studio_id", studio).eq("attivo", true).order("cognome"),
        db.from(A).select("*,destinatari:tbaggiornamenti_destinatari(*)").eq("studio_id", studio).order("created_at", { ascending: false }),
        db.from(M).select("modulo,settori").eq("studio_id", studio),
      ]);
      dbError(users.error); dbError(items.error); dbError(maps.error);
      return res.status(200).json({ operatori: users.data || [], aggiornamenti: items.data || [], mappings: maps.data || [], release: release() });
    }

    const b = req.body;
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new ApiError(400, "Richiesta non valida");
    if (b.action === "read") {
      const { error } = await db.from(D).update({ letto_il: new Date().toISOString() })
        .eq("id", requireId(b.id)).eq("studio_id", studio).eq("utente_id", uid).eq("notifica", true).is("letto_il", null);
      dbError(error);
      return res.status(200).json({ ok: true });
    }
    adminOnly();
    if (b.action === "mapping") {
      const { error } = await db.from(M).upsert({ studio_id: studio, modulo: moduleId(b.modulo), settori: sectors(b.settori) }, { onConflict: "studio_id,modulo" });
      dbError(error);
      return res.status(200).json({ ok: true });
    }
    if (b.action === "save") {
      const values = { ...draft(b.bozza || {}), updated_at: new Date().toISOString() };
      const result = b.id
        ? await db.from(A).update(values).eq("id", requireId(b.id)).eq("studio_id", studio).eq("stato", "bozza")
            .eq("updated_at", String(b.updated_at || "")).select("*").maybeSingle()
        : await db.from(A).insert({ ...values, studio_id: studio, autore_id: uid }).select("*").single();
      dbError(result.error);
      if (!result.data) throw new ApiError(409, "Bozza già modificata o pubblicata: ricaricare il registro");
      return res.status(200).json({ aggiornamento: result.data });
    }
    if (b.action === "delete") {
      const { error } = await db.from(A).delete().eq("id", requireId(b.id)).eq("studio_id", studio).eq("stato", "bozza")
        .eq("updated_at", String(b.updated_at || ""));
      dbError(error);
      return res.status(200).json({ ok: true });
    }
    if (b.action === "publish") {
      const current = productionOnly();
      if (b.conferma !== true) throw new ApiError(400, "Conferma pubblicazione obbligatoria");
      if (!Array.isArray(b.destinatari) || !b.destinatari.length) throw new ApiError(400, "Nessun destinatario selezionato");
      const id = requireId(b.id);
      const { data, error } = await db.rpc("smp_pubblica_aggiornamento", {
        p_id: id, p_studio: studio, p_admin: uid, p_versione: current.sha,
        p_deployment_url: current.url, p_destinatari: b.destinatari.map(requireId), p_updated_at: String(b.updated_at || ""),
      });
      if (error?.code === "P0001") throw new ApiError(409, error.message);
      dbError(error);
      const { data: recipients, error: recError } = await db.from(D).select("*")
        .eq("studio_id", studio).eq("aggiornamento_id", id).eq("stato_email", "in_attesa");
      dbError(recError);
      return res.status(200).json({ count: data, pending: recipients || [] });
    }
    if (b.action === "retry-email") {
      productionOnly();
      if (b.conferma !== true) throw new ApiError(400, "Confermare la verifica della posta inviata");
      const { data, error } = await db.from(D).update({ stato_email: "in_attesa" })
        .eq("id", requireId(b.id)).eq("studio_id", studio).eq("stato_email", "errore")
        .select("*").maybeSingle();
      dbError(error);
      if (!data) throw new ApiError(409, "Email non disponibile per un nuovo tentativo");
      return res.status(200).json({ destinatario: data });
    }
    if (b.action === "claim-email") {
      productionOnly();
      const id = requireId(b.id);
      const { data: entry, error } = await db.from(D)
        .select("*,aggiornamento:tbaggiornamenti_software!inner(titolo,descrizione,modulo,categoria,versione,stato,studio_id,email,notifica)")
        .eq("id", id).eq("studio_id", studio).eq("stato_email", "in_attesa")
        .eq("aggiornamento.studio_id", studio).eq("aggiornamento.stato", "pubblicato").eq("aggiornamento.email", true).maybeSingle();
      dbError(error);
      if (!entry || !entry.utente_id) return res.status(200).json({ claimed: false });
      const { data: target, error: targetError } = await db.from("tbutenti").select("id,email")
        .eq("studio_id", studio).eq("id", entry.utente_id).eq("attivo", true).maybeSingle();
      dbError(targetError);
      if (!target || target.email !== entry.email) {
        const { error: updateError } = await db.from(D).update({ stato_email: "errore", errore_email: "Operatore non più attivo o indirizzo modificato; invio annullato" })
          .eq("id", id).eq("studio_id", studio).eq("stato_email", "in_attesa");
        dbError(updateError);
        return res.status(200).json({ claimed: false });
      }
      const attempt = randomUUID();
      const { data: claimed, error: claimError } = await db.from(D)
        .update({ stato_email: "in_corso", tentativo_id: attempt, mittente_id: uid, email_iniziata_il: new Date().toISOString() })
        .eq("id", id).eq("studio_id", studio).eq("stato_email", "in_attesa").select("id").maybeSingle();
      dbError(claimError);
      return res.status(200).json(claimed ? { claimed: true, attempt, utente_id: entry.utente_id, aggiornamento: entry.aggiornamento } : { claimed: false });
    }
    if (b.action === "finish-email") {
      productionOnly();
      if (typeof b.success !== "boolean") throw new ApiError(400, "Esito non valido");
      const { data, error } = await db.from(D).update({
        stato_email: b.success ? "inviata" : "errore",
        email_inviata_il: b.success ? new Date().toISOString() : null,
        errore_email: b.success ? null : String(b.error || "Invio non riuscito").slice(0, 1000),
      }).eq("id", requireId(b.id)).eq("studio_id", studio).eq("stato_email", "in_corso")
        .eq("tentativo_id", requireId(b.attempt)).eq("mittente_id", uid).select("id").maybeSingle();
      dbError(error);
      if (!data) throw new ApiError(409, "Tentativo non disponibile");
      return res.status(200).json({ ok: true });
    }
    throw new ApiError(400, "Azione non valida");
  } catch (error) {
    if (error instanceof ApiError) return res.status(error.status).json({ error: error.message });
    console.error("[centro-aggiornamenti]", error);
    return res.status(500).json({ error: "Impossibile completare l'operazione" });
  }
}
