import { supabase } from "@/lib/supabase/client";
import {
  getWelcomeEmailTemplate,
  getPasswordResetEmailTemplate,
} from "@/lib/emailTemplates";
import { microsoftGraphService } from "./microsoftGraphService";

export interface EventEmailData {
  action?: "created" | "updated" | "cancelled" | "reminder";
  eventoId: string;
  eventoTitolo: string;
  eventoData: string;
  eventoOraInizio: string;
  eventoOraFine: string;
  eventoLuogo?: string;
  eventoDescrizione?: string;
  eventoInSede?: boolean;
  responsabileEmail: string;
  responsabileNome: string;
  partecipantiEmails: string[];
  partecipantiNomi: string[];
  clienteEmail?: string;
  clienteNome?: string;
  riunione_teams?: boolean;
  link_teams?: string;
}

export interface ComunicazioneEmailData {
  tipo: "newsletter" | "scadenze" | "singola" | "interna";
  destinatarioId?: string;
  destinatarioEmail?: string;
  cc?: string[];
  destinatariIds?: string[];
  oggetto: string;
  messaggio: string;
  allegati?: {
    nome: string;
    tipo: string;
    dimensione?: number;
    bucket: string;
    path: string;
  }[] | null;
  microsoftConnectionId?: string;
}

export interface EmailData {
  to: string;
  toMultiple?: string[];
  cc?: string[];
  subject: string;
  html: string;
  text: string;
  microsoftConnectionId?: string;
  senderUserId?: string;
  sendMode?: "studio" | "user";
  fromEmail?: string;
  attachments?: {
    nome: string;
    path: string;
    tipo?: string;
    bucket?: string;
  }[];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isValidEmailFormat = (email: string): boolean => {
  if (!email || typeof email !== "string") return false;

  const emailRegex =
    /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

  if (!emailRegex.test(email)) return false;

  const [localPart, domain] = email.split("@");

  if (localPart.length > 64) return false;
  if (domain.length > 255) return false;

  const testDomains = ["prova", "test", "example", "xxx", "fake", "temp"];
  if (testDomains.some((test) => domain.toLowerCase().includes(test))) return false;

  return true;
};

async function getCurrentUserId(): Promise<string | null> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  return session?.user?.id ?? null;
}

async function getCurrentUserContext(): Promise<{
  id: string;
  email: string;
  studio_id: string;
  microsoft_connection_id: string | null;
} | null> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const authEmail = session?.user?.email;
  const authUserId = session?.user?.id;

  if (!authEmail || !authUserId) return null;

  const { data, error } = await (supabase as any)
    .from("tbutenti")
    .select("id, email, studio_id, microsoft_connection_id")
    .eq("email", authEmail)
    .single();

  if (error || !data?.id || !data?.studio_id || !data?.email) {
    return null;
  }

  return {
    id: String(data.id),
    email: String(data.email),
    studio_id: String(data.studio_id),
    microsoft_connection_id: data.microsoft_connection_id
      ? String(data.microsoft_connection_id)
      : null,
  };
}

async function getTokenOwnerUserId(
  microsoftConnectionId: string
): Promise<string | null> {
  const { data, error } = await (supabase as any)
    .from("tbmicrosoft365_user_tokens")
    .select("user_id")
    .eq("microsoft_connection_id", microsoftConnectionId)
    .maybeSingle();

  if (error || !data?.user_id) return null;

  return String(data.user_id);
}

async function getStudioMailContext(): Promise<{
  senderUserId: string;
  studioEmail: string;
  microsoftConnectionId: string | null;
} | null> {
  const currentUser = await getCurrentUserContext();
  if (!currentUser?.studio_id) return null;

  const { data: studio, error: studioError } = await (supabase as any)
    .from("tbstudio")
    .select(`
      email,
      microsoft_connection_id,
      email_tenant2,
      microsoft_connection_id_tenant2
    `)
    .eq("id", currentUser.studio_id)
    .single();

  if (studioError || !studio) {
    return null;
  }

  const userConnectionId = currentUser.microsoft_connection_id
    ? String(currentUser.microsoft_connection_id)
    : null;

  const tenant1ConnectionId = studio.microsoft_connection_id
    ? String(studio.microsoft_connection_id)
    : null;

  const tenant2ConnectionId = studio.microsoft_connection_id_tenant2
    ? String(studio.microsoft_connection_id_tenant2)
    : null;

  if (userConnectionId && tenant2ConnectionId && userConnectionId === tenant2ConnectionId) {
   const tokenOwnerUserId = await getTokenOwnerUserId(tenant2ConnectionId);

return {
  senderUserId: tokenOwnerUserId || currentUser.id,
  studioEmail: studio.email_tenant2
    ? String(studio.email_tenant2)
    : String(studio.email || ""),
  microsoftConnectionId: tenant2ConnectionId,
};
  }

  const tokenOwnerUserId = tenant1ConnectionId
  ? await getTokenOwnerUserId(tenant1ConnectionId)
  : null;

return {
  senderUserId: tokenOwnerUserId || currentUser.id,
  studioEmail: studio.email ? String(studio.email) : "",
  microsoftConnectionId: tenant1ConnectionId,
};
}

async function filePathToBase64(
  bucket: string,
  path: string
): Promise<string> {
  const { data, error } = await supabase.storage.from(bucket).download(path);

  if (error || !data) {
    throw new Error(
      `Impossibile scaricare allegato da storage: ${error?.message || path}`
    );
  }

  const arrayBuffer = await data.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  let binary = "";
  const chunkSize = 0x8000;

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

async function buildMicrosoftAttachments(
  attachments?: {
    nome: string;
    path: string;
    tipo?: string;
    bucket?: string;
  }[]
): Promise<
  {
    "@odata.type": "#microsoft.graph.fileAttachment";
    name: string;
    contentType: string;
    contentBytes: string;
  }[]
> {
  if (!attachments || attachments.length === 0) return [];

  const results: {
    "@odata.type": "#microsoft.graph.fileAttachment";
    name: string;
    contentType: string;
    contentBytes: string;
  }[] = [];

  for (const attachment of attachments) {
    if (!attachment?.path) continue;

    const contentBytes = await filePathToBase64(
      attachment.bucket || "messaggi-allegati",
      attachment.path
    );

    results.push({
      "@odata.type": "#microsoft.graph.fileAttachment",
      name: attachment.nome || "allegato",
      contentType: attachment.tipo || "application/octet-stream",
      contentBytes,
    });
  }

  return results;
}

async function sendEmailViaMicrosoft(
  userId: string,
  data: EmailData
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!data.microsoftConnectionId) {
      return {
        success: false,
        error: "microsoftConnectionId mancante per invio Microsoft",
      };
    }

    const attachments = await buildMicrosoftAttachments(data.attachments);

    const message: any = {
      subject: data.subject,
      body: {
        contentType: "HTML" as const,
        content: data.html,
      },
      toRecipients: (data.toMultiple?.length ? data.toMultiple : [data.to]).map(address => ({emailAddress:{address}})),
      ...(data.cc?.length ? { ccRecipients: data.cc.map(email => ({ emailAddress: { address: email } })) } : {}),
      ...(attachments.length > 0 ? { attachments } : {}),
    };

 //   if (data.fromEmail) {
//      message.from = {
  //      emailAddress: {
   //       address: data.fromEmail,
 //       },
 //     };
//      message.sender = {
//        emailAddress: {
  //        address: data.fromEmail,
   //     },
//      };
//    }

    await microsoftGraphService.sendEmail(
      userId,
      data.microsoftConnectionId,
      message
    );

    return { success: true };
  } catch (error) {
    console.error("Error sending email via Microsoft:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

export async function sendEmail(
  data: EmailData
): Promise<{ success: boolean; error?: string }> {
  try {
    const sendMode = data.sendMode || "user";

    if (sendMode === "studio") {
      const studioCtx = await getStudioMailContext();

      if (!studioCtx?.senderUserId) {
        return {
          success: false,
          error: "Impossibile determinare il contesto studio per l'invio email",
        };
      }

      if (!studioCtx.microsoftConnectionId) {
        return {
          success: false,
          error: "Connessione Microsoft dello studio non trovata su tbstudio",
        };
      }

      return await sendEmailViaMicrosoft(studioCtx.senderUserId, {
        ...data,
        microsoftConnectionId:
          data.microsoftConnectionId || studioCtx.microsoftConnectionId,
        fromEmail: data.fromEmail || studioCtx.studioEmail,
      });
    }

    const currentUser = await getCurrentUserContext();

    const senderUserId = data.senderUserId || currentUser?.id || null;
    const microsoftConnectionId =
      data.microsoftConnectionId || currentUser?.microsoft_connection_id || null;

    if (!senderUserId) {
      return {
        success: false,
        error: "Utente mittente non determinato",
      };
    }

    if (!microsoftConnectionId) {
      return {
        success: false,
        error: "Connessione Microsoft utente non trovata",
      };
    }

    return await sendEmailViaMicrosoft(senderUserId, {
      ...data,
      microsoftConnectionId,
    });
  } catch (error) {
    console.error("Error in sendEmail:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

export async function sendWelcomeEmail(
  nome: string,
  email: string,
  password: string,
  microsoftConnectionId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
   const loginUrl = "https://app.studiomanagerpro.it/login";

    const htmlContent = getWelcomeEmailTemplate(nome, email, password, loginUrl);

    const textContent = `
Benvenuto in Studio Manager Pro

Ciao ${nome}!

Il tuo account è stato creato con successo.

Le tue credenziali di accesso:
📧 Email: ${email}
🔐 Password: ${password}

Accedi al sistema: ${loginUrl}

Conserva questa email in un luogo sicuro.
Non condividere mai le tue credenziali.

Buon lavoro!

---
Studio Manager Pro - Sistema Gestionale Integrato
Powered by ProWork Studio M
Questa è una email automatica, non rispondere a questo messaggio
    `.trim();

    return await sendEmail({
      to: email,
      subject: "Benvenuto in Studio Manager Pro - Credenziali di accesso",
      html: htmlContent,
      text: textContent,
      microsoftConnectionId,
      sendMode: "studio",
    });
  } catch (error) {
    console.error("Error sending welcome email:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

export async function sendPasswordResetEmail(
  nome: string,
  email: string,
  password: string,
  microsoftConnectionId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const loginUrl = "https://app.studiomanagerpro.it/login";

    const htmlContent = getPasswordResetEmailTemplate(
      nome,
      email,
      password,
      loginUrl
    );

    const textContent = `
Password Reset - Studio Manager Pro

Ciao ${nome},

La tua password è stata resettata dall'amministratore.

Le tue nuove credenziali:
📧 Email: ${email}
🔐 Nuova Password: ${password}

Accedi al sistema: ${loginUrl}

La tua password precedente non è più valida.
Conserva questa email in un luogo sicuro.

Buon lavoro!

---
Studio Manager Pro - Sistema Gestionale Integrato
Powered by ProWork Studio M
Questa è una email automatica, non rispondere a questo messaggio
    `.trim();

    return await sendEmail({
      to: email,
      subject: "Password Reset - Studio Manager Pro",
      html: htmlContent,
      text: textContent,
      microsoftConnectionId,
      sendMode: "studio",
    });
  } catch (error) {
    console.error("Error sending password reset email:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

function buildEventNotificationHtml(data: EventEmailData): {
  subject: string;
  html: string;
  text: string;
} {
  const action = data.action || "created";

  let headerTitle = "Nuovo Evento";
  let introText = "Hai un nuovo evento in agenda!";
  let emailSubject = `📅 Nuovo Evento: ${data.eventoTitolo}`;

  if (action === "updated") {
    headerTitle = "Evento Modificato";
    introText = "È stato modificato un evento in agenda.";
    emailSubject = `✏️ Evento modificato: ${data.eventoTitolo}`;
  }

  if (action === "cancelled") {
    headerTitle = "Evento Annullato";
    introText = "È stato annullato un evento in agenda.";
    emailSubject = `❌ Evento annullato: ${data.eventoTitolo}`;
  }

  if (action === "reminder") {
    headerTitle = "Promemoria Evento";
    introText = "Ti ricordiamo che oggi è previsto questo evento in agenda.";
    emailSubject = `🔔 Promemoria evento di oggi: ${data.eventoTitolo}`;
  }

  const luogoLabel = data.eventoInSede
    ? `In Sede${data.eventoLuogo ? ` – ${data.eventoLuogo}` : ""}`
    : data.eventoLuogo || "";

  const luogoSection = luogoLabel
    ? `<p style="margin: 10px 0; font-size: 14px; color: #555;">
         <strong>📍 Luogo:</strong> ${luogoLabel}
       </p>`
    : "";

  const clienteSection = data.clienteNome
    ? `<p style="margin: 10px 0; font-size: 14px; color: #555;">
         <strong>🏢 Cliente:</strong> ${data.clienteNome}
       </p>`
    : "";

  const teamsSection =
    data.link_teams && action !== "cancelled"
      ? `<p style="margin: 10px 0; font-size: 14px; color: #555;">
           <strong>💻 Riunione Teams:</strong><br/>
           <a href="${data.link_teams}" target="_blank" rel="noopener noreferrer" style="color: #2563eb; text-decoration: none;">
             Partecipa alla riunione Teams
           </a>
         </p>`
      : "";

  const partecipantiSection =
    data.partecipantiNomi && data.partecipantiNomi.length > 0
      ? `
        <div style="margin: 15px 0;">
          <p style="margin: 0 0 8px 0; font-size: 14px; color: #333;">
            <strong>👥 Partecipanti:</strong>
          </p>
          <div style="font-size: 14px; color: #555; line-height: 1.6;">
            ${data.partecipantiNomi.map((nome) => `<div>• ${nome}</div>`).join("")}
          </div>
        </div>
      `
      : "";

  const descrizioneSection = data.eventoDescrizione
    ? `<div style="margin: 20px 0; padding: 15px; background-color: #f9f9f9; border-left: 4px solid #3b82f6; border-radius: 4px;">
         <p style="margin: 0; font-size: 14px; color: #333;">
           <strong>📝 Note:</strong><br/>
           ${data.eventoDescrizione}
         </p>
       </div>`
    : "";

  const headerColor =
    action === "updated"
      ? "#f59e0b"
      : action === "cancelled"
      ? "#ef4444"
      : action === "reminder"
      ? "#0f766e"
      : "#2563eb";

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 0; }
        .header { color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0; }
        .content { background-color: #ffffff; padding: 20px; border: none; }
        .footer { margin-top: 20px; padding-top: 20px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; text-align: center; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header" style="background: ${headerColor};">
          <h1 style="margin: 0; font-size: 28px;">${headerTitle}</h1>
          <p style="margin: 10px 0 0 0; font-size: 16px; opacity: 0.9;">${data.eventoTitolo}</p>
        </div>
        <div class="content">
          <p style="margin: 0 0 20px 0; font-size: 16px; color: #111;">
            ${introText}
          </p>

          <div style="background-color: #f3f4f6; padding: 20px; border-radius: 6px; margin: 20px 0;">
            <p style="margin: 10px 0; font-size: 14px; color: #555;">
              <strong>📅 Data:</strong> ${data.eventoData}
            </p>
            <p style="margin: 10px 0; font-size: 14px; color: #555;">
              <strong>⏰ Orario:</strong> ${data.eventoOraInizio} - ${data.eventoOraFine}
            </p>
            ${luogoSection}
            <p style="margin: 10px 0; font-size: 14px; color: #555;">
              <strong>👤 Responsabile:</strong> ${data.responsabileNome}
            </p>
            ${clienteSection}
            ${teamsSection}
          </div>

          ${partecipantiSection}
          ${descrizioneSection}

          <div style="margin-top: 30px; text-align: center;">
            <p style="margin: 0; font-size: 14px; color: #6b7280;">
              Accedi a Studio Manager Pro per visualizzare tutti i dettagli
            </p>
          </div>
        </div>
        <div class="footer">
          <p style="margin: 5px 0;">Studio Manager Pro - Sistema di Gestione Studio</p>
          <p style="margin: 5px 0;">Questa è una email automatica, non rispondere a questo messaggio.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
${headerTitle}

${data.eventoTitolo}

${introText}

Data: ${data.eventoData}
Orario: ${data.eventoOraInizio} - ${data.eventoOraFine}
${luogoLabel ? `Luogo: ${luogoLabel}` : ""}
Responsabile: ${data.responsabileNome}
${data.clienteNome ? `Cliente: ${data.clienteNome}` : ""}
${data.link_teams && action !== "cancelled" ? `Link Teams: ${data.link_teams}` : ""}
${data.partecipantiNomi?.length ? `Partecipanti: ${data.partecipantiNomi.join(", ")}` : ""}
${data.eventoDescrizione ? `Note: ${data.eventoDescrizione}` : ""}
  `.trim();

  return {
    subject: emailSubject,
    html,
    text,
  };
}

export async function sendEventNotification(
  data: EventEmailData & { microsoftConnectionId?: string; senderUserId?: string }
): Promise<{
  success: boolean;
  sent: number;
  failed: number;
  total: number;
  error?: string;
}> {
  try {
    console.log("📧 emailService.sendEventNotification - Building recipients list");

    const recipients: string[] = [];

    const isValidEmail = (email: string): boolean => {
      if (!email || typeof email !== "string") return false;

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) return false;

      const testDomains = ["prova", "test", "example", "xxx", "fake"];
      const domain = email.split("@")[1]?.toLowerCase();
      if (testDomains.some((test) => domain?.includes(test))) return false;

      return true;
    };

    if (isValidEmail(data.responsabileEmail)) {
      recipients.push(data.responsabileEmail);
    } else {
      return {
        success: false,
        sent: 0,
        failed: 0,
        total: 0,
        error: "Responsabile email is required and must be valid",
      };
    }

    if (data.partecipantiEmails && Array.isArray(data.partecipantiEmails)) {
      data.partecipantiEmails.forEach((email) => {
        if (isValidEmail(email) && !recipients.includes(email)) {
          recipients.push(email);
        }
      });
    }

    if (
      data.clienteEmail &&
      isValidEmail(data.clienteEmail) &&
      !recipients.includes(data.clienteEmail)
    ) {
      recipients.push(data.clienteEmail);
    }

    if (recipients.length === 0) {
      return {
        success: false,
        sent: 0,
        failed: 0,
        total: 0,
        error: "No valid email recipients",
      };
    }

    const built = buildEventNotificationHtml(data);

    let sent = 0;
    let failed = 0;

    for (let i = 0; i < recipients.length; i++) {
      const recipient = recipients[i];

     const result = await sendEmail({
  to: recipient,
  subject: built.subject,
  html: built.html,
  text: built.text,
  sendMode: "studio",
});

      if (result.success) {
        sent++;
      } else {
        failed++;
      }

      if (i < recipients.length - 1) {
        await sleep(300);
      }
    }

    return {
      success: sent > 0,
      sent,
      failed,
      total: recipients.length,
      error: failed > 0 ? `${failed} email non inviate` : undefined,
    };
  } catch (error) {
    console.error("💥 Error sending event notification:", error);
    return {
      success: false,
      sent: 0,
      failed: 0,
      total: 0,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

export async function triggerEventReminders(): Promise<{
  success: boolean;
  events_processed: number;
  reminders_sent: number;
  error?: string;
}> {
  try {
    const response = await fetch("/api/agenda/send-reminders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
    });

    const result = await response.json().catch(() => null);

    if (!response.ok) {
      return {
        success: false,
        events_processed: 0,
        reminders_sent: 0,
        error: result?.error || "Errore invocazione route promemoria",
      };
    }

    return {
      success: true,
      events_processed: Number(result?.processedGroups || 0),
      reminders_sent: Number(result?.updatedRows || 0),
    };
  } catch (error) {
    console.error("Error triggering reminders:", error);
    return {
      success: false,
      events_processed: 0,
      reminders_sent: 0,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

function escapeEmailHtml(value: string) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatMessageParagraphs(message: string) {
  return message
    .split("\n")
    .map((riga) => riga.trim())
    .filter(Boolean)
    .map(
      (riga) =>
        `<p style="margin:0 0 8px 0; font-family:Aptos, Arial, sans-serif; font-size:11pt;">${escapeEmailHtml(
          riga,
        )}</p>`,
    )
    .join("");
}

function buildStandardEmailTemplate(params: {
  variant: "internal" | "client" | "system";
  oggetto: string;
  messaggio: string;
  allegatiCount?: number;
}) {
  const badge =
    params.variant === "internal"
      ? `
        <div style="margin-bottom:16px;">
       <span style="
  display:inline-block;
  background:#dbeafe;
  color:#1d4ed8;
  font-size:13px;
  font-weight:700;
  padding:6px 12px;
  border-radius:999px;
  letter-spacing:0.4px;
  text-transform:uppercase;
">
  COMUNICAZIONE INTERNA
</span>
        </div>
      `
      : "";

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
</head>
<body style="margin:0; padding:0; background:#ffffff; font-family:Aptos, Arial, sans-serif; font-size:11pt; color:#111827;">
  <div style="max-width:700px; margin:0 auto; padding:18px 20px;">
  ${badge}

<h2 style="
  margin:0 0 20px 0;
  font-family:Aptos, Arial, sans-serif;
  font-size:28px;
  line-height:1.1;
  color:#111827;
  font-weight:800;
">
  ${escapeEmailHtml(params.oggetto)}
</h2>

<div style="font-family:Aptos, Arial, sans-serif; font-size:11pt; line-height:1.45;">
  ${formatMessageParagraphs(params.messaggio)}
</div>

    ${
      params.allegatiCount && params.allegatiCount > 0
        ? `<p style="margin:14px 0 0 0; font-family:Aptos, Arial, sans-serif; font-size:11pt; color:#6b7280;">Allegati: ${params.allegatiCount}</p>`
        : ""
    }
  </div>
</body>
</html>
`.trim();
}

export async function sendComunicazioneEmail(
  data: ComunicazioneEmailData
): Promise<{
  success: boolean;
  sent: number;
  failed: number;
  skipped: number;
  error?: string;
}> {
  try {
    const { supabase } = await import("@/lib/supabase/client");

    let recipients: { email: string; nome: string }[] = [];

 if (data.tipo === "singola") {
  if (data.destinatarioEmail?.trim()) {
    const emails=Array.from(new Set(data.destinatarioEmail.split(/[;,\s]+/).map(s=>s.trim().toLowerCase()).filter(Boolean)));
    if(emails.some(email=>!isValidEmailFormat(email))) return {success:false,sent:0,failed:0,skipped:emails.length,error:"Uno o più destinatari non sono validi."};
    recipients.push(...emails.map(email=>({email,nome:email})));
  } else if (data.destinatarioId) {
    const { data: cliente, error } = await supabase
      .from("tbclienti")
      .select("email, ragione_sociale")
      .eq("id", data.destinatarioId)
      .eq("attivo", true)
      .single();

    if (error || !cliente?.email) {
      return {
        success: false,
        sent: 0,
        failed: 0,
        skipped: 0,
        error: "Cliente non trovato o senza email",
      };
    }

    recipients.push({
      email: cliente.email,
      nome: cliente.ragione_sociale,
    });
  }
} else if (data.tipo === "newsletter") {
      const { data: clienti, error } = await supabase
        .from("tbclienti")
        .select("email, ragione_sociale")
        .eq("attivo", true)
        .eq("flag_mail_attivo", true)
        .eq("flag_mail_newsletter", true);

      if (error) {
        return {
          success: false,
          sent: 0,
          failed: 0,
          skipped: 0,
          error: error.message,
        };
      }

      recipients = (clienti || [])
        .filter((c) => c.email)
        .map((c) => ({ email: c.email as string, nome: c.ragione_sociale }));
    } else if (data.tipo === "scadenze") {
      const { data: clienti, error } = await supabase
        .from("tbclienti")
        .select("email, ragione_sociale")
        .eq("attivo", true)
        .eq("flag_mail_attivo", true)
        .eq("flag_mail_scadenze", true);

      if (error) {
        return {
          success: false,
          sent: 0,
          failed: 0,
          skipped: 0,
          error: error.message,
        };
      }

      recipients = (clienti || [])
        .filter((c) => c.email)
        .map((c) => ({ email: c.email as string, nome: c.ragione_sociale }));
    } else if (data.tipo === "interna") {
      if (data.destinatariIds && data.destinatariIds.length > 0) {
        const { data: utenti, error } = await supabase
          .from("tbutenti")
          .select("email, nome, cognome")
          .in("id", data.destinatariIds)
          .eq("attivo", true);

        if (error) {
          return {
            success: false,
            sent: 0,
            failed: 0,
            skipped: 0,
            error: error.message,
          };
        }

        recipients = (utenti || [])
          .filter((u) => u.email)
          .map((u) => ({
            email: u.email as string,
            nome: `${u.nome} ${u.cognome}`,
          }));
      } else {
        const { data: utenti, error } = await supabase
          .from("tbutenti")
          .select("email, nome, cognome")
          .eq("attivo", true);

        if (error) {
          return {
            success: false,
            sent: 0,
            failed: 0,
            skipped: 0,
            error: error.message,
          };
        }

        recipients = (utenti || [])
          .filter((u) => u.email)
          .map((u) => ({
            email: u.email as string,
            nome: `${u.nome} ${u.cognome}`,
          }));
      }
    }

    if (recipients.length === 0) {
      return {
        success: false,
        sent: 0,
        failed: 0,
        skipped: 0,
        error: "Nessun destinatario valido trovato",
      };
    }

    const cc = Array.from(new Set((data.cc || []).map(value => value.trim().toLowerCase()).filter(Boolean)))
      .filter(value => !recipients.some(r => r.email.toLowerCase() === value));
    if (cc.some(value => !isValidEmailFormat(value))) {
      return { success: false, sent: 0, failed: 0, skipped: 0, error: "Uno o più indirizzi CC non sono validi." };
    }
    if (data.tipo !== "singola" && cc.length) {
      return { success: false, sent: 0, failed: 0, skipped: 0, error: "Il campo CC è supportato solo per email singole." };
    }
    const validRecipients = recipients.filter((r) => isValidEmailFormat(r.email));
    const invalidRecipients = recipients.filter((r) => !isValidEmailFormat(r.email));

    if (validRecipients.length === 0) {
      return {
        success: false,
        sent: 0,
        failed: 0,
        skipped: invalidRecipients.length,
        error: "Nessuna email valida trovata",
      };
    }

const isHtmlMessage = data.messaggio.trim().startsWith("<");

const emailVariant =
  data.tipo === "interna" ? "internal" : "client";

let firmaHtml = "";

const currentUser = await getCurrentUserContext();

if (currentUser?.id) {
  const { data: utenteFirma } = await supabase
    .from("tbutenti")
    .select("nome, cognome, email, studio_id")
    .eq("id", currentUser.id)
    .maybeSingle();

  let studioFirma: any = null;

  if (utenteFirma?.studio_id) {
   const { data: studioData } = await supabase
  .from("tbstudio")
  .select("ragione_sociale, indirizzo, cap, citta, provincia, telefono, sito_web")
  .eq("id", utenteFirma.studio_id)
  .maybeSingle();

    studioFirma = studioData;
  }

 const { data: firmaTemplate } = await (supabase as any)
  .from("tbemail_template")
  .select("corpo")
  .eq("codice", "FIRMA_STANDARD")
  .eq("attivo", true)
  .maybeSingle();

  if (firmaTemplate?.corpo) {
    firmaHtml = firmaTemplate.corpo
      .replaceAll("[UTENTE_NOME]", utenteFirma?.nome || "")
      .replaceAll("[UTENTE_COGNOME]", utenteFirma?.cognome || "")
      .replaceAll("[UTENTE_EMAIL]", utenteFirma?.email || currentUser.email || "")
     .replaceAll("[STUDIO_NOME]", studioFirma?.ragione_sociale || "")
.replaceAll(
  "[STUDIO_INDIRIZZO]",
  [
    studioFirma?.indirizzo,
    studioFirma?.cap,
    studioFirma?.citta,
    studioFirma?.provincia,
  ]
    .filter(Boolean)
    .join(" - ")
)
.replaceAll("[STUDIO_TELEFONO]", studioFirma?.telefono || "")
.replaceAll("[STUDIO_SITO]", studioFirma?.sito_web || "");
  }
}

// Per le comunicazioni interne il mittente DEVE coincidere con l'utente autenticato.
    // Nessun fallback sul token dello studio o di un collega.
    if (data.tipo === "interna") {
      if (!currentUser?.id || !currentUser.microsoft_connection_id) {
        return {
          success: false, sent: 0, failed: 0, skipped: 0,
          error: "Connetti il tuo account Microsoft 365 personale prima di inviare comunicazioni interne.",
        };
      }

      try {
        const profile = await microsoftGraphService.graphApiCall<{
          mail?: string | null;
          userPrincipalName?: string | null;
        }>(currentUser.id, "/me?$select=mail,userPrincipalName", {
          method: "GET",
          microsoftConnectionId: currentUser.microsoft_connection_id,
        });

        const microsoftAddresses = [profile?.mail, profile?.userPrincipalName]
          .filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
          .map((value) => value.trim().toLowerCase());

        if (!microsoftAddresses.includes(currentUser.email.trim().toLowerCase())) {
          return {
            success: false, sent: 0, failed: 0, skipped: 0,
            error: "L'account Microsoft 365 connesso non corrisponde all'email dell'utente autenticato. Riconnetti il tuo account personale.",
          };
        }
      } catch (error) {
        return {
          success: false, sent: 0, failed: 0, skipped: 0,
          error: "Impossibile verificare il mittente Microsoft 365 personale. Controlla la connessione e riprova.",
        };
      }
    }

const htmlContent =
  (isHtmlMessage
    ? data.messaggio
    : buildStandardEmailTemplate({
        variant: emailVariant,
        oggetto: data.oggetto,
        messaggio: data.messaggio,
        allegatiCount: Array.isArray(data.allegati) ? data.allegati.length : 0,
      })) + (firmaHtml ? `<br><br>${firmaHtml}` : "");
    const textContent = `
${data.oggetto}

${data.messaggio}

${data.allegati ? "📎 Questa comunicazione contiene allegati" : ""}

---
Studio Manager Pro - Sistema Gestionale Integrato
Powered by ProWork Studio M
Questa è una email automatica, non rispondere a questo messaggio
    `.trim();

    let sent = 0;
    let failed = 0;

    const sendTogether=data.tipo==="singola" && validRecipients.length>1;
    const deliveryRecipients=sendTogether?validRecipients.slice(0,1):validRecipients;
    for (let i = 0; i < deliveryRecipients.length; i++) {
      const recipient = validRecipients[i];

      try {
        const result = await sendEmail({
          to: recipient.email,
          ...(sendTogether?{toMultiple:validRecipients.map(r=>r.email)}:{}),
          ...(cc.length ? { cc } : {}),
          subject: data.oggetto,
          html: htmlContent,
          text: textContent,
          microsoftConnectionId: data.tipo === "interna"
            ? currentUser!.microsoft_connection_id!
            : data.microsoftConnectionId,
          senderUserId: data.tipo === "interna" ? currentUser!.id : undefined,
          attachments: Array.isArray(data.allegati) ? data.allegati : [],
          sendMode: data.tipo === "interna" ? "user" : "studio",
        });

        if (result.success) {
          sent++;
        } else {
          failed++;
        }
      } catch {
        failed++;
      }

      if (i < deliveryRecipients.length - 1) {
        await sleep(500);
      }
    }

    return {
      success: sent > 0,
      sent,
      failed,
      skipped: invalidRecipients.length,
      error: failed > 0 ? `${failed} email non inviate` : undefined,
    };
  } catch (error) {
    console.error("💥 Errore generale invio comunicazione:", error);
    return {
      success: false,
      sent: 0,
      failed: 0,
      skipped: 0,
      error: error instanceof Error ? error.message : "Errore sconosciuto",
    };
  }
}

export const emailService = {
  sendEventNotification,
  triggerEventReminders,
  sendEmail,
  sendWelcomeEmail,
  sendPasswordResetEmail,
  sendComunicazioneEmail,
};
