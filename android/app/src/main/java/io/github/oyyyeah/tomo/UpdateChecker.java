package io.github.oyyyeah.tomo;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * 应用内更新提示：启动时异步查一次服务器上的 android-version.json，
 * 有新版弹窗引导下载 APK 覆盖安装。查不到/超时/解析失败一律静默，
 * 不阻塞 WebView 加载。发版流程见 android/README.md。
 *
 * android-version.json 字段：
 *   versionCode  整数，新版的 versionCode（大于本机才提示）
 *   versionName  字符串，给人看的版本号，如 "0.2.1"
 *   apkUrl       字符串，APK 下载地址
 *   notes        字符串，更新说明（可空）
 *   force        布尔，true 时弹窗无「稍后」、不可取消
 */
final class UpdateChecker {

    private static final int TIMEOUT_MS = 5000;
    private static final int MAX_RESPONSE_BYTES = 64 * 1024;

    private UpdateChecker() {
    }

    /** 在 Activity.onCreate 里调用一次即可，不要在 onResume 里反复查。 */
    static void checkOnStartup(Activity activity) {
        new Thread(() -> {
            try {
                JSONObject json = fetchVersionJson();
                if (json == null) {
                    return;
                }
                int remoteCode = json.optInt("versionCode", -1);
                String apkUrl = json.optString("apkUrl", "");
                if (remoteCode <= currentVersionCode(activity) || !isHttpUrl(apkUrl)) {
                    return;
                }
                String versionName = json.optString("versionName", "");
                String notes = json.optString("notes", "");
                boolean force = json.optBoolean("force", false);
                activity.runOnUiThread(() -> {
                    if (!activity.isFinishing() && !activity.isDestroyed()) {
                        showUpdateDialog(activity, versionName, notes, apkUrl, force);
                    }
                });
            } catch (Exception ignored) {
                // 网络/解析问题静默处理，更新提示不能打扰正常使用
            }
        }, "tomo-update-check").start();
    }

    private static JSONObject fetchVersionJson() throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(versionJsonUrl()).openConnection();
        conn.setConnectTimeout(TIMEOUT_MS);
        conn.setReadTimeout(TIMEOUT_MS);
        conn.setRequestProperty("Accept", "application/json");
        try {
            if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) {
                return null;
            }
            StringBuilder body = new StringBuilder();
            try (InputStream in = conn.getInputStream();
                 BufferedReader reader = new BufferedReader(
                         new InputStreamReader(in, StandardCharsets.UTF_8))) {
                char[] buffer = new char[4096];
                int read;
                while ((read = reader.read(buffer)) != -1) {
                    body.append(buffer, 0, read);
                    if (body.length() > MAX_RESPONSE_BYTES) {
                        return null;
                    }
                }
            }
            return new JSONObject(body.toString());
        } finally {
            conn.disconnect();
        }
    }

    /**
     * 版本文件与网页版同目录：默认服务器即
     * https://115.29.166.209/tomo/android-version.json
     * （SERVER_URL 是 http 时升级为 https 查版本，避免明文被篡改出假更新）。
     */
    private static String versionJsonUrl() {
        String base = BuildConfig.SERVER_URL;
        if (base.startsWith("http://")) {
            base = "https://" + base.substring("http://".length());
        }
        if (!base.endsWith("/")) {
            base += "/";
        }
        return base + "android-version.json";
    }

    private static long currentVersionCode(Activity activity) {
        try {
            PackageInfo info = activity.getPackageManager()
                    .getPackageInfo(activity.getPackageName(), 0);
            // getLongVersionCode 是 API 28+，minSdk 26 的老系统走旧字段
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? info.getLongVersionCode()
                    : info.versionCode;
        } catch (PackageManager.NameNotFoundException e) {
            return Long.MAX_VALUE; // 查不到本机版本就不提示，避免误弹
        }
    }

    private static boolean isHttpUrl(String url) {
        return url != null && (url.startsWith("https://") || url.startsWith("http://"));
    }

    private static void showUpdateDialog(Activity activity, String versionName,
                                         String notes, String apkUrl, boolean force) {
        String title = versionName.isEmpty()
                ? "发现新版本"
                : "发现新版本 v" + versionName;
        String message = notes.isEmpty()
                ? "有新版 TOMO 可用，下载后覆盖安装即可，数据不丢。"
                : notes;
        AlertDialog.Builder builder = new AlertDialog.Builder(activity)
                .setTitle(title)
                .setMessage(message)
                .setCancelable(!force)
                .setPositiveButton("立即更新", (dialog, which) -> openDownload(activity, apkUrl));
        if (!force) {
            builder.setNegativeButton("稍后", null);
        }
        builder.show();
    }

    private static void openDownload(Activity activity, String apkUrl) {
        try {
            activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(apkUrl)));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(activity, "没有应用能打开下载链接", Toast.LENGTH_SHORT).show();
        }
    }
}
