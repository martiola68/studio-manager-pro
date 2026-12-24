import json, threading, os
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright
root=os.path.abspath('public'); os.chdir(root)
profile={'id':'me','nome':'Mario','cognome':'Test','email':'mario@example.test','tipo_rapporto':'Dipendente','settore':'Fiscale','admin':True}
people=[{'id':'me','nome':'Mario','cognome':'Test','tipo_rapporto':'Dipendente','settore':'Fiscale'},{'id':'a','nome':'Laura','cognome':'Bianchi','tipo_rapporto':'Dipendente','settore':'Fiscale'},{'id':'b','nome':'Giuseppe','cognome':'Rossi','tipo_rapporto':'Collaboratore','settore':'Lavoro'},{'id':'c','nome':'Anna','cognome':'Verdi','tipo_rapporto':'Praticante','settore':'Consulenza'},{'id':'d','nome':'Marco','cognome':'Neri','tipo_rapporto':'Professionista','settore':'Consulenza'}]
codes={'a':'Pp','b':'Ps'}; reject=False; phantom=False; saved=[]; conversations=[]; messages=[]; agenda_reads=[]; install_requests=[]; install_reject=False; swap_reads=[]; swap_requests=[]
class H(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
 def answer(self,obj,status=200): self.send_response(status);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps(obj).encode())
 def do_GET(self):
  p=urlparse(self.path);q=parse_qs(p.query);s=q.get('section',[''])[0]
  if p.path!='/api/mobile/pwa':return super().do_GET()
  if s=='session':return self.answer({'success':True,'profile':profile})
  if s=='presenze' and 'swap_colleague' in q:
   swap_reads.append(q['swap_colleague'][0]);return self.answer({'success':True,'options':[{'date':'2027-01-04','other_dates':['2027-01-05','2027-01-07']},{'date':'2027-01-11','other_dates':['2027-01-12']}]})
  if s=='presenze':return self.answer({'success':True,'current':profile,'date':q.get('date',['2026-12-23'])[0],'non_working':False,'people':[dict(x,code=codes.get(x['id'],''),confirmed=x['id'] in codes,expected=codes.get(x['id'],''),editable=True,locked=False) for x in people],'swaps':[]})
  if s=='agenda':
   day=q.get('from',['2026-12-22'])[0];agenda_reads.append(day)
   return self.answer({'success':True,'data':[{'id':'event-a','titolo':'Appuntamento prova','data_inizio':day+'T09:00:00+01:00','data_fine':day+'T10:00:00+01:00','ora_inizio':'09:00:00','ora_fine':'10:00:00','utente_nome':'Laura Bianchi'},{'id':'event-b','titolo':'Appuntamento prova','data_inizio':day+'T09:00:00+01:00','data_fine':day+'T10:00:00+01:00','utente_nome':'Giuseppe Rossi'}]})
  if s=='messaggi':return self.answer({'success':True,'unread_total':0,'conversazioni':conversations,'utenti':people[1:],'messaggi':messages})
  return self.answer({'success':True,'data':[],'people':people})
 def do_POST(self):
  p=urlparse(self.path);q=parse_qs(p.query);s=q.get('section',[''])[0];b=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
  if s=='presenze' and b['action']=='declare':
   saved.append(b)
   if reject:return self.answer({'success':False,'error':'Presenza cambiata: aggiorna la schermata'},409)
   if codes.get(b['target'],'')!=b['expected']:return self.answer({'success':False,'error':'Conflict'},409)
   if not phantom:codes[b['target']]=b['code']
   return self.answer({'success':True,'code':b['code'],'verified':True})
  if s=='presenze' and b['action']=='richiedi':
   swap_requests.append(b);return self.answer({'success':True,'email_sent':True})
  if s=='install-link':
   install_requests.append(b)
   if install_reject:return self.answer({'success':False,'error':'Invio non riuscito.'},502)
   return self.answer({'success':True,'email':profile['email']})
  if s=='messaggi' and b['action']=='direct':
   if not conversations:conversations.append({'id':'chat123','nome':'Laura Bianchi','tipo':'diretta','non_letti':0})
   return self.answer({'success':True,'conversation_id':'chat123'})
  if s=='messaggi' and b['action']=='send':
   from datetime import datetime,timezone
   m={'id':'message1','mittente_id':'me','testo':b['testo'],'created_at':datetime.now(timezone.utc).isoformat(),'destinatari':1,'letto_da':0};messages.append(m);conversations[0]['ultimo_messaggio']=m
   return self.answer({'success':True,'data':m})
  return self.answer({'success':True})
server=ThreadingHTTPServer(('127.0.0.1',8765),H);threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 browser=getattr(pw,os.getenv('SMP_BROWSER','chromium')).launch(headless=True);ctx=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True);page=ctx.new_page();errors=[];page.on('pageerror',lambda e: errors.append(str(e)));page.goto('http://127.0.0.1:8765/smp-app/index.html');page.get_by_role('heading',name='Persone dello studio').wait_for();page.screenshot(path='/tmp/smp-mobile-'+os.getenv('SMP_BROWSER','chromium')+'.png',full_page=True)
 page.get_by_role('button',name='Conferma presenza',exact=True).click();page.get_by_role('dialog').get_by_role('button',name='Smart working Lavoro da remoto').click();page.screenshot(path='/tmp/smp-select-'+os.getenv('SMP_BROWSER','chromium')+'.png');page.get_by_role('button',name='Salva presenza').click();page.get_by_text('Presenza salvata e verificata.').wait_for();assert codes['me']=='Ps' and saved[-1]['expected']==''
 page.reload();page.get_by_role('heading',name='Smart working').wait_for();assert page.locator('.hero .hero-status').get_by_text('Confermata',exact=True).is_visible();page.get_by_role('button',name='Modifica presenza di Mario Test').click();page.get_by_role('button',name='In ufficio Presenza fisica in studio').click();page.get_by_role('button',name='Salva presenza').click();page.get_by_text('Presenza salvata e verificata.').wait_for();assert codes['me']=='Pp' and saved[-1]['expected']=='Ps'
 reject=True;page.get_by_role('button',name='Modifica presenza di Mario Test').click();page.get_by_role('button',name='Smart working Lavoro da remoto').click();page.get_by_role('button',name='Salva presenza').click();page.get_by_role('alert').get_by_text('Presenza cambiata: aggiorna la schermata').wait_for();assert codes['me']=='Pp';assert page.get_by_role('dialog').is_visible();page.get_by_role('button',name='Annulla',exact=True).click();reject=False
 phantom=True;page.get_by_role('button',name='Modifica presenza di Mario Test').click();page.get_by_role('dialog').get_by_role('button',name='Smart working Lavoro da remoto').click();page.get_by_role('button',name='Salva presenza').click();page.get_by_role('alert').get_by_text('Il valore non risulta registrato.').wait_for();assert codes['me']=='Pp';page.get_by_role('button',name='Annulla',exact=True).click();phantom=False
 page.locator('[data-action="new-swap"]').first.click();assert page.locator('#swap-date').is_disabled();assert page.locator('#swap-other-date').is_disabled()
 page.locator('#swap-colleague').select_option('a');page.get_by_text('2 giornate compatibili',exact=True).wait_for();assert swap_reads[-1]=='a'
 assert page.locator('#swap-date option').evaluate_all("(els)=>els.map(e=>e.value)")==['','2027-01-04','2027-01-11']
 page.locator('#swap-date').select_option('2027-01-04');assert page.locator('#swap-other-date option').evaluate_all("(els)=>els.map(e=>e.value)")==['','2027-01-05','2027-01-07']
 page.locator('#swap-other-date').select_option('2027-01-07');page.locator('#swap-date').select_option('2027-01-11');assert page.locator('#swap-other-date').input_value()=='';assert page.locator('#swap-other-date option').evaluate_all("(els)=>els.map(e=>e.value)")==['','2027-01-12']
 page.locator('#swap-other-date').select_option('2027-01-12');page.get_by_role('dialog').get_by_role('button',name='Invia richiesta').click();page.get_by_text('Richiesta inviata esclusivamente al collega selezionato.').wait_for();assert swap_requests[-1]=={'action':'richiedi','colleague':'a','date':'2027-01-11','other_date':'2027-01-12'}
 page.get_by_role('button',name='Fiscale 2 persone').click();assert page.locator('#people-list .person-row').count()==2;page.get_by_role('button',name='Tutti',exact=True).click();page.locator('#role-filter').select_option('Collaboratore');assert page.locator('#people-list .person-row').count()==1;page.get_by_role('navigation',name='Menu mobile').get_by_role('button',name='Messaggi').click();page.get_by_text('Non ci sono conversazioni.').wait_for();page.get_by_role('button',name='Nuovo',exact=True).click();page.get_by_role('dialog').get_by_role('button',name='Laura Bianchi Fiscale').click();page.get_by_role('textbox',name='Scrivi un messaggio').fill('Messaggio di prova');page.get_by_role('button',name='Invia messaggio').click();page.locator('.message.mine').get_by_text('Messaggio di prova').wait_for();assert messages[0]['testo']=='Messaggio di prova';page.screenshot(path='/tmp/smp-chat-'+os.getenv('SMP_BROWSER','chromium')+'.png')
 page.get_by_role('navigation',name='Menu mobile').get_by_role('button',name='Agenda').click();page.locator('#module-list .agenda-owner').get_by_text('Laura Bianchi',exact=True).wait_for();assert page.locator('#module-list .agenda-owner').get_by_text('Giuseppe Rossi',exact=True).is_visible()
 page.locator('#module-list .entry').filter(has_text='Laura Bianchi').click();page.get_by_role('dialog').get_by_text('Laura Bianchi',exact=True).wait_for();page.get_by_role('button',name='Chiudi',exact=True).click()
 before=len(agenda_reads);page.evaluate("document.dispatchEvent(new Event('visibilitychange'))");page.wait_for_timeout(600);assert len(agenda_reads)>before
 page.get_by_role('button',name='Profilo e impostazioni').click();page.get_by_role('dialog').get_by_role('button',name='Inviami il link via email').click();page.get_by_role('dialog').get_by_text('mario@example.test').wait_for()
 install_reject=True;page.get_by_role('button',name='Inviami il link',exact=True).click();page.get_by_text('Invio non riuscito.').wait_for();assert page.get_by_role('dialog').is_visible();install_reject=False
 page.get_by_role('button',name='Inviami il link',exact=True).click();page.get_by_text('Link inviato a mario@example.test').wait_for();assert install_requests==[{'action':'send'},{'action':'send'}]
 page.screenshot(path='/tmp/smp-agenda-'+os.getenv('SMP_BROWSER','chromium')+'.png')
 assert not errors,errors;print('PASS: scelta, salvataggio, ricaricamento, conflitto, filtri, messaggi, agenda, refresh e link email, nessun errore JS')
 ctx.close();ctx=browser.new_context(viewport={'width':1440,'height':900});page=ctx.new_page();page.goto('http://127.0.0.1:8765/smp-app/index.html');page.get_by_role('heading',name='Persone dello studio').wait_for();page.screenshot(path='/tmp/smp-desktop-'+os.getenv('SMP_BROWSER','chromium')+'.png',full_page=True);browser.close()
server.shutdown()
