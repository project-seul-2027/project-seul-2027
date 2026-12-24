package it.seul2027.app;

import android.content.Intent;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

@CapacitorPlugin(name = "ReleaseInstaller")
public class ReleaseInstallerPlugin extends Plugin {
    private static final ExecutorService queue = Executors.newSingleThreadExecutor();
    private static final String ROOT = "https://github.com/project-seul-2027/project-seul-2027/releases/download/";
    private static final int LIMIT = 150 * 1024 * 1024;

    private static void reply(PluginCall call, String state) {
        JSObject result = new JSObject();
        result.put("state", state);
        call.resolve(result);
    }

    private static boolean valid(Context ctx, File apk, int code, int size, String digest) throws Exception {
        if (!apk.isFile() || apk.length() != size) return false;
        MessageDigest sha = MessageDigest.getInstance("SHA-256");
        try (InputStream input = new FileInputStream(apk)) {
            byte[] buf = new byte[65536];
            for (int n; (n = input.read(buf)) != -1;) sha.update(buf, 0, n);
        }
        StringBuilder actual = new StringBuilder("sha256:");
        for (byte b : sha.digest()) actual.append(String.format("%02x", b));
        if (!digest.contentEquals(actual)) return false;
        PackageManager pm = ctx.getPackageManager();
        PackageInfo next = pm.getPackageArchiveInfo(apk.getPath(), PackageManager.GET_SIGNATURES);
        PackageInfo current = pm.getPackageInfo(ctx.getPackageName(), PackageManager.GET_SIGNATURES);
        return next != null && current.packageName.equals(next.packageName)
            && next.versionCode == code && code > current.versionCode
            && next.signatures != null && next.signatures.length > 0
            && Arrays.equals(next.signatures, current.signatures);
    }

    private static void download(URL url, File file, int size, ConnectivityManager network, boolean manual) throws IOException {
        long offset = file.length();
        if (offset >= size) offset = 0;
        for (int hop = 0; hop < 4; hop++) {
            if (!"https".equals(url.getProtocol()) || !("github.com".equals(url.getHost())
                || url.getHost().endsWith(".githubusercontent.com"))) throw new IOException();
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            try {
                conn.setConnectTimeout(12000);
                conn.setReadTimeout(20000);
                conn.setInstanceFollowRedirects(false);
                conn.setRequestProperty("Accept-Encoding", "identity");
                if (offset > 0) conn.setRequestProperty("Range", "bytes=" + offset + "-");
                int status = conn.getResponseCode();
                if (status == 302 || status == 301 || status == 307 || status == 308) {
                    url = new URL(url, conn.getHeaderField("Location"));
                    continue;
                }
                if (status == 200) {
                    offset = 0;
                } else if (status != 206 || !("bytes " + offset + "-" + (size - 1) + "/" + size)
                        .equals(conn.getHeaderField("Content-Range"))) {
                    if (status == 416 || status == 206) file.delete();
                    throw new IOException();
                }
                try (InputStream in = conn.getInputStream(); OutputStream out = new FileOutputStream(file, offset > 0)) {
                    byte[] buf = new byte[65536];
                    int remaining = size - (int) offset, check = 0;
                    for (int n; (n = in.read(buf)) != -1;) {
                        if (!manual && check <= 0) {
                            if (network.isActiveNetworkMetered()) throw new IOException();
                            check = 524288;
                        }
                        check -= n;
                        remaining -= n;
                        if (remaining < 0) throw new IOException();
                        out.write(buf, 0, n);
                    }
                    if (remaining != 0) throw new IOException();
                }
                return;
            } finally { conn.disconnect(); }
        }
        throw new IOException();
    }

    @PluginMethod public void prepare(PluginCall call) {
        queue.execute(() -> {
            Context ctx = getContext();
            File apk = new File(ctx.getCacheDir(), "stable-update.apk");
            File part = new File(ctx.getCacheDir(), "stable-update-" + call.getInt("code", 0) + ".part");
            try {
                int code = call.getInt("code", 0), size = call.getInt("size", 0);
                String version = call.getString("version", ""), digest = call.getString("digest", "");
                boolean manual = call.getBoolean("manual", false);
                if (code <= 0 || size <= 0 || size > LIMIT || !version.matches("v[0-9]+[.][0-9]+([.][0-9]+)?")
                    || !digest.matches("sha256:[a-f0-9]{64}")) throw new IOException();
                if (!valid(ctx, apk, code, size, digest)) {
                    ConnectivityManager network = ctx.getSystemService(ConnectivityManager.class);
                    if (!manual && network.isActiveNetworkMetered()) { reply(call, "metered"); return; }
                    URL url = new URL(ROOT + version + "/seul2027-" + code + ".apk");
                    File[] leftovers = ctx.getCacheDir().listFiles((dir, name) ->
                        name.startsWith("stable-update-") && name.endsWith(".part"));
                    if (leftovers != null) {
                        for (File old : leftovers) if (!old.equals(part)) old.delete();
                    }
                    download(url, part, size, network, manual);
                    if (!valid(ctx, part, code, size, digest)) {
                        part.delete();
                        reply(call, "invalid");
                        return;
                    }
                    if (!part.renameTo(apk)) throw new IOException();
                }
                if (!manual) { reply(call, "ready"); return; }
                getActivity().runOnUiThread(() -> {
                    try {
                        if (!getActivity().hasWindowFocus()) { reply(call, "ready"); return; }
                        if (!ctx.getPackageManager().canRequestPackageInstalls()) {
                            getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:" + ctx.getPackageName())));
                            reply(call, "permission");
                            return;
                        }
                        Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apk);
                        getActivity().startActivity(new Intent(Intent.ACTION_VIEW)
                            .setDataAndType(uri, "application/vnd.android.package-archive")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                        reply(call, "ready");
                    } catch (Exception e) { call.reject("Installer unavailable"); }
                });
            } catch (Exception e) { call.reject("Update unavailable"); }

        });
    }
}

