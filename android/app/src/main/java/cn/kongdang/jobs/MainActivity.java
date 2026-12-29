package cn.kongdang.jobs;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.database.Cursor;
import android.graphics.Color;
import android.location.*;
import android.net.Uri;
import android.os.*;
import android.provider.OpenableColumns;
import android.view.*;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;

public final class MainActivity extends Activity {
    static final int FILES=10, PORTAL=11, PERMISSIONS=12;
    static final String HOST="appassets.androidplatform.net";
    static final String ROOT="https://"+HOST+"/";
    static final String WAITING="waitingForImport";
    private final Handler main=new Handler(Looper.getMainLooper());
    private final ExecutorService io=Executors.newFixedThreadPool(3);
    private WebView web;
    private final Map<String,Uri> shared=new ConcurrentHashMap<>();
    private final LinkedHashMap<String,Uri> queue=new LinkedHashMap<>();
    private ValueCallback<Uri[]> picker;
    private String courseCallback, locationCallback;
    private LocationManager locations;
    private LocationListener listener;
    private NativeServices services;
    private boolean alive=true,ready=false;

    static void insets(Activity activity, View root) {
        if(Build.VERSION.SDK_INT>=30) {
            activity.getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v,i)->{
                android.graphics.Insets b=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                v.setPadding(b.left,b.top,b.right,b.bottom);return WindowInsets.CONSUMED;
            });
        }
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        services=new NativeServices(this);
        locations=(LocationManager)getSystemService(LOCATION_SERVICE);
        FrameLayout root=new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(242,247,245));
        insets(this,root);setContentView(root);
        if(state==null)receive(getIntent());
        else {
            ArrayList<Uri> waiting=state.getParcelableArrayList(WAITING);
            if(waiting!=null)for(Uri u:waiting)if(accepted(u)&&queue.size()<16)
                queue.put(UUID.randomUUID().toString(),u);
        }
        try{web=new WebView(this);}catch(RuntimeException missing){
            showRecovery(root);return;
        }
        root.addView(web,new FrameLayout.LayoutParams(-1,-1));
        web.setBackgroundColor(Color.rgb(242,247,245));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings w=web.getSettings();
        w.setJavaScriptEnabled(true); w.setDomStorageEnabled(true);
        w.setAllowFileAccess(false);w.setAllowContentAccess(false);
        w.setJavaScriptCanOpenWindowsAutomatically(false);
        w.setSupportMultipleWindows(false);
        w.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        w.setGeolocationEnabled(false);
        w.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(picker!=null)picker.onReceiveValue(null);
                picker=cb;
                Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);i.setType("*/*");
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try {startActivityForResult(i,FILES);}
                catch(ActivityNotFoundException e){picker=null;cb.onReceiveValue(null);toast("未找到系统文件选择器");}
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail){
                ready=false;
                root.removeView(v);
                web=null;
                v.destroy();
                showRecovery(root);
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                Uri u=r.getUrl();
                if("https".equals(u.getScheme())&&HOST.equals(u.getHost())&&"GET".equals(r.getMethod())){
                    String path=u.getPath();
                    if(path!=null&&!path.contains("..")&&!path.contains("\\")&&path.startsWith("/")){
                        String file=path.substring(1);
                        try{
                            if(file.startsWith("inbox/")){
                                Uri item=shared.remove(file.substring(6));
                                if(item!=null){
                                    InputStream stream=getContentResolver().openInputStream(item);
                                    if(stream!=null)return response("application/zip",new SharedInput(stream));
                                }
                            }else{
                                String mime=file.endsWith(".js")?"application/javascript":file.endsWith(".css")?"text/css":
                                  file.endsWith(".html")?"text/html":file.endsWith(".svg")?"image/svg+xml":file.endsWith(".woff2")?"font/woff2":"application/octet-stream";
                                return response(mime,getAssets().open(file,AssetManager.ACCESS_STREAMING));
                            }
                        }catch(Exception ignored){}
                    }
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
            }
        });
        web.addJavascriptInterface(new Bridge(),"LocalAndroid");

        web.loadUrl(ROOT+"index.html");
    }
    private void showRecovery(FrameLayout root){
        LinearLayout card=new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);card.setGravity(Gravity.CENTER);
        int margin=(int)(getResources().getDisplayMetrics().density*32);
        card.setPadding(margin,margin,margin,margin);
        TextView message=new TextView(this);message.setTextSize(16);
        message.setTextColor(Color.rgb(17,49,43));message.setGravity(Gravity.CENTER);
        message.setText("系统网页组件未能继续运行。已保存的岗位和课表仍在本机。请重试，或更新 Android 系统 WebView 后重新打开。");
        card.addView(message);
        Button restart=new Button(this);restart.setText("重新打开兼职助手");
        restart.setTextColor(Color.rgb(0,112,88));restart.setOnClickListener(v->recreate());card.addView(restart);
        root.addView(card,new FrameLayout.LayoutParams(-1,-1));
    }
    // Some Android file providers omit SIZE. Stop streaming at the same cap as the UI.
    private static final class SharedInput extends FilterInputStream {
        private long remaining=64L*1024L*1024L;
        SharedInput(InputStream input){super(input);}
        @Override public int read() throws IOException {
            int value=super.read();
            if(value!=-1&&--remaining<0)throw new IOException("File exceeds 64 MiB");
            return value;
        }
        @Override public int read(byte[] dst,int off,int count)throws IOException{
            if(count==0)return 0;
            if(remaining<=0)return read();
            int n=in.read(dst,off,(int)Math.min(count,remaining));
            if(n>0)remaining-=n;
            return n;
        }
    }
    static WebResourceResponse response(String mime,InputStream input){
        WebResourceResponse r=new WebResourceResponse(mime,mime.startsWith("application/zip")?null:"UTF-8",input);
        Map<String,String> h=new HashMap<>(); h.put("Cache-Control","no-store");h.put("X-Content-Type-Options","nosniff");r.setResponseHeaders(h);
        return r;
    }
    @Override protected void onNewIntent(Intent i){super.onNewIntent(i);setIntent(i);receive(i);}
    // Retain only files the local page has not opened. A renderer restart must
    // not lose a newly shared file or re-import a batch that was already read.
    @Override protected void onSaveInstanceState(Bundle state){
        super.onSaveInstanceState(state);
        LinkedHashSet<Uri> waiting=new LinkedHashSet<>(queue.values());
        for(Uri u:shared.values())if(waiting.size()<16)waiting.add(u);
        if(!waiting.isEmpty())state.putParcelableArrayList(WAITING,new ArrayList<>(waiting));
    }
    private static boolean accepted(Uri u){return u!=null&&"content".equals(u.getScheme())&&u.getAuthority()!=null;}
    private void receive(Intent i){
        if(i==null||!(Intent.ACTION_SEND.equals(i.getAction())||Intent.ACTION_VIEW.equals(i.getAction())||Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())))return;
        Set<Uri> items=new LinkedHashSet<>();
        try{
            if(i.getData()!=null)items.add(i.getData());
            if(Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())){
                ArrayList<Uri> list=i.getParcelableArrayListExtra(Intent.EXTRA_STREAM);if(list!=null)items.addAll(list);
            }else if(i.hasExtra(Intent.EXTRA_STREAM))items.add(i.getParcelableExtra(Intent.EXTRA_STREAM));
            ClipData clip=i.getClipData();
            if(clip!=null)for(int n=0;n<Math.min(clip.getItemCount(),24);n++)items.add(clip.getItemAt(n).getUri());
            for(Uri u:items)if(accepted(u)&&queue.size()<16)queue.put(UUID.randomUUID().toString(),u);
        }catch(RuntimeException e){toast("无法读取分享内容，请改用首页「导入 ZIP」");}
        if(queue.isEmpty()){toast("请在微信中分享 ZIP 文件");return;}
        if(ready)notifyFiles();
    }
    private void notifyFiles(){
        if(queue.isEmpty())return;
        Map<String,Uri> snapshot=new LinkedHashMap<>(queue); queue.clear();
        shared.putAll(snapshot);
        io.execute(()->{
            JSONArray items=new JSONArray();
            for(Map.Entry<String,Uri> pair:snapshot.entrySet()){
                String name="微信聊天记录.zip";long bytes=0;
                try(Cursor c=getContentResolver().query(pair.getValue(),new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE},null,null,null)){
                    if(c!=null&&c.moveToFirst()){
                        int n=c.getColumnIndex(OpenableColumns.DISPLAY_NAME),b=c.getColumnIndex(OpenableColumns.SIZE);
                        if(n>=0&&!c.isNull(n))name=c.getString(n);
                        if(b>=0&&!c.isNull(b))bytes=c.getLong(b);
                    }
                }catch(Exception ignored){}
                try{items.put(new JSONObject().put("name",name).put("bytes",bytes).put("id",pair.getKey()));}catch(JSONException ignored){}
                main.postDelayed(()->shared.remove(pair.getKey()),180000);
            }
            script("window.receiveAndroidFiles("+items+");");
        });
    }
    private void script(String js){main.post(()->{if(alive&&web!=null)web.evaluateJavascript(js,null);});}
    void toast(String msg){Toast.makeText(this,msg,Toast.LENGTH_SHORT).show();}
    void reply(String key,Object value,String error){
        if(key==null)return;
        try{
            JSONObject response=new JSONObject().put("key",key).put("value",value).put("error",error);
            script("window.nativeAnswer("+response+");");
        }catch(Exception ignored){}
    }
    private class Bridge {
        @JavascriptInterface public void submit(String key,String op,String json){
            if(key==null||key.length()>100||op==null||json==null||json.length()>180000)return;
            main.post(()->{
                if(!alive)return;
                try{
                    JSONObject a=new JSONObject(json);
                    switch(op){
                        case "ready": ready=true;notifyFiles();reply(key,true,null);break;
                        case "copy":
                            ClipboardManager clipboard=(ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
                            clipboard.setPrimaryClip(ClipData.newPlainText("招聘信息",a.getString("text")));reply(key,true,null);break;
                        case "mapOpen":{
                            Uri u=Uri.parse(a.getString("url"));
                            if(!"https".equals(u.getScheme())||!"uri.amap.com".equals(u.getHost()))throw new IllegalArgumentException();
                            startActivity(new Intent(Intent.ACTION_VIEW,u));reply(key,true,null);break;
                        }
                        case "portal":{
                            String url=a.getString("url");
                            if(!PortalActivity.validEntry(url)){reply(key,null,"请填写学校官网的 HTTPS 地址");break;}
                            if(courseCallback!=null){reply(key,null,"请先完成上次导入");break;}
                            courseCallback=key;
                            startActivityForResult(new Intent(MainActivity.this,PortalActivity.class).putExtra("url",url),PORTAL);break;
                        }
                        case "locate":beginLocation(key);break;
                        case "geocode":
                            io.execute(()->geocode(key,a.optString("place")));break;
                        case "setSecret": case "secrets": case "amap": case "ai":case "wipe":
                            io.execute(()->{
                                try{reply(key,services.run(op,a),null);}
                                catch(NativeServices.InputError e){reply(key,null,e.getMessage());}
                                catch(Exception e){reply(key,null,"服务暂时无法连接，请检查网络或密钥，仍可手动填写");}
                            });break;
                        default:reply(key,null,"没有此操作");
                    }
                }catch(Exception e){reply(key,null,"操作未完成，请重试");}
            });
        }
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==FILES&&picker!=null){
            ValueCallback<Uri[]> cb=picker;picker=null;List<Uri> items=new ArrayList<>();
            if(result==RESULT_OK&&data!=null){
                if(accepted(data.getData()))items.add(data.getData());
                ClipData clip=data.getClipData();
                if(clip!=null)for(int i=0;i<Math.min(clip.getItemCount(),16);i++){
                    Uri u=clip.getItemAt(i).getUri();if(accepted(u)&&!items.contains(u))items.add(u);
                }
            }
            cb.onReceiveValue(items.isEmpty()?null:items.toArray(new Uri[0]));
        }else if(code==PORTAL){
            String html=result==RESULT_OK&&data!=null?data.getStringExtra("table"):null;
            reply(courseCallback,html==null?"":html,null);courseCallback=null;
        }
    }
    private void geocode(String key,String label){
        JSONArray result=new JSONArray();
        if(Geocoder.isPresent()&&!label.isEmpty()&&label.length()<200){
            try{
                List<Address> list=new Geocoder(this,Locale.SIMPLIFIED_CHINESE).getFromLocationName(label,7);
                if(list!=null)for(Address x:list)if(x.hasLatitude()&&x.hasLongitude()){
                    String name=x.getFeatureName(),address=x.getAddressLine(0);
                    result.put(new JSONObject().put("lat",x.getLatitude()).put("lon",x.getLongitude()).put("name",name==null?label:name).put("address",address==null?label:address));
                }
            }catch(Exception ignored){}
        }
        reply(key,result,null);
    }
    private boolean locationAllowed(){return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED||
        checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED;}
    private void beginLocation(String key){
        if(locationCallback!=null){reply(key,null,"正在获取定位");return;}
        locationCallback=key;
        if(!locationAllowed())requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},PERMISSIONS);
        else requestFix();
    }
    @Override public void onRequestPermissionsResult(int code,String[] p,int[] r){
        super.onRequestPermissionsResult(code,p,r);
        if(code==PERMISSIONS&&locationCallback!=null){
            if(locationAllowed())requestFix();
            else finishFix(null,"未开启定位，可以手填出发点");
        }
    }
    private final Runnable locationTimeout=()->finishFix(null,"暂未获取位置，请打开定位服务或手动选择出发点");
    private void requestFix(){
        listener=new LocationListener(){
            @Override public void onLocationChanged(Location x){if(x!=null)finishFix(x,null);}
            @Override public void onStatusChanged(String s,int i,Bundle b){}
            @Override public void onProviderEnabled(String s){}
            @Override public void onProviderDisabled(String s){}
        };
        int count=0;
        for(String provider:new String[]{LocationManager.NETWORK_PROVIDER,LocationManager.GPS_PROVIDER}){
            try{
                if(!locations.isProviderEnabled(provider))continue;
                Location recent=locations.getLastKnownLocation(provider);
                if(recent!=null&&SystemClock.elapsedRealtimeNanos()-recent.getElapsedRealtimeNanos()<90000000000L&&recent.getAccuracy()<=150){finishFix(recent,null);return;}
                locations.requestSingleUpdate(provider,listener,Looper.getMainLooper());count++;
            }catch(Exception ignored){}
        }
        if(count==0)finishFix(null,"请开启手机定位服务，或手动输入校园地址");
        else main.postDelayed(locationTimeout,18000);
    }
    private void finishFix(Location x,String error){
        main.removeCallbacks(locationTimeout);
        if(listener!=null)try{locations.removeUpdates(listener);}catch(Exception ignored){}
        listener=null;
        if(locationCallback==null)return;
        JSONObject result=new JSONObject();
        try{if(x!=null)result.put("lat",x.getLatitude()).put("lon",x.getLongitude()).put("accuracy",Math.round(x.getAccuracy()));}
        catch(Exception e){error="无法读取定位";}
        reply(locationCallback,result,error);locationCallback=null;
    }
    @Override protected void onStop(){super.onStop();if(listener!=null)finishFix(null,"已停止本次定位");}
    @Override public void onBackPressed(){
        if(!ready){super.onBackPressed();return;}
        web.evaluateJavascript("window.onPhoneBack&&window.onPhoneBack()",handled->{
            if(!"true".equals(handled))moveTaskToBack(true);
        });
    }
    @Override protected void onDestroy(){
        alive=false;
        if(picker!=null)picker.onReceiveValue(null);
        finishFix(null,null);
        main.removeCallbacksAndMessages(null);
        io.shutdownNow();
        if(web!=null){
            if(web.getParent() instanceof ViewGroup)((ViewGroup)web.getParent()).removeView(web);
            web.removeJavascriptInterface("LocalAndroid");
            web.destroy();web=null;
        }
        super.onDestroy();
    }
}
