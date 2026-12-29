package cn.kongdang.jobs;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import org.json.JSONTokener;
import java.util.Locale;

/** Isolated user-driven school browser. No JavaScript interface and no password fields read. */
public final class PortalActivity extends Activity {
    private WebView browser;
    private String schoolHost;
    private TextView urlBar;
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private Button button(String label){
        Button b=new Button(this);b.setText(label);b.setTextSize(15);b.setTextColor(Color.rgb(0,108,83));b.setAllCaps(false);
        b.setBackgroundColor(Color.WHITE);b.setTypeface(Typeface.DEFAULT_BOLD);return b;
    }
    static boolean validEntry(String url){
        Uri u=Uri.parse(url);
        return "https".equals(u.getScheme())&&u.getUserInfo()==null&&u.getPort()==-1&&u.getHost()!=null&&u.getHost().matches("[A-Za-z0-9.-]+\\.edu\\.cn")&&!url.contains("\\");
    }
    private boolean allowed(Uri u){
        String host=u.getHost();
        if(host==null||u.getUserInfo()!=null||u.getPort()!=-1||u.toString().contains("\\"))return false;
        if(host.equals("www.gdjw.zjut.edu.cn")&&schoolHost.endsWith(".zjut.edu.cn")&&"http".equals(u.getScheme()))
            return u.getPath()!=null&&(u.getPath().startsWith("/sso/")||u.getPath().startsWith("/jwglxt/"));
        return "https".equals(u.getScheme())&&(host.equals(schoolHost)||
            (schoolHost.endsWith(".zjut.edu.cn")&&host.endsWith(".zjut.edu.cn")));
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        String url=getIntent().getStringExtra("url");
        if(url==null||!validEntry(url)){finish();return;}
        schoolHost=Uri.parse(url).getHost();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);MainActivity.insets(this,root);setContentView(root);
        LinearLayout top=new LinearLayout(this);top.setGravity(Gravity.CENTER_VERTICAL);
        Button close=button("关闭");close.setOnClickListener(v->finish());top.addView(close,new LinearLayout.LayoutParams(dp(68),dp(48)));
        urlBar=new TextView(this);urlBar.setTextSize(13);urlBar.setTextColor(Color.rgb(36,80,68));urlBar.setText(schoolHost);
        top.addView(urlBar,new LinearLayout.LayoutParams(0,-2,1));Button reload=button("刷新");
        reload.setOnClickListener(v->browser.reload());top.addView(reload,new LinearLayout.LayoutParams(dp(68),dp(48)));root.addView(top);
        browser=new WebView(this);root.addView(browser,new LinearLayout.LayoutParams(-1,0,1));
        TextView hint=new TextView(this);
        hint.setText("登录学校官网 → 信息查询 → 学生课表查询，选好学期并显示整张课表后再读取。");
        hint.setTextSize(13);hint.setTextColor(Color.rgb(63,89,83));hint.setPadding(dp(14),dp(10),dp(14),dp(10));root.addView(hint);
        Button read=button("读取当前课表");read.setBackgroundColor(Color.rgb(0,112,88));read.setTextColor(Color.WHITE);
        read.setOnClickListener(v->readTables());root.addView(read,new LinearLayout.LayoutParams(-1,dp(52)));
        WebSettings s=browser.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setGeolocationEnabled(false);
        s.setSaveFormData(false);s.setSupportMultipleWindows(false);s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setBuiltInZoomControls(true);s.setDisplayZoomControls(false);s.setUseWideViewPort(true);s.setLoadWithOverviewMode(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        browser.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        browser.setWebViewClient(new WebViewClient(){
            @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){
                if(v.getParent() instanceof ViewGroup)((ViewGroup)v.getParent()).removeView(v);
                browser=null;v.destroy();
                msg("系统网页组件已关闭，请重试，或选择课表文件");finish();return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest r){
                if(allowed(r.getUrl()))return false;
                if(r.isForMainFrame())msg("该链接不在当前学校范围内，可改用课表文件");
                return true;
            }
            @Override public void onPageStarted(WebView v,String page,android.graphics.Bitmap icon){
                Uri u=Uri.parse(page);
                if(!allowed(u)){v.stopLoading();msg("已停止打开非学校网址");return;}
                boolean secure="https".equals(u.getScheme());
                urlBar.setText(secure?u.getHost():"HTTP · "+u.getHost()+"\n请勿在此页填写密码");
                urlBar.setTextColor(secure?Color.rgb(30,75,65):Color.rgb(159,76,0));
            }
            @Override public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){
                if(r.isForMainFrame())msg("学校页面未打开，请检查校园网络，或导入课表文件");
            }
        });
        browser.setDownloadListener((u,ua,disposition,mime,len)->msg("如需导出文件，请在系统浏览器中下载，再从「课表文件」导入"));
        browser.loadUrl(url);
    }
    private void msg(String text){Toast.makeText(this,text,Toast.LENGTH_LONG).show();}
    private void readTables(){
        String page=browser.getUrl();
        if(page==null||!allowed(Uri.parse(page))||"oauth.zjut.edu.cn".equals(Uri.parse(page).getHost())){
            msg("请先打开个人课表页");return;
        }
        // Copy only timetable labels and text, excluding controls, scripts, links and login data.
        String code="(function(){var result=[],seen=[];function go(d,depth){if(!d||depth>3||seen.indexOf(d)>=0)return;seen.push(d);"+
            "Array.from(d.querySelectorAll('table')).forEach(function(t){var txt=t.innerText||'';"+
            "if(!/(星期一|周一|课程名称)/.test(txt)||!/(星期二|周二|节次)/.test(txt)||t.querySelector('table'))return;"+
            "var table=d.createElement('table');Array.from(t.rows).slice(0,100).forEach(function(row){var r=table.insertRow();"+
            "Array.from(row.cells).slice(0,24).forEach(function(cell){var v=r.insertCell();v.colSpan=cell.colSpan;v.rowSpan=cell.rowSpan;"+
            "var blocks=Array.from(cell.querySelectorAll('.kbcontent,.kbContent,.kb-content'));"+
            "v.textContent=(blocks.length?blocks.map(function(b){return b.innerText||b.textContent}).join('\\n-----\\n'):cell.innerText||cell.textContent||'').slice(0,2500);});});"+
            "result.push(table.outerHTML);});Array.from(d.querySelectorAll('iframe')).forEach(function(f){try{go(f.contentDocument,depth+1)}catch(e){}})}"+
            "go(document,0);var value=result.join('');return value.length<240000?value:'';})()";
        browser.evaluateJavascript(code,ans->{
            try{
                Object value=new JSONTokener(ans).nextValue();
                if(value instanceof String&&!((String)value).isEmpty()){
                    setResult(RESULT_OK,new Intent().putExtra("table",(String)value));finish();return;
                }
            }catch(Exception ignored){}
            msg("没在当前页找到课表，请切换到整周表格，或导入导出的 Excel 文件");
        });
    }
    @Override public void onBackPressed(){if(browser!=null&&browser.canGoBack())browser.goBack();else finish();}
    @Override public void onDestroy(){
        if(browser!=null){
            browser.stopLoading();browser.clearHistory();browser.clearCache(true);
        }
        if(schoolHost!=null){
            CookieManager.getInstance().removeAllCookies(null);
            WebStorage.getInstance().deleteOrigin("https://"+schoolHost);
            WebStorage.getInstance().deleteOrigin("https://www.gdjw.zjut.edu.cn");
            WebStorage.getInstance().deleteOrigin("http://www.gdjw.zjut.edu.cn");
            if(browser!=null)browser.destroy();
        }
        super.onDestroy();
    }
}
