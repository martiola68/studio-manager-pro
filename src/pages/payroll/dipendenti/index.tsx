'use client';

import { useEffect, useState } from 'react';
import Head from 'next/head';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

type Dipendente = {
  id: string;
  studio_id: string;
  utente_id: string;

  codice_ditta: string | null;
  codice_dipendente: string | null;

  codice_soggetto_paghe: string | null;
  numero_rapporto_paghe: string | null;

  nome: string | null;
  cognome: string | null;
  email: string | null;

  orario_giornaliero: number | null;
  sede_lavoro?: string | null;

data_assunzione: string | null;
data_cessazione: string | null;
tipo_rapporto: string | null;

attivo: boolean | null;
compilazione_automatica_presenze?: boolean | null;
};

type Qualifica = {
  id: string;
  codice: string;
  descrizione: string;
  attivo: boolean | null;
};

export default function DipendentiPayrollPage() {
const [dipendenti, setDipendenti] = useState<Dipendente[]>([]);
const [qualifiche, setQualifiche] = useState<Qualifica[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  const [isDipendente, setIsDipendente] = useState(false);
const [isResponsabile, setIsResponsabile] = useState(false);
const [isResponsabilePaghe, setIsResponsabilePaghe] = useState(false);
const [isGeneralAdmin, setIsGeneralAdmin] = useState(false);

  const loadData = async () => {
    setLoading(true);

    try {
      const supabase = getSupabaseClient() as any;

      const {
        data: { session },
      } = await supabase.auth.getSession();

      const email = session?.user?.email;
      if (!email) throw new Error('Sessione non trovata.');

     const { data: user, error: userError } = await supabase
  .from('tbutenti')
  .select(`
    studio_id,
    responsabile_paghe,
    responsabile_ferie_permessi,
    tipo_rapporto,
    amministratore_sistema_generale
  `)
  .eq('email', email)
  .single();

if (userError) throw userError;

const dipendenteLoggato = user?.tipo_rapporto === 'Dipendente';

const responsabileLoggato =
  user?.responsabile_paghe === true ||
  user?.responsabile_ferie_permessi === true;

const responsabilePagheLoggato = user?.responsabile_paghe === true;
const generalAdminLoggato = user?.amministratore_sistema_generale === true;

setIsDipendente(dipendenteLoggato);
setIsResponsabile(responsabileLoggato);
setIsResponsabilePaghe(responsabilePagheLoggato);
setIsGeneralAdmin(generalAdminLoggato);

const puoAccedere = dipendenteLoggato || responsabileLoggato || generalAdminLoggato;

if (!puoAccedere) {
  alert(
    "Accesso consentito solo ai dipendenti o ai responsabili autorizzati."
  );

  setDipendenti([]);
  return;
}

const oggi = new Date();

const primoGiornoMese = new Date(
  oggi.getFullYear(),
  oggi.getMonth(),
  1
)
  .toISOString()
  .slice(0, 10);

const [{ data, error }, { data: qualificheData, error: qualificheError }] =
  await Promise.all([
 supabase
  .from('tbdipendenti')
  .select('*')
  .eq('studio_id', user.studio_id)
  .order('attivo', { ascending: false })
  .order('cognome', { ascending: true })
  .order('nome', { ascending: true }),

supabase
  .from('tbpayroll_qualifiche')
      .select('id, codice, descrizione, attivo')
      .eq('studio_id', user.studio_id)
      .eq('attivo', true)
      .order('codice', { ascending: true }),
  ]);

if (error) throw error;
if (qualificheError) throw qualificheError;

setDipendenti(data ?? []);
setQualifiche(qualificheData ?? []);
    } catch (error) {
      console.error('Errore caricamento dipendenti payroll:', error);
      alert('Errore caricamento dipendenti payroll');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const updateField = (id: string, field: keyof Dipendente, value: string | number | boolean | null) => {
    setDipendenti((prev) =>
      prev.map((dip) =>
        dip.id === id
          ? {
              ...dip,
              [field]: value,
            }
          : dip,
      ),
    );
  };

  const saveDipendente = async (dipendente: Dipendente) => {
    setSavingId(dipendente.id);

    try {
      const supabase = getSupabaseClient() as any;

      const { error } = await supabase
        .from('tbdipendenti')
        .update({
         codice_ditta: dipendente.codice_ditta,
          codice_dipendente: dipendente.codice_dipendente,
          codice_soggetto_paghe: dipendente.codice_soggetto_paghe,
            numero_rapporto_paghe: dipendente.numero_rapporto_paghe,
          ...(isResponsabilePaghe || isGeneralAdmin ? { sede_lavoro: dipendente.sede_lavoro?.trim() || null } : {}),
          data_assunzione: dipendente.data_assunzione || null,
          data_cessazione: dipendente.data_cessazione || null,
            orario_giornaliero: dipendente.orario_giornaliero,
              attivo: dipendente.attivo,
              ...(isGeneralAdmin
                ? { compilazione_automatica_presenze: Boolean(dipendente.compilazione_automatica_presenze) }
                : {}),
                  updated_at: new Date().toISOString(),
                    })
                  .eq('id', dipendente.id);

      if (error) throw error;

      alert('Dipendente aggiornato.');
    } catch (error) {
      console.error('Errore salvataggio dipendente:', error);
      alert('Errore salvataggio dipendente');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <>
      <Head>
        <title>Payroll - Dipendenti</title>
      </Head>

      <div className="payroll-dipendenti-shell mx-auto max-w-[1800px] p-4">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Dipendenti Payroll</h1>
            <p className="text-sm text-muted-foreground">
              Anagrafica dipendenti per export presenze e software paghe.
            </p>
          </div>

          <Button variant="outline" onClick={loadData} disabled={loading}>
            Aggiorna
          </Button>
        </div>

        <Card className="payroll-dipendenti-card">
          <CardHeader>
            <CardTitle className="text-base">Anagrafica payroll</CardTitle>
          </CardHeader>

          <CardContent className="payroll-dipendenti-content">
            {loading ? (
              <div className="py-8 text-center text-sm text-muted-foreground">Caricamento...</div>
            ) : dipendenti.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted-foreground">
                Nessun dipendente trovato oppure accesso non consentito.
              </div>
            ) : (
              <div className="payroll-dipendenti-scroll overflow-x-auto rounded-md border">
                <table className="w-full text-xs table-fixed"><colgroup><col style={{width:"12%"}}/><col style={{width:"16%"}}/><col style={{width:"11%"}}/><col style={{width:"9%"}}/><col style={{width:"9%"}}/><col style={{width:"6%"}}/><col style={{width:"11%"}}/><col style={{width:"11%"}}/><col style={{width:"4%"}}/>{isGeneralAdmin && <col style={{width:"5%"}}/>}<col style={{width:"6%"}}/></colgroup>
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="p-2 text-left">Dipendente</th>
                      <th className="p-2 text-left">Email</th>
                      <th className="p-2 text-left">Sede di lavoro</th>
                     <th className="p-2 text-left">Cod. ditta</th>
                      <th className="p-2 text-left">Cod. dip.</th>
                      <th className="p-2 text-left">Ore giorno</th>

                      <th className="p-2 text-left">Data assunzione</th>
                      <th className="p-2 text-left">Data cessazione</th>
                      <th className="p-2 text-center">Attivo</th>
                      {isGeneralAdmin && (
                        <th className="p-2 text-center" title="Compilazione automatica presenze dal planning settimanale">Comp. Aut.</th>
                      )}
                      <th className="p-2 text-right">Azioni</th>
                    </tr>
                  </thead>

                  <tbody>
                    {dipendenti.map((dip) => (
                      <tr key={dip.id} className="border-t">
                        <td className="p-2 font-medium">
                          {dip.cognome} {dip.nome}
                        </td>
                        <td className="p-2 break-all">{dip.email}</td>
                        <td className="p-2"><Input autoComplete="off" aria-label={`Sede di lavoro ${dip.cognome ?? ""} ${dip.nome ?? ""}`} placeholder="Comune" value={dip.sede_lavoro ?? ""} disabled={!isResponsabilePaghe && !isGeneralAdmin} onChange={(e) => updateField(dip.id, "sede_lavoro", e.target.value)} className="min-w-[90px]"/></td>

                     <td className="p-2">
 <Input
  value={dip.codice_ditta ?? ''}
  disabled={!isResponsabilePaghe}
  onChange={(e) =>
    updateField(dip.id, 'codice_ditta', e.target.value)
  }
/>
</td>

<td className="p-2">
  <Input
    value={dip.codice_dipendente ?? ''}
    onChange={(e) =>
      updateField(dip.id, 'codice_dipendente', e.target.value)
    }
  />
</td>

                        <td className="p-2">
                          <Input type="number" step="0.25" value={dip.orario_giornaliero ?? 8} onChange={(e) => updateField(dip.id, 'orario_giornaliero', Number(e.target.value))} />
                        </td>

                        <td className="p-2">
                          <Input
                            type="date"
                            value={dip.data_assunzione ?? ''}
                            onChange={(e) =>
                              updateField(dip.id, 'data_assunzione', e.target.value || null)
                            }
                          />
                        </td>

                        <td className="p-2">
                        <Input
                        type="date"
                        value={dip.data_cessazione ?? ''}
                          onChange={(e) =>
                            updateField(dip.id, 'data_cessazione', e.target.value || null)
                          }
                          />
                        </td>

                        <td className="p-2 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(dip.attivo)}
                            onChange={(e) => updateField(dip.id, 'attivo', e.target.checked)}
                          className="h-4 w-4"
                        />
                        </td>

                        {isGeneralAdmin && (
                          <td className="p-2 text-center">
                            <input
                              type="checkbox"
                              checked={Boolean(dip.compilazione_automatica_presenze)}
                              onChange={(e) =>
                                updateField(
                                  dip.id,
                                  'compilazione_automatica_presenze',
                                  e.target.checked,
                                )
                              }
                              className="h-4 w-4"
                              title="Compila automaticamente la presenza giornaliera dal planning Presenze settimanali"
                            />
                          </td>
                        )}

                        <td className="p-2 text-right">
                          <Button size="sm" onClick={() => saveDipendente(dip)} disabled={savingId === dip.id}>
                            {savingId === dip.id ? 'Salvo...' : 'Salva'}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
