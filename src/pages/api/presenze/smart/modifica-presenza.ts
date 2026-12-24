import type { NextApiRequest, NextApiResponse } from "next";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Metodo non consentito" });
  }

  try {
    // Il ruolo viene verificato sul server dal profilo associato alla sessione
    // Supabase; non ci fidiamo di ID utente o flag inviati dal browser.
    const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return res.status(401).json({ error: "Sessione non disponibile" });

    const admin = getSupabaseAdmin();
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user) return res.status(401).json({ error: "Sessione non valida" });

    const columns = "id,studio_id,attivo,amministratore_sistema_generale";
    const linked = await admin.from("tbutenti").select(columns)
      .eq("user_id", user.id).maybeSingle();
    if (linked.error) throw linked.error;
    let profile = linked.data;

    // Compatibilità con i profili legacy non collegati a user_id.
    if (!profile && user.email && user.email_confirmed_at) {
      const legacy = await admin.from("tbutenti").select(columns)
        .eq("email", user.email).is("user_id", null).maybeSingle();
      if (legacy.error) throw legacy.error;
      profile = legacy.data;
    }

    if (!profile?.studio_id || profile.attivo === false || profile.amministratore_sistema_generale !== true) {
      return res.status(403).json({ error: "Modifica riservata all'amministratore di sistema generale" });
    }

    const { id, gruppo_id, presenza_attuale, presenza } = req.body || {};
    if (typeof id !== "string" || !UUID.test(id) ||
        typeof gruppo_id !== "string" || !UUID.test(gruppo_id) ||
        typeof presenza_attuale !== "boolean" || typeof presenza !== "boolean" ||
        presenza_attuale === presenza) {
      return res.status(400).json({ error: "Dati della modifica non validi" });
    }

    const { data: gruppo, error: gruppoError } = await admin
      .from("tbpresenze_smart_gruppi")
      .select("id")
      .eq("id", gruppo_id)
      .eq("studio_id", profile.studio_id)
      .eq("attivo", true)
      .maybeSingle();
    if (gruppoError) throw gruppoError;
    if (!gruppo) return res.status(404).json({ error: "Gruppo non disponibile" });

    const { data: riga, error: rigaError } = await admin
      .from("tbpresenze_smart_calendario")
      .select("id,gruppo_id,utente_id,data,presenza,festivo,giorno_settimana")
      .eq("id", id)
      .eq("gruppo_id", gruppo_id)
      .eq("studio_id", profile.studio_id)
      .maybeSingle();
    if (rigaError) throw rigaError;
    if (!riga) return res.status(404).json({ error: "Casella del calendario non disponibile" });
    if (riga.festivo !== false || riga.giorno_settimana < 1 || riga.giorno_settimana > 5) {
      return res.status(400).json({ error: "Non è possibile modificare un giorno festivo o non lavorativo" });
    }

    const { data: membro, error: membroError } = await admin
      .from("tbpresenze_smart_gruppi_utenti")
      .select("id")
      .eq("studio_id", profile.studio_id)
      .eq("gruppo_id", gruppo_id)
      .eq("utente_id", riga.utente_id)
      .eq("attivo", true)
      .maybeSingle();
    if (membroError) throw membroError;
    if (!membro) return res.status(409).json({ error: "L'utente non appartiene più al gruppo attivo" });

    // Ogni turno coinvolto in una richiesta nominativa è protetto dalla modifica manuale.
    const {data:aperte,error:aperteError}=await admin.from("tbmobile_cambi_presenza" as any)
      .select("id")
      .eq("studio_id",profile.studio_id)
      .eq("stato","aperta")
      .or(`richiedente_id.eq.${riga.utente_id},sostituto_id.eq.${riga.utente_id}`)
      .eq("data_richiedente", riga.data)
      .limit(1);
    if(aperteError) throw aperteError;
    const {data:reciproche,error:reciprocheError}=await admin.from("tbmobile_cambi_presenza" as any)
      .select("id").eq("studio_id",profile.studio_id).eq("stato","aperta")
      .or(`richiedente_id.eq.${riga.utente_id},sostituto_id.eq.${riga.utente_id}`)
      .eq("data_sostituto",riga.data).limit(1);
    if(reciprocheError) throw reciprocheError;
    if(aperte?.length||reciproche?.length)return res.status(409).json({error:"Questa casella è coinvolta in un cambio turno aperto. Gestire prima la richiesta."});

    if ((riga.presenza === true) !== presenza_attuale) {
      return res.status(409).json({ error: "La presenza è stata modificata nel frattempo. Aggiornare il calendario." });
    }

    // Confronto con il valore letto per evitare di sovrascrivere una modifica
    // concorrente. Le caselle vuote restano false, come nel calendario attuale.
    let update = admin.from("tbpresenze_smart_calendario")
      .update({
        presenza,
        generato_auto: false,
        nota: "Modifica manuale amministratore di sistema",
      })
      .eq("id", id)
      .eq("gruppo_id", gruppo_id)
      .eq("studio_id", profile.studio_id)
      .eq("festivo", false);

    update = riga.presenza === null
      ? update.is("presenza", null)
      : update.eq("presenza", riga.presenza);

    const { data: aggiornata, error: updateError } = await update
      .select("id,presenza,nota")
      .maybeSingle();
    if (updateError) throw updateError;
    if (!aggiornata) {
      return res.status(409).json({ error: "La presenza è stata modificata nel frattempo. Aggiornare il calendario." });
    }

    return res.status(200).json({ ok: true, riga: aggiornata });
  } catch (error) {
    console.error("[smart/modifica-presenza]", error);
    return res.status(500).json({ error: "Impossibile salvare la modifica manuale della presenza" });
  }
}
