BEGIN;
ALTER TABLE public."tbPraticheAML"
 ADD COLUMN IF NOT EXISTS data_cessazione date,
 ADD COLUMN IF NOT EXISTS motivo_cessazione text,
 ADD COLUMN IF NOT EXISTS note_cessazione text,
 ADD COLUMN IF NOT EXISTS chiusa_at timestamptz,
 ADD COLUMN IF NOT EXISTS chiusa_da uuid;

CREATE OR REPLACE FUNCTION public.aml_proteggi_pratica_chiusa()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' THEN
   IF OLD.data_cessazione IS NOT NULL THEN RAISE EXCEPTION 'Pratica AML chiusa: cancellazione vietata'; END IF;
   RETURN OLD;
 END IF;
 IF OLD.data_cessazione IS NOT NULL THEN RAISE EXCEPTION 'Pratica AML chiusa: sola consultazione'; END IF;
 IF NEW.data_cessazione IS NOT NULL THEN
   IF current_user NOT IN ('service_role','postgres') THEN RAISE EXCEPTION 'Usare la funzione autorizzata di cessazione AML'; END IF;
   IF NEW.data_cessazione < NEW.data_apertura::date OR NEW.data_cessazione > (now() AT TIME ZONE 'Europe/Rome')::date OR NEW.chiusa_da IS NULL OR NULLIF(btrim(NEW.motivo_cessazione),'') IS NULL THEN RAISE EXCEPTION 'Dati cessazione non validi'; END IF;
   NEW.chiusa_at := now();
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS aml_proteggi_pratica_chiusa ON public."tbPraticheAML";
CREATE TRIGGER aml_proteggi_pratica_chiusa BEFORE UPDATE OR DELETE ON public."tbPraticheAML"
 FOR EACH ROW EXECUTE FUNCTION public.aml_proteggi_pratica_chiusa();

CREATE OR REPLACE FUNCTION public.aml_blocca_figli_pratica_chiusa()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE old_id uuid; new_id uuid; closed date;
BEGIN
 IF TG_OP <> 'INSERT' THEN old_id := OLD.pratica_id; END IF;
 IF TG_OP <> 'DELETE' THEN new_id := NEW.pratica_id; END IF;
 IF old_id IS NOT NULL THEN
   SELECT data_cessazione INTO closed FROM public."tbPraticheAML" WHERE id=old_id FOR SHARE;
   IF closed IS NOT NULL THEN RAISE EXCEPTION 'Fascicolo AML chiuso: modifica vietata'; END IF;
 END IF;
 IF new_id IS NOT NULL AND new_id IS DISTINCT FROM old_id THEN
   SELECT data_cessazione INTO closed FROM public."tbPraticheAML" WHERE id=new_id FOR SHARE;
   IF closed IS NOT NULL THEN RAISE EXCEPTION 'Fascicolo AML chiuso: modifica vietata'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['tbAV1','tbAV2','tbAV4','tbAMLControlliCostanti','tbAVFascicoliDocumenti'] LOOP
 EXECUTE format('DROP TRIGGER IF EXISTS aml_blocca_figli_pratica_chiusa ON public.%I',t);
 EXECUTE format('CREATE TRIGGER aml_blocca_figli_pratica_chiusa BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.aml_blocca_figli_pratica_chiusa()',t);
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.aml_sospendi_alert_cessazione()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF OLD.data_cessazione IS NULL AND NEW.data_cessazione IS NOT NULL THEN
   UPDATE public."tbAVFascicoliAlert"
      SET prossimo_alert_at=NULL, updated_at=now()
    WHERE studio_id=NEW.studio_id AND (pratica_id=NEW.id OR av1_id IN (SELECT id FROM public."tbAV1" WHERE pratica_id=NEW.id));
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS aml_sospendi_alert_cessazione ON public."tbPraticheAML";
CREATE TRIGGER aml_sospendi_alert_cessazione AFTER UPDATE OF data_cessazione ON public."tbPraticheAML"
 FOR EACH ROW EXECUTE FUNCTION public.aml_sospendi_alert_cessazione();
NOTIFY pgrst,'reload schema';
COMMIT;
