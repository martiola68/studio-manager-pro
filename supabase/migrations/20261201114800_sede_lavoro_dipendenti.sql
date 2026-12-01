begin;
alter table public.tbdipendenti add column if not exists sede_lavoro text;
comment on column public.tbdipendenti.sede_lavoro is 'Comune della sede di lavoro per le festività locali; NULL se non assegnato.';
notify pgrst, 'reload schema';
commit;
