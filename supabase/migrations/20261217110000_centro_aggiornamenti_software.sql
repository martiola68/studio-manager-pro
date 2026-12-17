BEGIN;

-- Centro aggiornamenti: dati accessibili solo tramite le API autenticate SMP.
-- Nessuna policy pubblica, nessuna modifica alle tabelle preesistenti.
CREATE TABLE IF NOT EXISTS public.tbaggiornamenti_software (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id uuid NOT NULL REFERENCES public.tbstudio(id) ON DELETE CASCADE,
  autore_id uuid REFERENCES public.tbutenti(id) ON DELETE SET NULL,
  titolo text NOT NULL CHECK (char_length(titolo) BETWEEN 1 AND 180),
  modulo text NOT NULL,
  categoria text NOT NULL CHECK (categoria IN ('Nuova funzionalità','Miglioramento operativo','Correzione')),
  descrizione text NOT NULL CHECK (char_length(descrizione) BETWEEN 1 AND 12000),
  settori text[] NOT NULL CHECK (cardinality(settori) > 0 AND settori <@ ARRAY['Tutti','Fiscale','Lavoro','Consulenza']::text[]),
  email boolean NOT NULL DEFAULT true,
  notifica boolean NOT NULL DEFAULT true,
  versione_richiesta text CHECK (versione_richiesta IS NULL OR versione_richiesta ~ '^[0-9a-f]{40}$'),
  versione text,
  deployment_url text,
  stato text NOT NULL DEFAULT 'bozza' CHECK (stato IN ('bozza','pubblicato')),
  pubblicato_il timestamptz,
  pubblicato_da uuid REFERENCES public.tbutenti(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (email OR notifica),
  CHECK (stato <> 'pubblicato' OR (versione IS NOT NULL AND pubblicato_il IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS public.tbaggiornamenti_destinatari (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aggiornamento_id uuid NOT NULL REFERENCES public.tbaggiornamenti_software(id) ON DELETE CASCADE,
  studio_id uuid NOT NULL REFERENCES public.tbstudio(id) ON DELETE CASCADE,
  utente_id uuid REFERENCES public.tbutenti(id) ON DELETE SET NULL,
  nominativo text NOT NULL,
  email text,
  settore text,
  notifica boolean NOT NULL DEFAULT true,
  letto_il timestamptz,
  stato_email text NOT NULL CHECK (stato_email IN ('non_prevista','in_attesa','in_corso','inviata','errore')),
  tentativo_id uuid,
  mittente_id uuid REFERENCES public.tbutenti(id) ON DELETE SET NULL,
  email_iniziata_il timestamptz,
  email_inviata_il timestamptz,
  errore_email text,
  UNIQUE (aggiornamento_id, utente_id)
);
CREATE TABLE IF NOT EXISTS public.tbaggiornamenti_settori (
  studio_id uuid NOT NULL REFERENCES public.tbstudio(id) ON DELETE CASCADE,
  modulo text NOT NULL,
  settori text[] NOT NULL CHECK (cardinality(settori) > 0 AND settori <@ ARRAY['Tutti','Fiscale','Lavoro','Consulenza']::text[]),
  PRIMARY KEY (studio_id, modulo)
);
CREATE INDEX IF NOT EXISTS idx_aggsoftware_studio ON public.tbaggiornamenti_software(studio_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_aggdest_utente ON public.tbaggiornamenti_destinatari(studio_id, utente_id, notifica, letto_il);
CREATE INDEX IF NOT EXISTS idx_aggdest_studio ON public.tbaggiornamenti_destinatari(studio_id, aggiornamento_id);
ALTER TABLE public.tbaggiornamenti_software ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tbaggiornamenti_destinatari ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tbaggiornamenti_settori ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tbaggiornamenti_software, public.tbaggiornamenti_destinatari, public.tbaggiornamenti_settori FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tbaggiornamenti_software, public.tbaggiornamenti_destinatari, public.tbaggiornamenti_settori TO service_role;

-- Pubblicazione atomica: blocca la bozza, ricontrolla i destinatari rispetto
-- all'anteprima approvata e registra lo snapshot dei destinatari.
-- La versione proviene esclusivamente dal runtime Vercel di produzione.
CREATE OR REPLACE FUNCTION public.smp_pubblica_aggiornamento(
  p_id uuid, p_studio uuid, p_admin uuid, p_versione text,
  p_deployment_url text, p_destinatari uuid[], p_updated_at timestamptz
) RETURNS integer
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  a public.tbaggiornamenti_software%ROWTYPE;
  v_ids uuid[];
  v_count integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tbutenti WHERE id = p_admin AND studio_id = p_studio AND attivo IS TRUE AND tipo_utente = 'Admin') THEN
    RAISE EXCEPTION 'Operazione riservata agli amministratori';
  END IF;
  SELECT * INTO a FROM public.tbaggiornamenti_software
  WHERE id = p_id AND studio_id = p_studio AND stato = 'bozza' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bozza non disponibile o già pubblicata'; END IF;
  IF a.updated_at IS DISTINCT FROM p_updated_at THEN RAISE EXCEPTION 'Bozza modificata: ricaricare e controllare il contenuto'; END IF;
  IF p_versione IS NULL OR p_versione !~ '^[0-9a-f]{40}$' OR
     (a.versione_richiesta IS NOT NULL AND a.versione_richiesta <> p_versione) THEN
    RAISE EXCEPTION 'Versione richiesta non disponibile in produzione';
  END IF;
  SELECT array_agg(u.id ORDER BY u.id) INTO v_ids
  FROM public.tbutenti u
  WHERE u.studio_id = p_studio AND u.attivo IS TRUE AND (
    'Tutti' = ANY(a.settori) OR lower(btrim(coalesce(u.settore,''))) IN
      (SELECT lower(s) FROM unnest(a.settori) AS s)
  );
  IF coalesce(cardinality(v_ids),0) = 0 THEN RAISE EXCEPTION 'Nessun operatore attivo nei settori selezionati'; END IF;
  IF v_ids IS DISTINCT FROM ARRAY(SELECT DISTINCT x FROM unnest(p_destinatari) AS x ORDER BY x) THEN
    RAISE EXCEPTION 'I destinatari sono cambiati: ricaricare l’anteprima e confermare nuovamente';
  END IF;
  INSERT INTO public.tbaggiornamenti_destinatari
    (aggiornamento_id, studio_id, utente_id, nominativo, email, settore, notifica, stato_email, errore_email)
  SELECT a.id, p_studio, u.id, btrim(concat_ws(' ',u.nome,u.cognome)), u.email, u.settore, a.notifica,
    CASE WHEN NOT a.email THEN 'non_prevista' WHEN nullif(btrim(coalesce(u.email,'')),'') IS NULL THEN 'errore' ELSE 'in_attesa' END,
    CASE WHEN a.email AND nullif(btrim(coalesce(u.email,'')),'') IS NULL THEN 'Indirizzo email non disponibile' ELSE NULL END
  FROM public.tbutenti u WHERE u.id = ANY(v_ids) AND u.studio_id = p_studio AND u.attivo IS TRUE;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> cardinality(v_ids) THEN RAISE EXCEPTION 'Destinatari modificati durante la pubblicazione'; END IF;
  UPDATE public.tbaggiornamenti_software SET stato = 'pubblicato', versione = p_versione,
    deployment_url = p_deployment_url, pubblicato_il = now(), pubblicato_da = p_admin, updated_at = now()
  WHERE id = a.id;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.smp_pubblica_aggiornamento(uuid,uuid,uuid,text,text,uuid[],timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.smp_pubblica_aggiornamento(uuid,uuid,uuid,text,text,uuid[],timestamptz) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
