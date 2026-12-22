package it.studiomanagerpro.nativeapp;

import android.net.Uri;
import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class SupabaseClient {
    public static final String BASE = "https://ngeltlygytupgdjiagve.supabase.co";
    public static final String KEY = "sb_publishable_w5pmFJOsxUmHL6L6xFWAfQ_3Fq9vUAB";

    private static SessionVault vault;
    private static volatile String currentAccess="",currentRefresh="";
    public static synchronized void initialize(Context context){
        if(vault!=null)return;
        vault=new SessionVault(context);
        try{JSONObject j=new JSONObject(vault.read());currentAccess=j.optString("access_token");currentRefresh=j.optString("refresh_token");}catch(Exception ignored){}
    }
    public static synchronized void keepSession(JSONObject auth)throws Exception{
        String a=auth.optString("access_token"),r=auth.optString("refresh_token");
        if(a.isEmpty()||r.isEmpty())throw new IOException("Sessione incompleta");
        vault.save(new JSONObject().put("access_token",a).put("refresh_token",r).toString());currentAccess=a;currentRefresh=r;
    }
    public static String accessToken(){return currentAccess;}
    public static synchronized void clearSession(){currentAccess="";currentRefresh="";if(vault!=null)vault.clear();}
    private static synchronized String refresh(String failed)throws Exception{
        if(!currentAccess.isEmpty()&&!currentAccess.equals(failed))return currentAccess;
        if(currentRefresh.isEmpty())throw new IOException("Sessione scaduta: accedi nuovamente.");
        JSONObject body=new JSONObject().put("refresh_token",currentRefresh);
        JSONObject result=requestObject("POST",BASE+"/auth/v1/token?grant_type=refresh_token",null,body.toString());
        keepSession(result);return currentAccess;
    }

    public static JSONObject login(String email, String password) throws Exception {
        JSONObject body = new JSONObject().put("email", email).put("password", password);
        return requestObject("POST", BASE + "/auth/v1/token?grant_type=password", null, body.toString());
    }

    public static JSONArray select(String token, String table, String query) throws Exception {
        String url = BASE + "/rest/v1/" + table + "?" + query;
        String raw = requestRaw("GET", url, token, null, null);
        return new JSONArray(raw);
    }

    public static JSONObject upsert(String token, String table, JSONObject body) throws Exception {
        String url = BASE + "/rest/v1/" + table + "?on_conflict=utente_id,data_presenza";
        String raw = requestRaw("POST", url, token, body.toString(), "resolution=merge-duplicates,return=representation");
        JSONArray arr = new JSONArray(raw);
        if(arr.length()==0)throw new IOException("Il database non ha confermato il salvataggio");
        return arr.getJSONObject(0);
    }

    public static JSONObject insert(String token, String table, JSONObject body) throws Exception {
        String url = BASE + "/rest/v1/" + table;
        String raw = requestRaw("POST", url, token, body.toString(), "return=representation");
        JSONArray arr = new JSONArray(raw);
        return arr.length() > 0 ? arr.getJSONObject(0) : body;
    }

    public static JSONObject apiPost(String token, String path, JSONObject body) throws Exception {
        String raw = requestRaw("POST", "https://studio-manager-pro.vercel.app" + path, token, body == null ? "{}" : body.toString(), null);
        return new JSONObject(raw);
    }

    public static JSONObject apiGet(String token, String path) throws Exception {
        String raw = requestRaw("GET", "https://studio-manager-pro.vercel.app" + path, token, null, null);
        return new JSONObject(raw);
    }

    public static void update(String token, String table, String query, JSONObject body) throws Exception {
        requestRaw("PATCH", BASE + "/rest/v1/" + table + "?" + query, token, body.toString(), "return=minimal");
    }

    private static JSONObject requestObject(String method, String url, String token, String body) throws Exception {
        return new JSONObject(requestRaw(method, url, token, body, null));
    }

    private static String requestRaw(String method, String url, String token, String body, String prefer) throws Exception {
        String actual=token==null?null:(!currentAccess.isEmpty()?currentAccess:token);
        try{return requestOnce(method,url,actual,body,prefer);}
        catch(HttpFailure ex){if(ex.status==401&&actual!=null&&!currentRefresh.isEmpty())return requestOnce(method,url,refresh(actual),body,prefer);throw ex;}
    }
    private static final class HttpFailure extends IOException {
        final int status;HttpFailure(int status,String body){super("HTTP "+status+": "+body);this.status=status;}
    }
    private static String requestOnce(String method, String url, String token, String body, String prefer) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod(method);
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        c.setRequestProperty("apikey", KEY);
        c.setRequestProperty("Accept", "application/json");
        if (token != null && !token.isEmpty()) c.setRequestProperty("Authorization", "Bearer " + token);
        if (prefer != null) c.setRequestProperty("Prefer", prefer);
        if (body != null) {
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            try (OutputStream os = c.getOutputStream()) {
                os.write(body.getBytes(StandardCharsets.UTF_8));
            }
        }
        int code = c.getResponseCode();
        InputStream is = code >= 200 && code < 300 ? c.getInputStream() : c.getErrorStream();
        StringBuilder sb = new StringBuilder();
        if (is != null) try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            String line; while ((line = br.readLine()) != null) sb.append(line);
        }
        String raw = sb.toString();
        if (code < 200 || code >= 300) throw new HttpFailure(code,raw);
        return raw.isEmpty() ? "{}" : raw;
    }

    public static String eq(String value) {
        return Uri.encode(value == null ? "" : value);
    }
}

