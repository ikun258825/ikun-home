package cn.kongdang.jobs;

import android.content.*;
import android.net.Uri;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import java.net.URL;
import java.security.KeyStore;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

final class NativeServices {
    static final class InputError extends Exception {InputError(String m){super(m);}}
    private static final String KEY="jobs.local.credentials.v1";
    private final SharedPreferences config;
    NativeServices(Context c){config=c.getSharedPreferences("job_services",Context.MODE_PRIVATE);}
    private synchronized SecretKey master() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(ks.containsAlias(KEY))return (SecretKey)ks.getKey(KEY,null);
        KeyGenerator g=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return g.generateKey();
    }
    private static String encode(byte[] b){return Base64.encodeToString(b,Base64.NO_WRAP);}
    private static boolean aiEndpoint(String url){
        return "https://api.deepseek.com/chat/completions".equals(url)||
               "https://api.openai.com/v1/chat/completions".equals(url)||
               "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions".equals(url);
    }
    private synchronized void setSecret(String service,String secret,String endpoint)throws Exception{
        if(!service.equals("map")&&!service.equals("ai"))throw new InputError("未知服务");
        if(secret.isEmpty()){
            SharedPreferences.Editor editor=config.edit().remove(service);
            if("ai".equals(service))editor.remove("ai.provider");
            editor.apply();return;
        }
        if("ai".equals(service)&&!aiEndpoint(endpoint))throw new InputError("请先选择 AI 服务商");
        if(secret.length()>600||secret.contains("\n")||secret.contains("\r"))throw new InputError("密钥格式不正确");
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,master());
        cipher.updateAAD(service.getBytes(StandardCharsets.UTF_8));
        byte[] value=cipher.doFinal(secret.getBytes(StandardCharsets.UTF_8));
        SharedPreferences.Editor editor=config.edit().putString(service,encode(cipher.getIV())+"."+encode(value));
        if("ai".equals(service))editor.putString("ai.provider",endpoint);
        editor.apply();
    }
    private String secret(String k)throws Exception{
        String saved=config.getString(k,"");
        if(saved.isEmpty())throw new InputError("请先在偏好中设置服务密钥");
        String[] s=saved.split("\\.");
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,master(),new GCMParameterSpec(128,Base64.decode(s[0],0)));
        cipher.updateAAD(k.getBytes(StandardCharsets.UTF_8));
        return new String(cipher.doFinal(Base64.decode(s[1],0)),StandardCharsets.UTF_8);
    }
    private JSONObject status()throws JSONException{
        return new JSONObject().put("map",config.contains("map")).put("ai",config.contains("ai"));
    }
    Object run(String op,JSONObject a)throws Exception{
        if(op.equals("secrets"))return status();
        if(op.equals("wipe")){config.edit().clear().apply();return status();}
        if(op.equals("setSecret")){
            setSecret(a.getString("service"),a.getString("secret").trim(),a.optString("endpoint")); return status();
        }
        if(op.equals("amap")){
            String path=a.getString("path");
            if(!Arrays.asList("/v3/place/text","/v3/geocode/geo","/v3/geocode/regeo","/v3/direction/transit/integrated",
                "/v3/direction/walking","/v4/direction/bicycling").contains(path))throw new InputError("地图请求无效");
            Uri.Builder u=new Uri.Builder().scheme("https").authority("restapi.amap.com").path(path);
            JSONObject params=a.getJSONObject("params");
            for(Iterator<String> it=params.keys();it.hasNext();){
                String k=it.next();if(!k.equals("key"))u.appendQueryParameter(k,params.getString(k));
            }
            u.appendQueryParameter("key",secret("map"));
            return request(u.build().toString(),null,null);
        }
        if(op.equals("ai")){
            String endpoint=a.getString("endpoint");
            // The token is bound to the provider selected by the user, never to an imported URL.
            String token;
            synchronized(this){
                if(!aiEndpoint(endpoint)||!endpoint.equals(config.getString("ai.provider","")))
                    throw new InputError("请在偏好中重新设置所选服务的密钥");
                token=secret("ai");
            }
            JSONObject body=a.getJSONObject("body");
            if(body.toString().length()>64000)throw new InputError("本次文字过多，请分批选择");
            return request(endpoint,body,token);
        }
        throw new InputError("未知服务");
    }
    private JSONObject request(String url,JSONObject body,String token)throws Exception{
        HttpsURLConnection conn=(HttpsURLConnection)new URL(url).openConnection();
        conn.setConnectTimeout(12000);conn.setReadTimeout(body==null?18000:50000);
        conn.setInstanceFollowRedirects(false);conn.setUseCaches(false);
        try{
            if(body!=null){
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type","application/json; charset=utf-8");
                conn.setRequestProperty("Authorization","Bearer "+token);
                conn.setDoOutput(true);
                try(OutputStream o=conn.getOutputStream()){o.write(body.toString().getBytes(StandardCharsets.UTF_8));}
            }
            int status=conn.getResponseCode();
            if(status<200||status>=300)throw new InputError("服务返回 "+status+"，请检查密钥、额度或稍后再试");
            try(InputStream input=conn.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] block=new byte[8192];int n;
                while((n=input.read(block))!=-1){
                    if(out.size()+n>2*1024*1024)throw new InputError("服务返回数据过大");
                    out.write(block,0,n);
                }
                return new JSONObject(out.toString("UTF-8"));
            }
        }finally{conn.disconnect();}
    }
}
