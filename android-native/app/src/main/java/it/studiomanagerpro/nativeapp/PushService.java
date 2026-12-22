package it.studiomanagerpro.nativeapp;
import android.app.*;
import android.content.*;
import android.os.Build;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import org.json.JSONObject;

public class PushService extends FirebaseMessagingService {
    private static final String PREF="smp_push";
    private static final String CHANNEL="smp_messages";
    public static String getDeviceToken(Context c){return c.getSharedPreferences(PREF,0).getString("device","");}
    public static boolean isConfigured(Context c){return c.getSharedPreferences(PREF,0).getBoolean("registered",false);}
    public static void start(Context c,String user){
        Context app=c.getApplicationContext();
        if(FirebaseApp.initializeApp(app)==null)return;
        app.getSharedPreferences(PREF,0).edit().putString("user",user).apply();
        FirebaseMessaging.getInstance().getToken().addOnSuccessListener(t->register(app,t));
    }
    public static void stop(Context c){
        c.getSharedPreferences(PREF,0).edit().remove("user").putBoolean("registered",false).apply();
        if(!FirebaseApp.getApps(c).isEmpty())FirebaseMessaging.getInstance().deleteToken();
        ((NotificationManager)c.getSystemService(NOTIFICATION_SERVICE)).cancelAll();
    }
    private static void register(Context c,String token){
        String user=c.getSharedPreferences(PREF,0).getString("user","");
        if(user.isEmpty())return;
        c.getSharedPreferences(PREF,0).edit().putString("device",token).apply();
        new Thread(()->{
            try{
                SupabaseClient.initialize(c);String auth=SupabaseClient.accessToken();if(auth.isEmpty())return;
                JSONObject r=SupabaseClient.apiPost(auth,"/api/mobile/v2/dispositivi",new JSONObject().put("action","register").put("token",token));
                if(user.equals(c.getSharedPreferences(PREF,0).getString("user","")))c.getSharedPreferences(PREF,0).edit().putBoolean("registered",r.optBoolean("success")&&r.optBoolean("push_configured")).apply();
            }catch(Exception ignored){}
        }).start();
    }
    @Override public void onNewToken(String token){register(getApplicationContext(),token);}
    @Override public void onMessageReceived(RemoteMessage message){
        String user=getSharedPreferences(PREF,0).getString("user","");
        if(user.isEmpty()||!user.equals(message.getData().get("user_id")))return;
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=getPackageManager().PERMISSION_GRANTED)return;
        NotificationManager nm=(NotificationManager)getSystemService(NOTIFICATION_SERVICE);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Messaggi SMP",NotificationManager.IMPORTANCE_HIGH));
        String kind=message.getData().get("kind"),target=message.getData().get("entity");
        Intent intent=new Intent(this,MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("smp_kind",kind).putExtra("smp_target",target);
        int id=(kind+":"+target).hashCode();
        PendingIntent pi=PendingIntent.getActivity(this,id,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        nm.notify(id,new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.ic_dialog_email).setContentTitle("swap".equals(kind)?"Cambio presenze SMP":"Nuovo messaggio SMP").setContentText("Apri SMP Mobile per consultare la notifica.").setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).setContentIntent(pi).build());
    }
}
