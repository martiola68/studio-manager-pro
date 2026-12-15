BEGIN;
ALTER TABLE public.tbcontenzioso_avvisi_bonari
 ADD COLUMN IF NOT EXISTS rateizzato boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS allegato_piano_rateizzazione text,
 ADD COLUMN IF NOT EXISTS allegati_modelli_rateizzazione text[] NOT NULL DEFAULT '{}'::text[],
 ADD COLUMN IF NOT EXISTS importo_dovuto_confermato boolean NOT NULL DEFAULT false;
-- Modifica delle cartelle già esistenti: stessa barriera per studio, nessun accesso anonimo.
ALTER TABLE public.tbcontenzioso_cartelle ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_update_tbcontenzioso_cartelle ON public.tbcontenzioso_cartelle;
CREATE POLICY tenant_update_tbcontenzioso_cartelle ON public.tbcontenzioso_cartelle
 AS PERMISSIVE FOR UPDATE TO authenticated
 USING (studio_id = (SELECT public.current_studio_id()))
 WITH CHECK (studio_id = (SELECT public.current_studio_id()));
NOTIFY pgrst,'reload schema';
COMMIT;
