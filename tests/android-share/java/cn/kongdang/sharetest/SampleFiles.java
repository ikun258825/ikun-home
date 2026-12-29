package cn.kongdang.sharetest;

import android.content.*;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.util.Log;
import java.io.*;

/** Only four synthetic fixtures are available. No device files are read. */
public final class SampleFiles extends ContentProvider {
    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri u) { return "application/zip"; }
    @Override public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri u, ContentValues v, String w, String[] a) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri u, String w, String[] a) { throw new UnsupportedOperationException(); }

    @Override public Cursor query(Uri u, String[] fields, String where, String[] args, String order) {
        MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        String path = u.getPath();
        // Deliberately omit the size, as some share sheet providers do.
        if ("/first".equals(path)) c.addRow(new Object[]{"示例甲.zip", null});
        if ("/second".equals(path)) c.addRow(new Object[]{"示例乙.zip", null});
        if ("/wages".equals(path)) c.addRow(new Object[]{"薪资示例.zip", null});
        if ("/bad".equals(path)) c.addRow(new Object[]{"损坏示例.zip", 3L});
        return c;
    }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        String path = uri.getPath();
        if (!"r".equals(mode) || !("/first".equals(path) || "/second".equals(path) || "/bad".equals(path) || "/wages".equals(path)))
            throw new FileNotFoundException("Unknown fixture");
        return openPipeHelper(uri, "application/zip", null, path, (fd, u, mime, opts, test) -> {
            try (InputStream in = "/bad".equals(test)
                      ? new ByteArrayInputStream(new byte[]{80, 75, 3})
                      : getContext().getAssets().open("/wages".equals(test) ? "wages.zip" : "sample.zip");
                 OutputStream out = new ParcelFileDescriptor.AutoCloseOutputStream(fd)) {
                byte[] chunk = new byte[2048];
                int size = 0;
                for (int n; (n = in.read(chunk)) != -1; ) {
                    out.write(chunk, 0, n);
                    size += n;
                }
                Log.i("KongdangFixture", test + " sent " + size + " bytes");
            } catch (IOException e) {
                Log.w("KongdangFixture", "Provider closed before transfer finished");
            }
        });
    }
}
