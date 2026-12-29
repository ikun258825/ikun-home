package cn.kongdang.sharetest;

import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;
import java.util.ArrayList;

/** Exercise package matching and temporary read permission, without WeChat. */
public final class SendActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        String mode = getIntent().getStringExtra("mode");
        String file = "bad".equals(mode) ? "bad" : ("wages".equals(mode) ? "wages" : "first");
        Uri a = Uri.parse("content://cn.kongdang.sharetest.files/" + file);
        Intent offer = new Intent(Intent.ACTION_SEND);
        offer.setPackage("cn.kongdang.jobs");
        offer.setType("application/zip");
        ClipData files = ClipData.newUri(getContentResolver(), "Demo ZIP", a);
        if ("view".equals(mode)) {
            offer.setAction(Intent.ACTION_VIEW);
            offer.setDataAndType(a, "application/octet-stream");
        } else if ("multi".equals(mode)) {
            Uri b = Uri.parse("content://cn.kongdang.sharetest.files/second");
            files.addItem(new ClipData.Item(b));
            ArrayList<Uri> streams = new ArrayList<>();
            streams.add(a);
            streams.add(b);
            offer.setAction(Intent.ACTION_SEND_MULTIPLE);
            offer.putParcelableArrayListExtra(Intent.EXTRA_STREAM, streams);
        } else {
            offer.putExtra(Intent.EXTRA_STREAM, a);
        }
        offer.setClipData(files);
        offer.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            startActivity(offer);
        } catch (ActivityNotFoundException noTarget) {
            Toast.makeText(this, "没有找到可接收该文件的兼职助手", Toast.LENGTH_LONG).show();
        } finally {
            finish();
        }
    }
}
