using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace TOMO;

/// <summary>
/// TOMO 服务器 API 客户端：POST {服务器}/actions {"action": "...", "args": {...}}
/// 返回 {"data": {...}} 或 {"error": "人话原因"}，与网页版/安卓版同一协议。
/// 会话 token 随 args.sessionToken 携带（服务端只存哈希校验）。
/// </summary>
public sealed class Api
{
    public const string DefaultServer = "http://115.29.166.209/tomo/";

    private static readonly HttpClient Http = new()
    {
        Timeout = Timeout.InfiniteTimeSpan, // 每请求单独设超时（聊天等回复要几分钟）
    };

    public string BaseUrl { get; set; }
    public string SessionToken { get; set; } = "";

    public Api(string baseUrl, string sessionToken)
    {
        BaseUrl = baseUrl;
        SessionToken = sessionToken ?? "";
    }

    public async Task<JsonObject> CallAsync(string action, JsonObject? args = null,
        int timeoutSeconds = 60)
    {
        var payloadArgs = args is null ? new JsonObject() : (JsonObject)args.DeepClone();
        if (!string.IsNullOrEmpty(SessionToken) && !payloadArgs.ContainsKey("sessionToken"))
            payloadArgs["sessionToken"] = SessionToken;
        var payload = new JsonObject { ["action"] = action, ["args"] = payloadArgs };

        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(timeoutSeconds));
        using var req = new HttpRequestMessage(HttpMethod.Post, BaseUrl + "actions");
        req.Content = new StringContent(payload.ToJsonString(), Encoding.UTF8, "application/json");
        req.Headers.UserAgent.ParseAdd($"TOMO-Windows/{AppVersion}");
        HttpResponseMessage resp;
        try
        {
            resp = await Http.SendAsync(req, cts.Token);
        }
        catch (TaskCanceledException)
        {
            throw new Exception("请求超时，检查网络或服务器地址后重试");
        }
        catch (HttpRequestException e)
        {
            throw new Exception("连不上服务器：" + e.Message);
        }
        var text = await resp.Content.ReadAsStringAsync(cts.Token);
        JsonObject? json;
        try
        {
            json = JsonNode.Parse(text) as JsonObject;
        }
        catch
        {
            throw new Exception($"服务器返回异常（HTTP {(int)resp.StatusCode}），确认服务器地址没填错");
        }
        if (json is null) throw new Exception("服务器返回为空");
        if (json.TryGetPropertyValue("error", out var errorNode))
            throw new Exception(errorNode?.GetValue<string>() ?? "服务器出错，稍后再试");
        return json["data"] as JsonObject ?? new JsonObject();
    }

    /// <summary>拉取头像/附件图片字节（blob 接口要登录 cookie）。</summary>
    public async Task<byte[]> FetchBytesAsync(string url)
    {
        var full = url.StartsWith("http://") || url.StartsWith("https://")
            ? url
            : BaseUrl + url.TrimStart('/');
        using var req = new HttpRequestMessage(HttpMethod.Get, full);
        if (!string.IsNullOrEmpty(SessionToken))
            req.Headers.Add("Cookie", "tomo_session=" + SessionToken);
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        using var resp = await Http.SendAsync(req, cts.Token);
        resp.EnsureSuccessStatusCode();
        return await resp.Content.ReadAsByteArrayAsync(cts.Token);
    }

    /// <summary>本地 Ollama 直连：POST {endpoint}/chat/completions，返回回复文本。</summary>
    public async Task<string> CallLocalOllamaAsync(string endpoint, string model, JsonArray turns)
    {
        var baseUrl = endpoint.TrimEnd('/');
        var payload = new JsonObject
        {
            ["model"] = model,
            ["messages"] = turns.DeepClone(),
            ["stream"] = false,
        };
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(300));
        using var req = new HttpRequestMessage(HttpMethod.Post, baseUrl + "/chat/completions");
        req.Content = new StringContent(payload.ToJsonString(), Encoding.UTF8, "application/json");
        HttpResponseMessage resp;
        try
        {
            resp = await Http.SendAsync(req, cts.Token);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
        {
            throw new Exception("本地 Ollama 没连上：" + e.Message + "（确认 Ollama 在运行）");
        }
        var text = await resp.Content.ReadAsStringAsync(cts.Token);
        var json = JsonNode.Parse(text) as JsonObject;
        var content = json?["choices"]?[0]?["message"]?["content"]?.GetValue<string>() ?? "";
        if (string.IsNullOrEmpty(content))
            throw new Exception($"本地 Ollama 没返回内容（HTTP {(int)resp.StatusCode}）");
        return content;
    }

    public static string AppVersion =>
        typeof(Api).Assembly.GetName().Version?.ToString(3) ?? "0.1.0";

    public static string NormalizeServer(string raw)
    {
        var url = (raw ?? "").Trim();
        if (url.Length == 0) return DefaultServer;
        if (!url.StartsWith("http://") && !url.StartsWith("https://")) url = "http://" + url;
        if (!url.EndsWith('/')) url += "/";
        return url;
    }
}

/// <summary>本机配置：服务器地址 + 会话 token，存 %AppData%\TOMO\config.json。</summary>
public sealed class LocalConfig
{
    public string ServerUrl { get; set; } = Api.DefaultServer;
    public string SessionToken { get; set; } = "";

    private static string FilePath => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "TOMO", "config.json");

    public static LocalConfig Load()
    {
        try
        {
            if (File.Exists(FilePath))
            {
                var cfg = JsonSerializer.Deserialize<LocalConfig>(File.ReadAllText(FilePath));
                if (cfg is not null) return cfg;
            }
        }
        catch { /* 配置坏了就用默认，重新登录 */ }
        return new LocalConfig();
    }

    public void Save()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
        File.WriteAllText(FilePath, JsonSerializer.Serialize(this));
    }
}

/// <summary>JsonObject 便捷读取（服务端字段缺失时给默认值，不崩）。</summary>
public static class JsonExt
{
    public static string Str(this JsonObject? obj, string key, string fallback = "")
    {
        try
        {
            return obj?[key]?.GetValue<string>() ?? fallback;
        }
        catch { return fallback; }
    }

    public static int Int(this JsonObject? obj, string key, int fallback = 0)
    {
        try
        {
            return obj?[key]?.GetValue<int>() ?? fallback;
        }
        catch { return fallback; }
    }

    public static bool Bool(this JsonObject? obj, string key, bool fallback = false)
    {
        try
        {
            return obj?[key]?.GetValue<bool>() ?? fallback;
        }
        catch { return fallback; }
    }

    public static JsonArray Arr(this JsonObject? obj, string key) =>
        obj?[key] as JsonArray ?? new JsonArray();

    public static JsonObject? Obj(this JsonObject? obj, string key) =>
        obj?[key] as JsonObject;

    public static bool IsNull(this JsonObject? obj, string key) =>
        obj is null || !obj.ContainsKey(key) || obj[key] is null;
}
