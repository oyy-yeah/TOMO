package io.github.oyyyeah.tomo;

import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * TOMO 服务器 API 客户端：POST {服务器}/actions {"action": "...", "args": {...}}
 * 返回 {"data": {...}} 或 {"error": "人话原因"}，与网页版同一协议。
 * 会话 token 随 args.sessionToken 携带（服务端只存哈希校验）。
 */
public class Api {

    public interface Callback {
        void onOk(JSONObject data);
        void onError(String message);
    }

    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final Handler main = new Handler(Looper.getMainLooper());

    /** 服务器根地址，形如 http://115.29.166.209/tomo/（带尾斜杠） */
    public volatile String baseUrl;
    public volatile String sessionToken = "";

    public Api(String baseUrl, String sessionToken) {
        this.baseUrl = baseUrl;
        this.sessionToken = sessionToken == null ? "" : sessionToken;
    }

    public void call(String action, JSONObject args, Callback callback) {
        call(action, args, 60_000, callback);
    }

    public void call(String action, JSONObject args, int readTimeoutMs, Callback callback) {
        executor.execute(() -> {
            try {
                JSONObject data = callSync(action, args, readTimeoutMs);
                main.post(() -> callback.onOk(data));
            } catch (Exception e) {
                String message = e.getMessage() == null ? "连不上服务器，检查网络后重试" : e.getMessage();
                main.post(() -> callback.onError(message));
            }
        });
    }

    /** 同步调用（只能在后台线程）。失败抛带人话原因的异常。 */
    public JSONObject callSync(String action, JSONObject args, int readTimeoutMs) throws Exception {
        JSONObject payloadArgs = args == null ? new JSONObject() : new JSONObject(args.toString());
        if (!sessionToken.isEmpty() && !payloadArgs.has("sessionToken")) {
            payloadArgs.put("sessionToken", sessionToken);
        }
        JSONObject payload = new JSONObject();
        payload.put("action", action);
        payload.put("args", payloadArgs);

        HttpURLConnection conn = (HttpURLConnection) new URL(baseUrl + "actions").openConnection();
        conn.setRequestMethod("POST");
        conn.setConnectTimeout(15_000);
        conn.setReadTimeout(readTimeoutMs);
        conn.setDoOutput(true);
        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        conn.setRequestProperty("User-Agent", "TOMO-Android/" + BuildConfig.VERSION_NAME);
        byte[] body = payload.toString().getBytes(StandardCharsets.UTF_8);
        try (OutputStream out = conn.getOutputStream()) {
            out.write(body);
        }
        int status = conn.getResponseCode();
        InputStream stream = status >= 200 && status < 300 ? conn.getInputStream() : conn.getErrorStream();
        String text = readAll(stream);
        conn.disconnect();
        JSONObject json;
        try {
            json = new JSONObject(text);
        } catch (Exception e) {
            throw new Exception("服务器返回异常（HTTP " + status + "），确认服务器地址没填错");
        }
        if (json.has("error")) {
            throw new Exception(json.optString("error", "服务器出错，稍后再试"));
        }
        JSONObject data = json.optJSONObject("data");
        return data == null ? new JSONObject() : data;
    }

    /** 拉取头像/附件图片字节（blob 接口要登录 cookie）。相对路径按服务器根解析。 */
    public byte[] fetchBytesSync(String url) throws Exception {
        String full = url.startsWith("http://") || url.startsWith("https://")
                ? url : baseUrl + url.replaceFirst("^/", "");
        HttpURLConnection conn = (HttpURLConnection) new URL(full).openConnection();
        conn.setConnectTimeout(15_000);
        conn.setReadTimeout(30_000);
        if (!sessionToken.isEmpty()) {
            conn.setRequestProperty("Cookie", "tomo_session=" + sessionToken);
        }
        int status = conn.getResponseCode();
        if (status < 200 || status >= 300) {
            conn.disconnect();
            throw new Exception("图片加载失败 HTTP " + status);
        }
        try (InputStream in = conn.getInputStream()) {
            return in.readAllBytes();
        } finally {
            conn.disconnect();
        }
    }

    public void fetchBytes(String url, java.util.function.Consumer<byte[]> onOk) {
        executor.execute(() -> {
            try {
                byte[] bytes = fetchBytesSync(url);
                main.post(() -> onOk.accept(bytes));
            } catch (Exception ignored) {
                // 头像/附件加载失败就保留占位，不打扰用户
            }
        });
    }

    /** 本地 Ollama 直连：POST {endpoint}/chat/completions，返回回复文本。后台线程调用。 */
    public String callLocalOllamaSync(String endpoint, String model, org.json.JSONArray turns) throws Exception {
        String base = endpoint.endsWith("/") ? endpoint.substring(0, endpoint.length() - 1) : endpoint;
        JSONObject payload = new JSONObject();
        payload.put("model", model);
        payload.put("messages", turns);
        payload.put("stream", false);
        HttpURLConnection conn = (HttpURLConnection) new URL(base + "/chat/completions").openConnection();
        conn.setRequestMethod("POST");
        conn.setConnectTimeout(10_000);
        conn.setReadTimeout(300_000);
        conn.setDoOutput(true);
        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        byte[] body = payload.toString().getBytes(StandardCharsets.UTF_8);
        try (OutputStream out = conn.getOutputStream()) {
            out.write(body);
        }
        int status = conn.getResponseCode();
        InputStream stream = status >= 200 && status < 300 ? conn.getInputStream() : conn.getErrorStream();
        String text = readAll(stream);
        conn.disconnect();
        JSONObject json = new JSONObject(text);
        org.json.JSONArray choices = json.optJSONArray("choices");
        if (choices == null || choices.length() == 0) {
            throw new Exception("本地 Ollama 没返回内容（HTTP " + status + "）");
        }
        String content = choices.getJSONObject(0).optJSONObject("message") != null
                ? choices.getJSONObject(0).getJSONObject("message").optString("content", "")
                : "";
        if (content.isEmpty()) throw new Exception("本地 Ollama 返回了空回复");
        return content;
    }

    private static String readAll(InputStream stream) throws Exception {
        if (stream == null) return "";
        StringBuilder sb = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            char[] buf = new char[8192];
            int n;
            while ((n = reader.read(buf)) > 0) sb.append(buf, 0, n);
        }
        return sb.toString();
    }
}
