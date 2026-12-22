import { db,mobileActor,problem,responseError } from "@/lib/smpMobileV2";
export async function POST(request:Request){
  try{
    const {profile}=await mobileActor(request);const b=await request.json();
    if(typeof b.token!=="string"||b.token.length<20||b.token.length>4096)throw problem("Token dispositivo non valido");
    if(b.action==="remove"){const {error}=await db.from("tbmobile_dispositivi").delete().eq("token",b.token).eq("utente_id",profile.id).eq("studio_id",profile.studio_id);if(error)throw error;}
    else if(b.action==="register"){const {error}=await db.from("tbmobile_dispositivi").upsert({token:b.token,utente_id:profile.id,studio_id:profile.studio_id,updated_at:new Date().toISOString()},{onConflict:"token"});if(error)throw error;}
    else throw problem("Azione non valida");
    return Response.json({success:true,push_configured:Boolean(process.env.SMP_FIREBASE_SERVICE_ACCOUNT_JSON)});
  }catch(e){return responseError(e)}
}
