BEGIN;
ALTER TABLE public.tbcontenzioso_cartelle
 ADD COLUMN IF NOT EXISTS rateizzato boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS allegato_piano_rateizzazione text,
 ADD COLUMN IF NOT EXISTS allegati_modelli_rateizzazione text[] NOT NULL DEFAULT '{}'::text[],
 ADD COLUMN IF NOT EXISTS comunicato_al_cliente boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS data_comunicazione date;
NOTIFY pgrst,'reload schema';
COMMIT;
