package io.github.oyyyeah.tomo;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * TOMO Android 原生 App：原生界面直连 TOMO 服务器 API。
 * 登录/注册（邀请码）、bot 管理、房间、单聊/群聊（含 @所有bot、图片附件、
 * 推理强度、本地 Ollama 直连），账号与数据在服务端，与网页版同一套。
 */
public class MainActivity extends Activity {

    // 与网页版暗色主题一致的中性配色
    private static final int BG = Color.parseColor("#08090C");
    private static final int PANEL = Color.parseColor("#0F1116");
    private static final int SURFACE = Color.parseColor("#1B1E27");
    private static final int HOVER = Color.parseColor("#21242F");
    private static final int TEXT = Color.parseColor("#F0F2F7");
    private static final int DIM = Color.parseColor("#9AA1B1");
    private static final int FAINT = Color.parseColor("#666E80");
    private static final int BORDER = Color.parseColor("#262A36");
    private static final int RED = Color.parseColor("#F87171");
    private static final int GREEN = Color.parseColor("#4ADE80");
    private static final int AMBER = Color.parseColor("#E8B33D");

    private static final String PREFS = "tomo-native";
    private static final int REQ_PICK_IMAGE = 2001;
    private static final String[] EFFORT_LABELS = {"Off", "Low", "High", "Max"};
    private static final String[] EFFORT_VALUES = {"off", "low", "medium", "high"};

    private static class Preset {
        final String id, name, endpoint, model, color, accessType;
        Preset(String id, String name, String endpoint, String model, String color, String accessType) {
            this.id = id; this.name = name; this.endpoint = endpoint;
            this.model = model; this.color = color; this.accessType = accessType;
        }
    }

    // 与网页版同一份预设库：选中自动填名称/baseURL/模型，只需再填 Key
    private static final Preset[] PRESETS = {
            new Preset("deepseek", "DeepSeek", "https://api.deepseek.com/v1", "deepseek-chat", "#4d6bfe", "vendor"),
            new Preset("openai", "OpenAI", "https://api.openai.com/v1", "gpt-4o-mini", "#10a37f", "vendor"),
            new Preset("claude", "Claude", "https://api.anthropic.com/v1", "claude-sonnet-4-5", "#d97757", "vendor"),
            new Preset("gemini", "Gemini", "https://generativelanguage.googleapis.com/v1beta/openai", "gemini-2.5-flash", "#4285f4", "vendor"),
            new Preset("kimi", "Kimi", "https://api.moonshot.cn/v1", "moonshot-v1-8k", "#16161a", "vendor"),
            new Preset("qwen", "通义千问", "https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen-plus", "#6c3df4", "vendor"),
            new Preset("glm", "智谱 GLM", "https://open.bigmodel.cn/api/paas/v4", "glm-4-plus", "#3859ff", "vendor"),
            new Preset("minimax", "MiniMax", "https://api.minimaxi.com/v1", "MiniMax-M3", "#e73562", "vendor"),
            new Preset("grok", "Grok", "https://api.x.ai/v1", "grok-4", "#1f2937", "vendor"),
            new Preset("ollama", "本地 Ollama", "http://localhost:11434/v1", "qwen3:8b", "#26262b", "local"),
            new Preset("custom-chat", "自定义", "", "", "#334155", "vendor"),
    };

    private enum Screen { LOGIN, HOME, CHAT, BOT_EDIT, ROOM_EDIT }

    private Api api;
    private SharedPreferences prefs;
    private Screen screen = Screen.LOGIN;
    private JSONObject state; // getState 结果：members/folders/rooms/conversations/viewer
    private final Handler handler = new Handler(Looper.getMainLooper());
    private Runnable pollRunnable;
    private final Map<String, Bitmap> imageCache = new HashMap<>();

    // 当前聊天
    private Integer chatConversationId;
    private Integer chatRoomId;
    private Integer chatBotId;
    private String chatTitle = "";
    private List<JSONObject> chatMessages = new ArrayList<>();
    private boolean chatHasMore;
    private int effortIndex = 2; // 默认 High，与网页版一致
    private Integer replyTargetId;
    private boolean sending;
    private JSONObject pendingAttachment; // 待发图片附件（sendMessage attachments 元素）
    private Bitmap pendingAttachmentBitmap;

    // 聊天页控件引用（轮询刷新用）
    private LinearLayout messagesBox;
    private ScrollView messagesScroll;
    private EditText composerInput;
    private Button sendButton;
    private LinearLayout attachmentRow;
    private LinearLayout homeListBox;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setDecorFitsSystemWindows(false);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String server = prefs.getString("server_url", BuildConfig.SERVER_URL);
        String token = prefs.getString("session_token", "");
        api = new Api(server, token);
        if (token == null || token.isEmpty()) {
            showLogin(false, "");
        } else {
            showLogin(false, "正在恢复登录…");
            api.call("authStatus", new JSONObject(), new Api.Callback() {
                @Override public void onOk(JSONObject data) {
                    if (data.optBoolean("needsLogin", true)) {
                        clearToken();
                        showLogin(false, "登录已过期，请重新登录");
                    } else {
                        refreshStateAndHome();
                    }
                }
                @Override public void onError(String message) {
                    showLogin(false, message + "（可改服务器地址后重试登录）");
                }
            });
        }
    }

    /* ---------- 基础控件 ---------- */

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private LinearLayout rootBox() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BG);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            int top = insets.getInsets(WindowInsets.Type.statusBars()).top;
            int nav = insets.getInsets(WindowInsets.Type.navigationBars()).bottom;
            int ime = insets.getInsets(WindowInsets.Type.ime()).bottom;
            view.setPadding(0, top, 0, Math.max(nav, ime));
            return insets;
        });
        return root;
    }

    private TextView text(String s, int sizeSp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sizeSp);
        t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private GradientDrawable rounded(int fill, int radiusDp, int strokeColor) {
        GradientDrawable d = new GradientDrawable();
        d.setShape(GradientDrawable.RECTANGLE);
        d.setCornerRadius(dp(radiusDp));
        d.setColor(fill);
        if (strokeColor != 0) d.setStroke(Math.max(1, dp(1) / 2), strokeColor);
        return d;
    }

    private Button primaryButton(String label) {
        Button b = new Button(this);
        b.setText(label);
        b.setTextColor(Color.BLACK);
        b.setTextSize(15);
        b.setAllCaps(false);
        b.setBackground(rounded(Color.WHITE, 12, 0));
        b.setMinHeight(dp(48));
        return b;
    }

    private Button ghostButton(String label) {
        Button b = new Button(this);
        b.setText(label);
        b.setTextColor(TEXT);
        b.setTextSize(14);
        b.setAllCaps(false);
        b.setBackground(rounded(SURFACE, 12, BORDER));
        b.setMinHeight(dp(44));
        return b;
    }

    private Button smallButton(String label) {
        Button b = ghostButton(label);
        b.setTextSize(13);
        b.setMinHeight(dp(38));
        b.setPadding(dp(12), 0, dp(12), 0);
        return b;
    }

    private EditText input(String hint, boolean password) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setHintTextColor(FAINT);
        e.setTextColor(TEXT);
        e.setTextSize(16);
        e.setBackground(rounded(SURFACE, 12, BORDER));
        e.setPadding(dp(14), dp(12), dp(14), dp(12));
        e.setSingleLine(true);
        if (password) {
            e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        }
        return e;
    }

    private LinearLayout.LayoutParams matchWrap(int topMarginDp) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(topMarginDp);
        return p;
    }

    private void toast(String s) {
        Toast.makeText(this, s, Toast.LENGTH_LONG).show();
    }

    private void stopPolling() {
        if (pollRunnable != null) handler.removeCallbacks(pollRunnable);
        pollRunnable = null;
    }

    private void startPolling(long intervalMs, Runnable task) {
        stopPolling();
        pollRunnable = new Runnable() {
            @Override public void run() {
                task.run();
                handler.postDelayed(this, intervalMs);
            }
        };
        handler.postDelayed(pollRunnable, intervalMs);
    }

    /* ---------- 状态数据 ---------- */

    private JSONArray members() {
        return state == null ? new JSONArray() : state.optJSONArray("members") == null
                ? new JSONArray() : state.optJSONArray("members");
    }

    private JSONArray rooms() {
        return state == null || state.optJSONArray("rooms") == null
                ? new JSONArray() : state.optJSONArray("rooms");
    }

    private JSONArray conversations() {
        return state == null || state.optJSONArray("conversations") == null
                ? new JSONArray() : state.optJSONArray("conversations");
    }

    private JSONObject viewer() {
        return state == null ? new JSONObject()
                : state.optJSONObject("viewer") == null ? new JSONObject() : state.optJSONObject("viewer");
    }

    private JSONObject memberById(int id) {
        JSONArray arr = members();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject m = arr.optJSONObject(i);
            if (m != null && m.optInt("id") == id) return m;
        }
        return null;
    }

    private JSONObject roomById(int id) {
        JSONArray arr = rooms();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject r = arr.optJSONObject(i);
            if (r != null && r.optInt("id") == id) return r;
        }
        return null;
    }

    private boolean isBot(JSONObject m) {
        return m != null && (!"owner".equals(m.optString("kind"))
                || "chat".equals(m.optString("agentType")));
    }

    private List<JSONObject> bots() {
        List<JSONObject> out = new ArrayList<>();
        JSONArray arr = members();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject m = arr.optJSONObject(i);
            if (isBot(m)) out.add(m);
        }
        return out;
    }

    private String missingText(JSONObject m) {
        JSONArray missing = m.optJSONArray("missing");
        if (missing == null || missing.length() == 0) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < missing.length(); i++) {
            if (i > 0) sb.append("、");
            sb.append(missing.optString(i));
        }
        return sb.toString();
    }

    private void refreshState(Runnable after) {
        api.call("getState", new JSONObject(), new Api.Callback() {
            @Override public void onOk(JSONObject data) {
                state = data;
                if (after != null) after.run();
            }
            @Override public void onError(String message) {
                toast(message);
                if (after != null) after.run();
            }
        });
    }

    private void refreshStateAndHome() {
        refreshState(this::showHome);
    }

    private void clearToken() {
        api.sessionToken = "";
        prefs.edit().remove("session_token").apply();
    }

    private void saveSession(String server, String token) {
        api.baseUrl = server;
        api.sessionToken = token;
        prefs.edit().putString("server_url", server).putString("session_token", token).apply();
    }

    private String normalizeServer(String raw) {
        String url = raw == null ? "" : raw.trim();
        if (url.isEmpty()) return BuildConfig.SERVER_URL;
        if (!url.startsWith("http://") && !url.startsWith("https://")) url = "http://" + url;
        if (!url.endsWith("/")) url = url + "/";
        return url;
    }

    /* ---------- 头像 ---------- */

    private FrameLayout avatar(JSONObject member, int sizeDp) {
        FrameLayout frame = new FrameLayout(this);
        int size = dp(sizeDp);
        frame.setLayoutParams(new LinearLayout.LayoutParams(size, size));
        String name = member == null ? "?" : member.optString("name", "?");
        String letter = name.isEmpty() ? "?" : name.substring(0, 1).toUpperCase();
        int color = SURFACE;
        String colorHex = member == null ? "" : member.optString("avatarColor", "");
        try {
            if (!colorHex.isEmpty()) color = Color.parseColor(colorHex);
        } catch (Exception ignored) { }
        if ("insufficient".equals(member == null ? "" : member.optString("quotaState"))) {
            color = Color.parseColor("#3A3F4D");
        }
        TextView letterView = new TextView(this);
        letterView.setText(letter);
        letterView.setTextColor(Color.WHITE);
        letterView.setTextSize(sizeDp * 0.42f);
        letterView.setTypeface(Typeface.DEFAULT_BOLD);
        letterView.setGravity(Gravity.CENTER);
        GradientDrawable oval = new GradientDrawable();
        oval.setShape(GradientDrawable.OVAL);
        oval.setColor(color);
        letterView.setBackground(oval);
        frame.addView(letterView, new FrameLayout.LayoutParams(size, size));
        String avatarUrl = member == null ? "" : member.optString("avatarUrl", "");
        if (!avatarUrl.isEmpty() && !"null".equals(avatarUrl)) {
            ImageView img = new ImageView(this);
            img.setScaleType(ImageView.ScaleType.CENTER_CROP);
            img.setVisibility(View.GONE);
            frame.addView(img, new FrameLayout.LayoutParams(size, size));
            loadImageInto(img, avatarUrl);
        }
        // 在线点：配置好绿点，未配置/余额不足灰点
        if (member != null) {
            View dot = new View(this);
            GradientDrawable dotBg = new GradientDrawable();
            dotBg.setShape(GradientDrawable.OVAL);
            boolean ok = member.optBoolean("configured")
                    && !"insufficient".equals(member.optString("quotaState"));
            dotBg.setColor(ok ? GREEN : FAINT);
            dot.setBackground(dotBg);
            int dotSize = dp(Math.max(8, sizeDp / 4));
            FrameLayout.LayoutParams dotParams = new FrameLayout.LayoutParams(dotSize, dotSize);
            dotParams.gravity = Gravity.BOTTOM | Gravity.END;
            frame.addView(dot, dotParams);
        }
        return frame;
    }

    private void loadImageInto(ImageView img, String url) {
        Bitmap cached = imageCache.get(url);
        if (cached != null) {
            img.setImageBitmap(cached);
            img.setVisibility(View.VISIBLE);
            return;
        }
        api.fetchBytes(url, bytes -> {
            Bitmap bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (bmp != null) {
                imageCache.put(url, bmp);
                img.setImageBitmap(bmp);
                img.setVisibility(View.VISIBLE);
            }
        });
    }

    /* ---------- 登录 / 注册 ---------- */

    private void showLogin(boolean registerMode, String message) {
        stopPolling();
        screen = Screen.LOGIN;
        LinearLayout root = rootBox();
        ScrollView scroll = new ScrollView(this);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(28), dp(48), dp(28), dp(28));
        scroll.addView(box);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        TextView logo = text("○", 44, TEXT, false);
        logo.setGravity(Gravity.CENTER);
        box.addView(logo);
        TextView title = text("TOMO", 32, TEXT, true);
        title.setGravity(Gravity.CENTER);
        box.addView(title);
        TextView subtitle = text("把多个 AI 放进同一个聊天界面", 14, DIM, false);
        subtitle.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subParams = matchWrap(6);
        subParams.bottomMargin = dp(28);
        box.addView(subtitle, subParams);

        LinearLayout tabs = new LinearLayout(this);
        tabs.setOrientation(LinearLayout.HORIZONTAL);
        Button loginTab = registerMode ? ghostButton("登录") : primaryButton("登录");
        Button registerTab = registerMode ? primaryButton("注册") : ghostButton("注册");
        loginTab.setOnClickListener(v -> showLogin(false, ""));
        registerTab.setOnClickListener(v -> showLogin(true, ""));
        tabs.addView(loginTab, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        LinearLayout.LayoutParams regParams = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        regParams.leftMargin = dp(10);
        tabs.addView(registerTab, regParams);
        box.addView(tabs);

        EditText inviteInput = input("邀请码（向管理员要）", false);
        EditText usernameInput = input("用户名（小写字母/数字）", false);
        EditText displayNameInput = input("昵称（AI 会这样称呼你，可空）", false);
        EditText passwordInput = input("密码（至少 8 位）", true);
        if (registerMode) box.addView(inviteInput, matchWrap(18));
        box.addView(usernameInput, matchWrap(12));
        if (registerMode) box.addView(displayNameInput, matchWrap(12));
        box.addView(passwordInput, matchWrap(12));

        TextView errorView = text(message == null ? "" : message, 14, RED, false);
        box.addView(errorView, matchWrap(14));

        Button submit = primaryButton(registerMode ? "注册并登录" : "登录");
        box.addView(submit, matchWrap(6));

        TextView serverLabel = text("服务器地址（自建 TOMO 才需要改）", 12, FAINT, false);
        box.addView(serverLabel, matchWrap(26));
        EditText serverInput = input(BuildConfig.SERVER_URL, false);
        serverInput.setText(api.baseUrl);
        serverInput.setTextSize(14);
        box.addView(serverInput, matchWrap(6));

        TextView version = text("TOMO Android v" + BuildConfig.VERSION_NAME, 12, FAINT, false);
        version.setGravity(Gravity.CENTER);
        box.addView(version, matchWrap(24));

        submit.setOnClickListener(v -> {
            String server = normalizeServer(serverInput.getText().toString());
            api.baseUrl = server;
            String username = usernameInput.getText().toString().trim();
            String password = passwordInput.getText().toString();
            if (username.isEmpty()) { errorView.setText("先填用户名"); return; }
            if (password.isEmpty()) { errorView.setText("先填密码"); return; }
            JSONObject args = new JSONObject();
            try {
                args.put("username", username);
                args.put("password", password);
                if (registerMode) {
                    String invite = inviteInput.getText().toString().trim();
                    if (invite.isEmpty()) { errorView.setText("注册需要邀请码，向管理员要"); return; }
                    args.put("inviteCode", invite);
                    args.put("displayName", displayNameInput.getText().toString().trim());
                }
            } catch (Exception ignored) { }
            submit.setEnabled(false);
            submit.setText(registerMode ? "注册中…" : "登录中…");
            errorView.setText("");
            api.call(registerMode ? "authRegister" : "authLogin", args, new Api.Callback() {
                @Override public void onOk(JSONObject data) {
                    if (data.optBoolean("ok") && !data.optString("sessionToken").isEmpty()) {
                        saveSession(server, data.optString("sessionToken"));
                        refreshStateAndHome();
                    } else {
                        submit.setEnabled(true);
                        submit.setText(registerMode ? "注册并登录" : "登录");
                        errorView.setText(data.optString("error", "失败了，再试一次"));
                    }
                }
                @Override public void onError(String msg) {
                    submit.setEnabled(true);
                    submit.setText(registerMode ? "注册并登录" : "登录");
                    errorView.setText(msg);
                }
            });
        });

        setContentView(root);
    }

    private void logout() {
        api.call("authLogout", new JSONObject(), new Api.Callback() {
            @Override public void onOk(JSONObject data) { }
            @Override public void onError(String message) { }
        });
        clearToken();
        state = null;
        showLogin(false, "");
    }

    /* ---------- 首页：Bot / Room ---------- */

    private void showHome() {
        stopPolling();
        screen = Screen.HOME;
        LinearLayout root = rootBox();

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(18), dp(14), dp(12), dp(10));
        TextView title = text("TOMO", 22, TEXT, true);
        header.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        Button usageBtn = smallButton("额度");
        usageBtn.setOnClickListener(v -> showUsageDialog());
        header.addView(usageBtn);
        if (viewer().optBoolean("isAdmin")) {
            Button inviteBtn = smallButton("邀请码");
            inviteBtn.setOnClickListener(v -> showInviteDialog());
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            p.leftMargin = dp(8);
            header.addView(inviteBtn, p);
        }
        Button logoutBtn = smallButton("退出");
        logoutBtn.setOnClickListener(v -> new AlertDialog.Builder(this)
                .setTitle("退出登录？")
                .setMessage("账号与聊天记录在服务器上，退出不丢数据。")
                .setPositiveButton("退出", (d, w) -> logout())
                .setNegativeButton("取消", null).show());
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.leftMargin = dp(8);
        header.addView(logoutBtn, lp);
        root.addView(header);

        String userName = viewer().optString("name", "");
        String username = viewer().optString("username", "");
        TextView userLine = text(
                (userName.isEmpty() || "null".equals(userName) ? username : userName)
                        + " · " + api.baseUrl, 12, FAINT, false);
        userLine.setPadding(dp(18), 0, dp(18), dp(6));
        root.addView(userLine);

        ScrollView scroll = new ScrollView(this);
        homeListBox = new LinearLayout(this);
        homeListBox.setOrientation(LinearLayout.VERTICAL);
        homeListBox.setPadding(dp(14), dp(6), dp(14), dp(24));
        scroll.addView(homeListBox);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        setContentView(root);
        rebuildHomeLists();
        startPolling(20_000, () -> refreshState(() -> {
            if (screen == Screen.HOME) rebuildHomeLists();
        }));
    }

    private LinearLayout sectionHeader(String title, String actionLabel, Runnable action) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(4), dp(16), dp(0), dp(8));
        row.addView(text(title, 16, TEXT, true),
                new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        Button btn = smallButton(actionLabel);
        btn.setOnClickListener(v -> action.run());
        row.addView(btn);
        return row;
    }

    private void rebuildHomeLists() {
        if (homeListBox == null) return;
        homeListBox.removeAllViews();

        homeListBox.addView(sectionHeader("Bot", "+ 添加 bot", () -> showBotEdit(null)));
        List<JSONObject> botList = bots();
        if (botList.isEmpty()) {
            homeListBox.addView(text("还没有 bot，点「+ 添加 bot」选一家填 API Key 就能聊。", 14, DIM, false),
                    matchWrap(4));
        }
        for (JSONObject bot : botList) {
            homeListBox.addView(botRow(bot), matchWrap(8));
        }

        homeListBox.addView(sectionHeader("Room", "+ 新建房间", () -> showRoomEdit(null)));
        JSONArray roomArr = rooms();
        if (roomArr.length() == 0) {
            homeListBox.addView(text("还没有房间。建一个把几个 bot 拉进来，@所有bot 一起回复。", 14, DIM, false),
                    matchWrap(4));
        }
        for (int i = 0; i < roomArr.length(); i++) {
            JSONObject room = roomArr.optJSONObject(i);
            if (room != null) homeListBox.addView(roomRow(room), matchWrap(8));
        }
    }

    private LinearLayout botRow(JSONObject bot) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(12), dp(10), dp(8), dp(10));
        row.setBackground(rounded(PANEL, 16, BORDER));
        row.addView(avatar(bot, 44));

        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(dp(12), 0, dp(6), 0);
        boolean insufficient = "insufficient".equals(bot.optString("quotaState"));
        texts.addView(text(bot.optString("name", "bot"), 16,
                insufficient ? DIM : TEXT, true));
        String sub;
        if (!bot.optBoolean("configured")) {
            sub = "未配置 · 差：" + missingText(bot);
        } else if (insufficient) {
            sub = "余额不足 · " + bot.optString("model", "");
        } else {
            sub = bot.optString("model", "");
            if (sub.isEmpty()) sub = "work".equals(bot.optString("agentType")) ? "工作 agent" : "已配置";
        }
        texts.addView(text(sub, 13, insufficient ? AMBER : DIM, false));
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));

        Button editBtn = smallButton("编辑");
        editBtn.setOnClickListener(v -> showBotEdit(bot));
        row.addView(editBtn);
        row.setOnClickListener(v -> openBotChat(bot));
        return row;
    }

    private LinearLayout roomRow(JSONObject room) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(12), dp(10), dp(8), dp(10));
        row.setBackground(rounded(PANEL, 16, BORDER));

        TextView hash = text("#", 20, DIM, true);
        hash.setGravity(Gravity.CENTER);
        hash.setBackground(rounded(SURFACE, 22, 0));
        row.addView(hash, new LinearLayout.LayoutParams(dp(44), dp(44)));

        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(dp(12), 0, dp(6), 0);
        texts.addView(text(room.optString("name", "房间"), 16, TEXT, true));
        JSONArray ids = room.optJSONArray("memberIds");
        List<String> names = new ArrayList<>();
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) {
                JSONObject m = memberById(ids.optInt(i));
                if (m != null) names.add(m.optString("name", ""));
            }
        }
        texts.addView(text(names.isEmpty() ? "还没有 bot" : String.join("、", names), 13, DIM, false));
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));

        Button editBtn = smallButton("编辑");
        editBtn.setOnClickListener(v -> showRoomEdit(room));
        row.addView(editBtn);
        row.setOnClickListener(v -> openRoomChat(room));
        return row;
    }

    private void showUsageDialog() {
        toast("正在查额度…");
        JSONObject args = new JSONObject();
        try { args.put("force", false); } catch (Exception ignored) { }
        api.call("getUsage", args, new Api.Callback() {
            @Override public void onOk(JSONObject data) {
                JSONArray items = data.optJSONArray("items");
                StringBuilder sb = new StringBuilder();
                if (items == null || items.length() == 0) {
                    sb.append("还没有 bot，先添加并配置。");
                } else {
                    for (int i = 0; i < items.length(); i++) {
                        JSONObject item = items.optJSONObject(i);
                        if (item == null) continue;
                        JSONObject m = memberById(item.optInt("memberId"));
                        sb.append(m == null ? "bot" : m.optString("name", "bot"))
                                .append("：").append(item.optString("headline", ""));
                        JSONArray detail = item.optJSONArray("detail");
                        if (detail != null && detail.length() > 0) {
                            sb.append("\n").append(detail.optString(0));
                        }
                        if (i < items.length() - 1) sb.append("\n\n");
                    }
                }
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("额度")
                        .setMessage(sb.toString())
                        .setPositiveButton("好", null).show();
            }
            @Override public void onError(String message) { toast(message); }
        });
    }

    private void showInviteDialog() {
        JSONObject args = new JSONObject();
        try {
            args.put("count", 1);
            args.put("label", "Android App 生成");
            args.put("role", "member");
            args.put("expiresInDays", 30);
        } catch (Exception ignored) { }
        api.call("adminCreateInviteCodes", args, new Api.Callback() {
            @Override public void onOk(JSONObject data) {
                JSONArray codes = data.optJSONArray("codes");
                if (!data.optBoolean("ok") || codes == null || codes.length() == 0) {
                    toast(data.optString("error", "生成失败"));
                    return;
                }
                String code = codes.optJSONObject(0).optString("code", "");
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("邀请码（只显示这一次）")
                        .setMessage(code + "\n\n一次性、30 天过期。复制发给朋友，凭码注册。")
                        .setPositiveButton("复制", (d, w) -> {
                            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                            cm.setPrimaryClip(ClipData.newPlainText("TOMO 邀请码", code));
                            toast("已复制");
                        })
                        .setNegativeButton("关闭", null).show();
            }
            @Override public void onError(String message) { toast(message); }
        });
    }

    /* ---------- 聊天 ---------- */

    private void openBotChat(JSONObject bot) {
        int botId = bot.optInt("id");
        // 打开最近的单聊；一条都没有就新建空白单聊（服务端会复用空白，不堆积）
        JSONObject latest = null;
        JSONArray convs = conversations();
        for (int i = 0; i < convs.length(); i++) {
            JSONObject c = convs.optJSONObject(i);
            if (c != null && c.optInt("memberId") == botId) { latest = c; break; }
        }
        if (latest != null) {
            chatConversationId = latest.optInt("id");
            chatRoomId = null;
            chatBotId = botId;
            chatTitle = bot.optString("name", "bot");
            showChat();
        } else {
            createConversation(bot, "");
        }
    }

    private void createConversation(JSONObject bot, String title) {
        JSONObject args = new JSONObject();
        try {
            args.put("memberId", bot.optInt("id"));
            args.put("title", title);
        } catch (Exception ignored) { }
        api.call("createConversation", args, new Api.Callback() {
            @Override public void onOk(JSONObject data) {
                chatConversationId = data.optInt("id");
                chatRoomId = null;
                chatBotId = bot.optInt("id");
                chatTitle = bot.optString("name", "bot");
                refreshState(MainActivity.this::showChat);
            }
            @Override public void onError(String message) { toast(message); }
        });
    }

    private void openRoomChat(JSONObject room) {
        chatRoomId = room.optInt("id");
        chatConversationId = null;
        chatBotId = null;
        chatTitle = room.optString("name", "房间");
        JSONArray ids = room.optJSONArray("memberIds");
        replyTargetId = null;
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) {
                JSONObject m = memberById(ids.optInt(i));
                if (m != null && m.optBoolean("configured")) {
                    replyTargetId = m.optInt("id");
                    break;
                }
            }
        }
        showChat();
    }

    private void showChat() {
        stopPolling();
        screen = Screen.CHAT;
        chatMessages = new ArrayList<>();
        pendingAttachment = null;
        pendingAttachmentBitmap = null;
        LinearLayout root = rootBox();

        // 顶栏
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(10), dp(10), dp(10), dp(8));
        Button backBtn = smallButton("‹ 返回");
        backBtn.setOnClickListener(v -> refreshStateAndHome());
        header.addView(backBtn);
        LinearLayout titleBox = new LinearLayout(this);
        titleBox.setOrientation(LinearLayout.VERTICAL);
        titleBox.setPadding(dp(12), 0, dp(6), 0);
        titleBox.addView(text(chatTitle, 17, TEXT, true));
        String sub = "";
        if (chatRoomId != null) {
            JSONObject room = roomById(chatRoomId);
            JSONArray ids = room == null ? null : room.optJSONArray("memberIds");
            List<String> names = new ArrayList<>();
            if (ids != null) {
                for (int i = 0; i < ids.length(); i++) {
                    JSONObject m = memberById(ids.optInt(i));
                    if (m != null) names.add(m.optString("name", ""));
                }
            }
            sub = names.isEmpty() ? "还没有 bot" : String.join("、", names);
        } else if (chatBotId != null) {
            JSONObject bot = memberById(chatBotId);
            if (bot != null) {
                sub = bot.optBoolean("configured")
                        ? bot.optString("model", "")
                        : "未配置 · 差：" + missingText(bot);
            }
        }
        titleBox.addView(text(sub, 12, DIM, false));
        header.addView(titleBox, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        if (chatConversationId != null && chatBotId != null) {
            Button historyBtn = smallButton("历史");
            historyBtn.setOnClickListener(v -> showHistoryDialog());
            header.addView(historyBtn);
            Button newBtn = smallButton("新对话");
            newBtn.setOnClickListener(v -> {
                JSONObject bot = memberById(chatBotId);
                if (bot != null) createConversation(bot, "");
            });
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            p.leftMargin = dp(8);
            header.addView(newBtn, p);
        }
        if (chatRoomId != null) {
            Button editBtn = smallButton("编辑");
            editBtn.setOnClickListener(v -> {
                JSONObject room = roomById(chatRoomId);
                if (room != null) showRoomEdit(room);
            });
            header.addView(editBtn);
        }
        root.addView(header);

        // 房间：回复 bot 选择条
        if (chatRoomId != null) {
            root.addView(roomMemberChips());
        }

        // 消息区
        messagesScroll = new ScrollView(this);
        messagesBox = new LinearLayout(this);
        messagesBox.setOrientation(LinearLayout.VERTICAL);
        messagesBox.setPadding(dp(14), dp(8), dp(14), dp(14));
        messagesScroll.addView(messagesBox);
        root.addView(messagesScroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        // 待发附件行
        attachmentRow = new LinearLayout(this);
        attachmentRow.setOrientation(LinearLayout.HORIZONTAL);
        attachmentRow.setGravity(Gravity.CENTER_VERTICAL);
        attachmentRow.setPadding(dp(14), dp(4), dp(14), 0);
        attachmentRow.setVisibility(View.GONE);
        root.addView(attachmentRow);

        // 输入栏
        LinearLayout composer = new LinearLayout(this);
        composer.setOrientation(LinearLayout.VERTICAL);
        composer.setPadding(dp(12), dp(8), dp(12), dp(12));
        composer.setBackgroundColor(PANEL);
        composerInput = new EditText(this);
        composerInput.setHint(chatRoomId != null
                ? "说点什么… @某个bot 点名，@所有bot 全员回复"
                : "说点什么…");
        composerInput.setHintTextColor(FAINT);
        composerInput.setTextColor(TEXT);
        composerInput.setTextSize(16);
        composerInput.setBackground(rounded(SURFACE, 16, BORDER));
        composerInput.setPadding(dp(14), dp(12), dp(14), dp(12));
        composerInput.setMinLines(1);
        composerInput.setMaxLines(5);
        composer.addView(composerInput, matchWrap(0));

        LinearLayout composerBtns = new LinearLayout(this);
        composerBtns.setOrientation(LinearLayout.HORIZONTAL);
        composerBtns.setGravity(Gravity.CENTER_VERTICAL);
        Button imageBtn = smallButton("图片");
        imageBtn.setOnClickListener(v -> pickImage());
        composerBtns.addView(imageBtn);
        if (chatRoomId != null) {
            Button atBtn = smallButton("@");
            atBtn.setOnClickListener(v -> showMentionDialog());
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            p.leftMargin = dp(8);
            composerBtns.addView(atBtn, p);
        }
        Button effortBtn = smallButton("推理 " + EFFORT_LABELS[effortIndex]);
        effortBtn.setOnClickListener(v -> {
            effortIndex = (effortIndex + 1) % EFFORT_LABELS.length;
            effortBtn.setText("推理 " + EFFORT_LABELS[effortIndex]);
        });
        LinearLayout.LayoutParams ep = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        ep.leftMargin = dp(8);
        composerBtns.addView(effortBtn, ep);
        View spacer = new View(this);
        composerBtns.addView(spacer, new LinearLayout.LayoutParams(0, 1, 1));
        sendButton = primaryButton("发送");
        sendButton.setMinHeight(dp(44));
        sendButton.setPadding(dp(22), 0, dp(22), 0);
        sendButton.setOnClickListener(v -> sendCurrent());
        composerBtns.addView(sendButton);
        composer.addView(composerBtns, matchWrap(8));
        root.addView(composer);

        setContentView(root);
        loadMessages(null, true);
        startPolling(4_000, () -> {
            if (screen == Screen.CHAT && !sending) loadMessages(null, false);
        });
    }

    private HorizontalScrollView roomMemberChips() {
        HorizontalScrollView scroll = new HorizontalScrollView(this);
        scroll.setHorizontalScrollBarEnabled(false);
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setPadding(dp(14), dp(2), dp(14), dp(8));
        JSONObject room = roomById(chatRoomId);
        JSONArray ids = room == null ? null : room.optJSONArray("memberIds");
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) {
                JSONObject m = memberById(ids.optInt(i));
                if (m == null) continue;
                boolean selected = replyTargetId != null && replyTargetId == m.optInt("id");
                Button chip = smallButton((selected ? "● " : "") + m.optString("name", "bot")
                        + (m.optBoolean("configured") ? "" : "（未配置）"));
                if (selected) {
                    chip.setBackground(rounded(Color.WHITE, 12, 0));
                    chip.setTextColor(Color.BLACK);
                }
                int memberId = m.optInt("id");
                chip.setOnClickListener(v -> {
                    replyTargetId = memberId;
                    showChatKeepMessages();
                });
                LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                p.rightMargin = dp(8);
                row.addView(chip, p);
            }
        }
        scroll.addView(row);
        return scroll;
    }

    /** 切换回复 bot 时重建聊天页但保留已加载消息，避免闪烁重拉。 */
    private void showChatKeepMessages() {
        List<JSONObject> keep = chatMessages;
        boolean keepMore = chatHasMore;
        String draft = composerInput == null ? "" : composerInput.getText().toString();
        showChat();
        chatMessages = keep;
        chatHasMore = keepMore;
        if (composerInput != null) composerInput.setText(draft);
        rebuildMessages(true);
    }

    private void showMentionDialog() {
        JSONObject room = roomById(chatRoomId);
        JSONArray ids = room == null ? null : room.optJSONArray("memberIds");
        List<String> labels = new ArrayList<>();
        labels.add("所有bot");
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) {
                JSONObject m = memberById(ids.optInt(i));
                if (m != null) labels.add(m.optString("name", "bot"));
            }
        }
        new AlertDialog.Builder(this)
                .setTitle("@ 谁回复")
                .setItems(labels.toArray(new String[0]), (d, which) -> {
                    String insert = "@" + labels.get(which) + " ";
                    int start = Math.max(0, composerInput.getSelectionStart());
                    composerInput.getText().insert(start, insert);
                    composerInput.requestFocus();
                })
                .show();
    }

    private void showHistoryDialog() {
        List<JSONObject> mine = new ArrayList<>();
        JSONArray convs = conversations();
        for (int i = 0; i < convs.length(); i++) {
            JSONObject c = convs.optJSONObject(i);
            if (c != null && chatBotId != null && c.optInt("memberId") == chatBotId) mine.add(c);
        }
        if (mine.isEmpty()) { toast("还没有历史对话"); return; }
        String[] labels = new String[mine.size()];
        for (int i = 0; i < mine.size(); i++) {
            JSONObject c = mine.get(i);
            String title = c.optString("title", "");
            labels[i] = (title.isEmpty() ? "（未命名对话）" : title)
                    + "  ·  " + c.optString("updatedAt", "").replace("T", " ").substring(0,
                    Math.min(16, c.optString("updatedAt", "").length()));
        }
        new AlertDialog.Builder(this)
                .setTitle("历史对话")
                .setItems(labels, (d, which) -> {
                    chatConversationId = mine.get(which).optInt("id");
                    showChat();
                })
                .show();
    }

    private void loadMessages(Integer beforeId, boolean scrollBottom) {
        JSONObject args = new JSONObject();
        try {
            args.put("conversationId", chatConversationId == null ? JSONObject.NULL : chatConversationId);
            args.put("roomId", chatRoomId == null ? JSONObject.NULL : chatRoomId);
            args.put("beforeId", beforeId == null ? JSONObject.NULL : beforeId);
            args.put("limit", 50);
        } catch (Exception ignored) { }
        api.call("getMessages", args, new Api.Callback() {
            @Override public void onOk(JSONObject data) {
                if (screen != Screen.CHAT) return;
                JSONArray arr = data.optJSONArray("messages");
                List<JSONObject> page = new ArrayList<>();
                if (arr != null) {
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject m = arr.optJSONObject(i);
                        if (m != null && !isHiddenSystem(m)) page.add(m);
                    }
                }
                if (beforeId != null) {
                    List<JSONObject> merged = new ArrayList<>(page);
                    merged.addAll(chatMessages);
                    chatMessages = merged;
                    chatHasMore = data.optBoolean("hasMore");
                    rebuildMessages(false);
                } else {
                    int oldLast = chatMessages.isEmpty() ? -1
                            : chatMessages.get(chatMessages.size() - 1).optInt("id");
                    int newLast = page.isEmpty() ? -1 : page.get(page.size() - 1).optInt("id");
                    // 保留已上滑加载的更早消息：新页只替换尾部
                    if (!chatMessages.isEmpty() && !page.isEmpty()
                            && chatMessages.get(0).optInt("id") < page.get(0).optInt("id")) {
                        List<JSONObject> merged = new ArrayList<>();
                        for (JSONObject m : chatMessages) {
                            if (m.optInt("id") < page.get(0).optInt("id")) merged.add(m);
                        }
                        merged.addAll(page);
                        chatMessages = merged;
                    } else {
                        chatMessages = page;
                        chatHasMore = data.optBoolean("hasMore");
                    }
                    if (scrollBottom || oldLast != newLast) rebuildMessages(scrollBottom || nearBottom());
                }
            }
            @Override public void onError(String message) {
                if (scrollBottom) toast(message);
            }
        });
    }

    private boolean isHiddenSystem(JSONObject m) {
        if (!"system".equals(m.optString("kind"))) return false;
        String c = m.optString("content", "");
        return c.contains("已加入（") || c.endsWith("已移出团队。") || c.contains("的单聊已开始");
    }

    private boolean nearBottom() {
        if (messagesScroll == null || messagesBox == null) return true;
        int contentH = messagesBox.getHeight();
        int viewH = messagesScroll.getHeight();
        return contentH - viewH - messagesScroll.getScrollY() < dp(160);
    }

    private void rebuildMessages(boolean scrollBottom) {
        if (messagesBox == null) return;
        messagesBox.removeAllViews();
        if (chatHasMore) {
            Button earlier = smallButton("加载更早的消息");
            earlier.setOnClickListener(v -> {
                if (!chatMessages.isEmpty()) {
                    loadMessages(chatMessages.get(0).optInt("id"), false);
                }
            });
            LinearLayout wrap = new LinearLayout(this);
            wrap.setGravity(Gravity.CENTER);
            wrap.addView(earlier);
            messagesBox.addView(wrap, matchWrap(4));
        }
        if (chatMessages.isEmpty()) {
            TextView empty = text("还没有消息，说点什么吧。", 14, DIM, false);
            empty.setGravity(Gravity.CENTER);
            messagesBox.addView(empty, matchWrap(32));
        }
        for (JSONObject m : chatMessages) {
            messagesBox.addView(messageRow(m), matchWrap(10));
        }
        if (sending) {
            TextView thinking = text("思考中…", 13, DIM, false);
            thinking.setPadding(dp(52), dp(2), 0, dp(6));
            messagesBox.addView(thinking);
        }
        if (scrollBottom) {
            messagesScroll.post(() -> messagesScroll.fullScroll(View.FOCUS_DOWN));
        }
    }

    private LinearLayout messageRow(JSONObject m) {
        String kind = m.optString("kind", "member");
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        if ("system".equals(kind) || "task".equals(kind)) {
            row.setGravity(Gravity.CENTER);
            TextView t = text(m.optString("content", ""), 12, FAINT, false);
            t.setGravity(Gravity.CENTER);
            t.setPadding(dp(24), dp(2), dp(24), dp(2));
            row.addView(t);
            return row;
        }
        boolean isUser = "user".equals(kind);
        if (isUser) {
            row.setGravity(Gravity.END);
            LinearLayout bubbleBox = new LinearLayout(this);
            bubbleBox.setOrientation(LinearLayout.VERTICAL);
            bubbleBox.setGravity(Gravity.END);
            bubbleBox.addView(bubble(m, true));
            row.addView(bubbleBox);
        } else {
            row.setGravity(Gravity.START);
            Integer senderId = m.isNull("senderId") ? null : m.optInt("senderId");
            JSONObject sender = senderId == null ? null : memberById(senderId);
            row.addView(avatar(sender, 36));
            LinearLayout bubbleBox = new LinearLayout(this);
            bubbleBox.setOrientation(LinearLayout.VERTICAL);
            bubbleBox.setPadding(dp(10), 0, dp(40), 0);
            String senderName = m.optString("senderName", "");
            if (!senderName.isEmpty()) {
                bubbleBox.addView(text(senderName, 12, DIM, true));
            }
            bubbleBox.addView(bubble(m, false), matchWrap(3));
            row.addView(bubbleBox, new LinearLayout.LayoutParams(
                    0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        }
        return row;
    }

    private LinearLayout bubble(JSONObject m, boolean isUser) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(14), dp(10), dp(14), dp(10));
        box.setBackground(rounded(isUser ? Color.WHITE : SURFACE, 16, isUser ? 0 : BORDER));
        String content = m.optString("content", "");
        if (!content.isEmpty()) {
            TextView t = text(content, 15, isUser ? Color.BLACK : TEXT, false);
            t.setTextIsSelectable(true);
            t.setLineSpacing(0, 1.25f);
            box.addView(t);
        }
        JSONArray attachments = m.optJSONArray("attachments");
        if (attachments != null) {
            for (int i = 0; i < attachments.length(); i++) {
                JSONObject a = attachments.optJSONObject(i);
                if (a == null) continue;
                if ("image".equals(a.optString("kind"))) {
                    String url = a.optString("thumbUrl", "");
                    if (url.isEmpty() || "null".equals(url)) url = a.optString("imageUrl", "");
                    if (!url.isEmpty() && !"null".equals(url)) {
                        ImageView img = new ImageView(this);
                        img.setScaleType(ImageView.ScaleType.FIT_CENTER);
                        img.setAdjustViewBounds(true);
                        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(dp(220), dp(220));
                        p.topMargin = dp(6);
                        img.setLayoutParams(p);
                        String fullUrl = a.optString("imageUrl", "");
                        img.setOnClickListener(v -> {
                            if (!fullUrl.isEmpty() && !"null".equals(fullUrl)) {
                                String full = fullUrl.startsWith("http")
                                        ? fullUrl : api.baseUrl + fullUrl;
                                // blob 要登录 cookie，浏览器打不开；App 内放大看
                                showImageDialog(fullUrl);
                            }
                        });
                        box.addView(img);
                        loadImageInto(img, url);
                    }
                } else {
                    box.addView(text("附件：" + a.optString("name", "文件"), 13,
                            isUser ? Color.DKGRAY : DIM, false), matchWrap(6));
                }
            }
        }
        box.setOnLongClickListener(v -> {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            cm.setPrimaryClip(ClipData.newPlainText("TOMO 消息", content));
            toast("已复制");
            return true;
        });
        return box;
    }

    private void showImageDialog(String url) {
        ImageView img = new ImageView(this);
        img.setScaleType(ImageView.ScaleType.FIT_CENTER);
        img.setAdjustViewBounds(true);
        loadImageInto(img, url);
        new AlertDialog.Builder(this).setView(img).setPositiveButton("关闭", null).show();
    }

    private void pickImage() {
        Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
        intent.setType("image/*");
        try {
            startActivityForResult(Intent.createChooser(intent, "选一张图片"), REQ_PICK_IMAGE);
        } catch (Exception e) {
            toast("打不开图片选择器");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_PICK_IMAGE || resultCode != RESULT_OK || data == null
                || data.getData() == null) return;
        Uri uri = data.getData();
        new Thread(() -> {
            try (InputStream in = getContentResolver().openInputStream(uri)) {
                Bitmap bmp = BitmapFactory.decodeStream(in);
                if (bmp == null) throw new Exception("读不了这张图");
                Bitmap scaled = scaleBitmap(bmp, 1280);
                Bitmap thumb = scaleBitmap(bmp, 480);
                JSONObject att = new JSONObject();
                att.put("name", "image.jpg");
                att.put("mime", "image/jpeg");
                att.put("kind", "image");
                att.put("imageBase64", bitmapBase64(scaled, 85));
                att.put("thumbBase64", bitmapBase64(thumb, 80));
                att.put("size", att.getString("imageBase64").length() * 3 / 4);
                runOnUiThread(() -> {
                    pendingAttachment = att;
                    pendingAttachmentBitmap = thumb;
                    rebuildAttachmentRow();
                });
            } catch (Exception e) {
                runOnUiThread(() -> toast("图片处理失败：" + e.getMessage()));
            }
        }).start();
    }

    private Bitmap scaleBitmap(Bitmap bmp, int maxSide) {
        int w = bmp.getWidth(), h = bmp.getHeight();
        int longest = Math.max(w, h);
        if (longest <= maxSide) return bmp;
        float ratio = (float) maxSide / longest;
        return Bitmap.createScaledBitmap(bmp, Math.round(w * ratio), Math.round(h * ratio), true);
    }

    private String bitmapBase64(Bitmap bmp, int quality) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        bmp.compress(Bitmap.CompressFormat.JPEG, quality, out);
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    private void rebuildAttachmentRow() {
        if (attachmentRow == null) return;
        attachmentRow.removeAllViews();
        if (pendingAttachment == null) {
            attachmentRow.setVisibility(View.GONE);
            return;
        }
        attachmentRow.setVisibility(View.VISIBLE);
        ImageView img = new ImageView(this);
        img.setImageBitmap(pendingAttachmentBitmap);
        img.setScaleType(ImageView.ScaleType.CENTER_CROP);
        attachmentRow.addView(img, new LinearLayout.LayoutParams(dp(52), dp(52)));
        TextView label = text("图片已附上，发送时一起发出", 13, DIM, false);
        label.setPadding(dp(10), 0, dp(10), 0);
        attachmentRow.addView(label, new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        Button remove = smallButton("移除");
        remove.setOnClickListener(v -> {
            pendingAttachment = null;
            pendingAttachmentBitmap = null;
            rebuildAttachmentRow();
        });
        attachmentRow.addView(remove);
    }

    private void sendCurrent() {
        if (sending) return;
        String content = composerInput.getText().toString().trim();
        if (content.isEmpty() && pendingAttachment == null) {
            toast("先写点内容或添加图片再发送");
            return;
        }
        JSONObject args = new JSONObject();
        try {
            args.put("content", content);
            args.put("conversationId", chatConversationId == null ? JSONObject.NULL : chatConversationId);
            args.put("roomId", chatRoomId == null ? JSONObject.NULL : chatRoomId);
            args.put("targetMemberId", chatRoomId != null && replyTargetId != null
                    ? replyTargetId : JSONObject.NULL);
            args.put("reasoningEffort", EFFORT_VALUES[effortIndex]);
            JSONArray atts = new JSONArray();
            if (pendingAttachment != null) atts.put(pendingAttachment);
            args.put("attachments", atts);
        } catch (Exception ignored) { }

        // 乐观上屏
        JSONObject optimistic = new JSONObject();
        try {
            optimistic.put("id", -1);
            optimistic.put("kind", "user");
            optimistic.put("content", content);
            optimistic.put("senderName", "");
            optimistic.put("attachments", new JSONArray());
        } catch (Exception ignored) { }
        chatMessages.add(optimistic);
        composerInput.setText("");
        pendingAttachment = null;
        pendingAttachmentBitmap = null;
        rebuildAttachmentRow();
        sending = true;
        sendButton.setEnabled(false);
        sendButton.setText("发送中");
        rebuildMessages(true);

        api.call("sendMessage", args, 300_000, new Api.Callback() {
            @Override public void onOk(JSONObject data) {
                JSONArray pendingLocal = data.optJSONArray("pendingLocal");
                if (pendingLocal != null && pendingLocal.length() > 0) {
                    handlePendingLocal(pendingLocal, 0);
                } else {
                    finishSend(null);
                }
            }
            @Override public void onError(String message) {
                finishSend(message);
            }
        });
    }

    /** 本地 Ollama：App 直连本机 Ollama 拿回复，再写回服务器消息流。 */
    private void handlePendingLocal(JSONArray pendingLocal, int index) {
        if (index >= pendingLocal.length()) {
            finishSend(null);
            return;
        }
        JSONObject pending = pendingLocal.optJSONObject(index);
        if (pending == null) {
            handlePendingLocal(pendingLocal, index + 1);
            return;
        }
        new Thread(() -> {
            String error = null;
            try {
                String reply = api.callLocalOllamaSync(
                        pending.optString("endpoint", "http://localhost:11434/v1"),
                        pending.optString("model", ""),
                        pending.optJSONArray("turns") == null
                                ? new JSONArray() : pending.optJSONArray("turns"));
                JSONObject args = new JSONObject();
                args.put("memberId", pending.optInt("memberId"));
                args.put("conversationId", pending.isNull("conversationId")
                        ? JSONObject.NULL : pending.optInt("conversationId"));
                args.put("roomId", pending.isNull("roomId")
                        ? JSONObject.NULL : pending.optInt("roomId"));
                args.put("content", reply);
                JSONObject result = api.callSync("postLocalReply", args, 60_000);
                if (!result.optBoolean("ok")) {
                    error = result.optString("error", "本地回复写回失败");
                }
            } catch (Exception e) {
                error = "本地 Ollama 没连上：" + e.getMessage()
                        + "（确认本机 Ollama 在运行；安卓上 localhost 是手机本身）";
            }
            String finalError = error;
            runOnUiThread(() -> {
                if (finalError != null) toast(finalError);
                handlePendingLocal(pendingLocal, index + 1);
            });
        }).start();
    }

    private void finishSend(String error) {
        sending = false;
        if (sendButton != null) {
            sendButton.setEnabled(true);
            sendButton.setText("发送");
        }
        if (error != null) toast(error);
        loadMessages(null, true);
        refreshState(null);
    }

    /* ---------- 编辑 bot ---------- */

    private void showBotEdit(JSONObject existing) {
        stopPolling();
        screen = Screen.BOT_EDIT;
        boolean isNew = existing == null;
        boolean isWork = existing != null && "work".equals(existing.optString("agentType"));
        final String[] accessType = {existing == null ? "vendor" : existing.optString("accessType", "vendor")};
        final String[] avatarEmoji = {existing == null ? "" : existing.optString("avatarEmoji", "")};
        final String[] avatarColor = {existing == null ? "" : existing.optString("avatarColor", "")};

        LinearLayout root = rootBox();
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(10), dp(10), dp(14), dp(8));
        Button backBtn = smallButton("‹ 返回");
        backBtn.setOnClickListener(v -> showHome());
        header.addView(backBtn);
        TextView title = text(isNew ? "添加 bot" : "编辑 bot", 18, TEXT, true);
        title.setPadding(dp(12), 0, 0, 0);
        header.addView(title);
        root.addView(header);

        ScrollView scroll = new ScrollView(this);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(18), dp(6), dp(18), dp(28));
        scroll.addView(box);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        EditText nameInput = input("名称", false);
        EditText endpointInput = input("baseURL，如 https://api.deepseek.com/v1", false);
        EditText modelInput = input("模型名（点拉取模型从官网选）", false);
        EditText apiKeyInput = input(existing != null && existing.optBoolean("hasApiKey")
                ? "API Key（已保存，留空不改）" : "API Key", true);
        EditText commandInput = input("启动命令，如 claude / codex", false);
        if (existing != null) {
            nameInput.setText(existing.optString("name", ""));
            endpointInput.setText(existing.optString("endpoint", ""));
            modelInput.setText(existing.optString("model", ""));
            commandInput.setText(existing.optString("command", ""));
        }

        if (!isWork) {
            box.addView(text("选一家（自动填地址和模型）", 13, DIM, true), matchWrap(4));
            HorizontalScrollView presetScroll = new HorizontalScrollView(this);
            presetScroll.setHorizontalScrollBarEnabled(false);
            LinearLayout presetRow = new LinearLayout(this);
            presetRow.setOrientation(LinearLayout.HORIZONTAL);
            presetRow.setPadding(0, dp(8), 0, dp(4));
            for (Preset preset : PRESETS) {
                Button chip = smallButton(preset.name);
                chip.setOnClickListener(v -> {
                    nameInput.setText(preset.name.equals("自定义") ? nameInput.getText().toString() : preset.name);
                    endpointInput.setText(preset.endpoint);
                    modelInput.setText(preset.model);
                    accessType[0] = preset.accessType;
                    avatarEmoji[0] = "brand:" + preset.id;
                    avatarColor[0] = preset.color;
                    toast("已填 " + preset.name + "，再填 API Key 保存");
                });
                LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                p.rightMargin = dp(8);
                presetRow.addView(chip, p);
            }
            presetScroll.addView(presetRow);
            box.addView(presetScroll);
        }

        box.addView(text("名称", 13, DIM, true), matchWrap(14));
        box.addView(nameInput, matchWrap(6));
        if (isWork) {
            box.addView(text("启动命令（工作 agent）", 13, DIM, true), matchWrap(14));
            box.addView(commandInput, matchWrap(6));
            box.addView(text("工作 agent 在服务器端暂为占位回复，CLI 接入后生效。", 12, FAINT, false),
                    matchWrap(10));
        } else {
            box.addView(text("baseURL", 13, DIM, true), matchWrap(14));
            box.addView(endpointInput, matchWrap(6));
            box.addView(text("模型", 13, DIM, true), matchWrap(14));
            box.addView(modelInput, matchWrap(6));
            box.addView(text("API Key（只存服务器，不回显）", 13, DIM, true), matchWrap(14));
            box.addView(apiKeyInput, matchWrap(6));

            LinearLayout toolRow = new LinearLayout(this);
            toolRow.setOrientation(LinearLayout.HORIZONTAL);
            Button modelsBtn = ghostButton("拉取模型");
            Button testBtn = ghostButton("测试连接");
            toolRow.addView(modelsBtn, new LinearLayout.LayoutParams(0,
                    ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(0,
                    ViewGroup.LayoutParams.WRAP_CONTENT, 1);
            tp.leftMargin = dp(10);
            toolRow.addView(testBtn, tp);
            box.addView(toolRow, matchWrap(16));

            TextView resultView = text("", 14, DIM, false);
            box.addView(resultView, matchWrap(12));

            modelsBtn.setOnClickListener(v -> {
                JSONObject args = botFormArgs(existing, endpointInput, modelInput, apiKeyInput, accessType[0]);
                resultView.setText("正在向官网拉取模型…");
                api.call("listModels", args, new Api.Callback() {
                    @Override public void onOk(JSONObject data) {
                        JSONArray models = data.optJSONArray("models");
                        if (!data.optBoolean("ok") || models == null || models.length() == 0) {
                            resultView.setText(data.optString("message", "拉取失败，检查 baseURL 和 Key"));
                            return;
                        }
                        String[] labels = new String[models.length()];
                        for (int i = 0; i < models.length(); i++) labels[i] = models.optString(i);
                        resultView.setText("拉到 " + labels.length + " 个模型，选一个");
                        new AlertDialog.Builder(MainActivity.this)
                                .setTitle("选择模型")
                                .setItems(labels, (d, which) -> modelInput.setText(labels[which]))
                                .show();
                    }
                    @Override public void onError(String message) { resultView.setText(message); }
                });
            });
            testBtn.setOnClickListener(v -> {
                JSONObject args = botFormArgs(existing, endpointInput, modelInput, apiKeyInput, accessType[0]);
                resultView.setText("正在测试连接…");
                api.call("testConnection", args, 90_000, new Api.Callback() {
                    @Override public void onOk(JSONObject data) {
                        resultView.setTextColor(data.optBoolean("ok") ? GREEN : RED);
                        resultView.setText(data.optString("message", ""));
                    }
                    @Override public void onError(String message) {
                        resultView.setTextColor(RED);
                        resultView.setText(message);
                    }
                });
            });
        }

        Button saveBtn = primaryButton("保存");
        box.addView(saveBtn, matchWrap(22));
        saveBtn.setOnClickListener(v -> {
            String name = nameInput.getText().toString().trim();
            if (name.isEmpty()) { toast("先填名称"); return; }
            JSONObject args = new JSONObject();
            try {
                args.put("id", isNew ? JSONObject.NULL : existing.optInt("id"));
                args.put("name", name);
                // 未在原生端编辑的字段原样带回，不覆盖网页版设的性格/头像/说明
                args.put("role", existing == null ? "" : existing.optString("role", ""));
                args.put("description", existing == null ? "" : existing.optString("description", ""));
                args.put("agentType", isWork ? "work" : "chat");
                args.put("accessType", isWork
                        ? existing.optString("accessType", "manual") : accessType[0]);
                args.put("connectionStatus", "pending");
                args.put("endpoint", endpointInput.getText().toString().trim());
                args.put("model", modelInput.getText().toString().trim());
                args.put("apiKey", apiKeyInput.getText().toString().trim());
                args.put("clearApiKey", false);
                args.put("command", commandInput.getText().toString().trim());
                args.put("workdir", existing == null ? "" : existing.optString("workdir", ""));
                args.put("machine", existing == null ? "" : existing.optString("machine", ""));
                args.put("accessNote", existing == null ? "" : existing.optString("accessNote", ""));
                args.put("personaPreset", existing == null ? "" : existing.optString("personaPreset", ""));
                args.put("speakingStyle", existing == null ? "" : existing.optString("speakingStyle", ""));
                args.put("personaCustom", existing == null ? "" : existing.optString("personaCustom", ""));
                args.put("workDuties", existing == null ? "" : existing.optString("workDuties", ""));
                args.put("workStyle", existing == null ? "" : existing.optString("workStyle", ""));
                args.put("workCustom", existing == null ? "" : existing.optString("workCustom", ""));
                args.put("usagePercent", existing == null || existing.isNull("usagePercent")
                        ? JSONObject.NULL : existing.optInt("usagePercent"));
                args.put("avatarEmoji", avatarEmoji[0]);
                args.put("avatarColor", avatarColor[0]);
            } catch (Exception ignored) { }
            saveBtn.setEnabled(false);
            api.call("saveMember", args, new Api.Callback() {
                @Override public void onOk(JSONObject data) {
                    if (data.optBoolean("ok")) {
                        toast("已保存");
                        refreshStateAndHome();
                    } else {
                        saveBtn.setEnabled(true);
                        toast(data.optString("error", "保存失败"));
                    }
                }
                @Override public void onError(String message) {
                    saveBtn.setEnabled(true);
                    toast(message);
                }
            });
        });

        if (!isNew) {
            Button deleteBtn = ghostButton("删除这个 bot");
            deleteBtn.setTextColor(RED);
            box.addView(deleteBtn, matchWrap(12));
            deleteBtn.setOnClickListener(v -> new AlertDialog.Builder(this)
                    .setTitle("删除「" + existing.optString("name", "bot") + "」？")
                    .setMessage("连同它的单聊记录一起删，并从所有房间移出，不能恢复。")
                    .setPositiveButton("删除", (d, w) -> {
                        JSONObject args = new JSONObject();
                        try { args.put("id", existing.optInt("id")); } catch (Exception ignored) { }
                        api.call("deleteMember", args, new Api.Callback() {
                            @Override public void onOk(JSONObject data) {
                                if (data.optBoolean("ok")) refreshStateAndHome();
                                else toast(data.optString("error", "删除失败"));
                            }
                            @Override public void onError(String message) { toast(message); }
                        });
                    })
                    .setNegativeButton("取消", null).show());
        }

        setContentView(root);
    }

    private JSONObject botFormArgs(JSONObject existing, EditText endpointInput,
                                   EditText modelInput, EditText apiKeyInput, String accessType) {
        JSONObject args = new JSONObject();
        try {
            args.put("memberId", existing == null ? JSONObject.NULL : existing.optInt("id"));
            args.put("endpoint", endpointInput.getText().toString().trim());
            args.put("model", modelInput.getText().toString().trim());
            args.put("apiKey", apiKeyInput.getText().toString().trim());
            args.put("accessType", accessType);
        } catch (Exception ignored) { }
        return args;
    }

    /* ---------- 编辑房间 ---------- */

    private void showRoomEdit(JSONObject existing) {
        stopPolling();
        screen = Screen.ROOM_EDIT;
        boolean isNew = existing == null;
        LinearLayout root = rootBox();
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(10), dp(10), dp(14), dp(8));
        Button backBtn = smallButton("‹ 返回");
        backBtn.setOnClickListener(v -> showHome());
        header.addView(backBtn);
        TextView title = text(isNew ? "新建房间" : "编辑房间", 18, TEXT, true);
        title.setPadding(dp(12), 0, 0, 0);
        header.addView(title);
        root.addView(header);

        ScrollView scroll = new ScrollView(this);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(18), dp(6), dp(18), dp(28));
        scroll.addView(box);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        box.addView(text("房间名称", 13, DIM, true), matchWrap(4));
        EditText nameInput = input("如：三家对比", false);
        if (existing != null) nameInput.setText(existing.optString("name", ""));
        box.addView(nameInput, matchWrap(6));

        box.addView(text("成员（只有配置好的 bot 能加入）", 13, DIM, true), matchWrap(18));
        JSONArray currentIds = existing == null ? new JSONArray() : existing.optJSONArray("memberIds");
        Map<Integer, CheckBox> checks = new HashMap<>();
        for (JSONObject bot : bots()) {
            boolean inRoom = false;
            if (currentIds != null) {
                for (int i = 0; i < currentIds.length(); i++) {
                    if (currentIds.optInt(i) == bot.optInt("id")) inRoom = true;
                }
            }
            CheckBox check = new CheckBox(this);
            boolean configured = bot.optBoolean("configured");
            check.setText(bot.optString("name", "bot")
                    + (configured ? " · " + bot.optString("model", "")
                    : "（未配置 · 差：" + missingText(bot) + "）"));
            check.setTextColor(configured || inRoom ? TEXT : FAINT);
            check.setTextSize(15);
            check.setChecked(inRoom);
            check.setEnabled(configured || inRoom);
            check.setPadding(dp(6), dp(10), dp(6), dp(10));
            checks.put(bot.optInt("id"), check);
            box.addView(check, matchWrap(2));
        }
        if (bots().isEmpty()) {
            box.addView(text("还没有 bot，先回首页添加并配置。", 14, DIM, false), matchWrap(8));
        }

        Button saveBtn = primaryButton(isNew ? "创建房间" : "保存");
        box.addView(saveBtn, matchWrap(22));
        saveBtn.setOnClickListener(v -> {
            String name = nameInput.getText().toString().trim();
            if (name.isEmpty()) { toast("先填房间名称"); return; }
            JSONArray memberIds = new JSONArray();
            for (Map.Entry<Integer, CheckBox> e : checks.entrySet()) {
                if (e.getValue().isChecked()) memberIds.put(e.getKey().intValue());
            }
            JSONObject args = new JSONObject();
            try {
                if (!isNew) args.put("id", existing.optInt("id"));
                args.put("name", name);
                args.put("memberIds", memberIds);
            } catch (Exception ignored) { }
            saveBtn.setEnabled(false);
            api.call(isNew ? "createRoom" : "updateRoom", args, new Api.Callback() {
                @Override public void onOk(JSONObject data) {
                    if (data.optBoolean("ok")) {
                        toast(isNew ? "房间建好了" : "已保存");
                        refreshStateAndHome();
                    } else {
                        saveBtn.setEnabled(true);
                        toast(data.optString("error", "保存失败"));
                    }
                }
                @Override public void onError(String message) {
                    saveBtn.setEnabled(true);
                    toast(message);
                }
            });
        });

        if (!isNew) {
            Button deleteBtn = ghostButton("删除这个房间");
            deleteBtn.setTextColor(RED);
            box.addView(deleteBtn, matchWrap(12));
            deleteBtn.setOnClickListener(v -> new AlertDialog.Builder(this)
                    .setTitle("删除房间「" + existing.optString("name", "") + "」？")
                    .setMessage("房间消息一起删，不能恢复。")
                    .setPositiveButton("删除", (d, w) -> {
                        JSONObject args = new JSONObject();
                        try { args.put("id", existing.optInt("id")); } catch (Exception ignored) { }
                        api.call("deleteRoom", args, new Api.Callback() {
                            @Override public void onOk(JSONObject data) {
                                if (data.optBoolean("ok")) refreshStateAndHome();
                                else toast(data.optString("error", "删除失败"));
                            }
                            @Override public void onError(String message) { toast(message); }
                        });
                    })
                    .setNegativeButton("取消", null).show());
        }

        setContentView(root);
    }

    @Override
    public void onBackPressed() {
        switch (screen) {
            case CHAT:
            case BOT_EDIT:
            case ROOM_EDIT:
                refreshStateAndHome();
                break;
            case HOME:
                moveTaskToBack(true);
                break;
            default:
                super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        stopPolling();
        super.onDestroy();
    }
}
