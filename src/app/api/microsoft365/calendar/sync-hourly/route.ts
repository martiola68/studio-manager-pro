import { after, NextResponse } from "next/server";
import { performCalendarSync } from "@/pages/api/microsoft365/calendar/sync-cron";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Cron-job.org: rispondi subito e lascia terminare il lavoro a Vercel.
async function handler(request: Request) {
  const secret = process.env.CRON_SECRET;
  const received = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1] ||
    new URL(request.url).searchParams.get("secret");
  if (!secret || received !== secret) return NextResponse.json({ok:false,error:"Non autorizzato"},{status:401});
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return NextResponse.json({ok:false,error:"Solo produzione"},{status:403});
  after(async () => {
    try {
      const result = await performCalendarSync();
      const body = result.body;
      if ("perUser" in body && body.perUser) {
        const failed = body.perUser.filter(user=>!user.ok).length;
        console.info("[agenda-hourly]",JSON.stringify({users:body.users_processed, events:body.totalSaved, failed, errors:body.errors?.length || 0}));
        if (failed || body.errors?.length) console.error("[agenda-hourly] Sincronizzazione parziale");
      } else {
        console.error("[agenda-hourly] Sincronizzazione non riuscita");
      }
    } catch { console.error("[agenda-hourly] Sincronizzazione non riuscita"); }
  });
  return NextResponse.json({ok:true,accepted:true,message:"Sincronizzazione agenda avviata"},{status:202,headers:{"Cache-Control":"no-store"}});
}
export const GET=handler;
export const POST=handler;
