using System.Text.Json.Nodes;

namespace TOMO;

/// <summary>bot 预设（与网页版/安卓版同一份）：选中自动填名称/baseURL/模型，只需再填 Key。</summary>
internal sealed record Preset(string Id, string Name, string Endpoint, string Model,
    string Color, string AccessType);

internal static class Presets
{
    public static readonly Preset[] Chat =
    {
        new("deepseek", "DeepSeek", "https://api.deepseek.com/v1", "deepseek-chat", "#4d6bfe", "vendor"),
        new("openai", "OpenAI", "https://api.openai.com/v1", "gpt-4o-mini", "#10a37f", "vendor"),
        new("claude", "Claude", "https://api.anthropic.com/v1", "claude-sonnet-4-5", "#d97757", "vendor"),
        new("gemini", "Gemini", "https://generativelanguage.googleapis.com/v1beta/openai", "gemini-2.5-flash", "#4285f4", "vendor"),
        new("kimi", "Kimi", "https://api.moonshot.cn/v1", "moonshot-v1-8k", "#16161a", "vendor"),
        new("qwen", "通义千问", "https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen-plus", "#6c3df4", "vendor"),
        new("glm", "智谱 GLM", "https://open.bigmodel.cn/api/paas/v4", "glm-4-plus", "#3859ff", "vendor"),
        new("minimax", "MiniMax", "https://api.minimaxi.com/v1", "MiniMax-M3", "#e73562", "vendor"),
        new("grok", "Grok", "https://api.x.ai/v1", "grok-4", "#1f2937", "vendor"),
        new("ollama", "本地 Ollama", "http://localhost:11434/v1", "qwen3:8b", "#26262b", "local"),
        new("custom-chat", "自定义", "", "", "#334155", "vendor"),
    };
}

/// <summary>添加/编辑 bot：预设、baseURL、模型（官网拉取）、Key、测试连接、保存/删除。</summary>
internal sealed class BotEditForm : Form
{
    private readonly MainForm _main;
    private readonly JsonObject? _existing;
    private readonly bool _isWork;
    private string _accessType;
    private string _avatarEmoji;
    private string _avatarColor;

    private readonly TextBox _nameInput = MainForm.Input("名称");
    private readonly TextBox _endpointInput = MainForm.Input("baseURL，如 https://api.deepseek.com/v1");
    private readonly TextBox _modelInput = MainForm.Input("模型名（点拉取模型从官网选）");
    private readonly TextBox _apiKeyInput;
    private readonly TextBox _commandInput = MainForm.Input("启动命令，如 claude / codex");
    private readonly Label _resultLabel = MainForm.LabelOf("", 10.5f, MainForm.Dim);
    private readonly Button _saveButton = MainForm.PrimaryButton("保存");

    public BotEditForm(MainForm main, JsonObject? existing)
    {
        _main = main;
        _existing = existing;
        _isWork = existing is not null && existing.Str("agentType") == "work";
        _accessType = existing?.Str("accessType", "vendor") ?? "vendor";
        _avatarEmoji = existing?.Str("avatarEmoji") ?? "";
        _avatarColor = existing?.Str("avatarColor") ?? "";
        _apiKeyInput = MainForm.Input(
            existing is not null && existing.Bool("hasApiKey")
                ? "API Key（已保存，留空不改）" : "API Key", password: true);

        Text = existing is null ? "添加 bot" : "编辑 bot";
        Width = 560;
        Height = _isWork ? 420 : 640;
        BackColor = MainForm.Panel;
        ForeColor = MainForm.TextColor;
        StartPosition = FormStartPosition.CenterParent;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        AutoScaleDimensions = new SizeF(96F, 96F);
        AutoScaleMode = AutoScaleMode.Dpi;
        Font = new Font("Microsoft YaHei UI", 10.5f);

        var y = 18;
        if (!_isWork)
        {
            var presetLabel = MainForm.LabelOf("选一家（自动填地址和模型）", 10.5f, MainForm.Dim, true);
            presetLabel.Location = new Point(24, y);
            Controls.Add(presetLabel);
            y += 28;
            var presetRow = new FlowLayoutPanel
            {
                Location = new Point(24, y),
                Size = new Size(500, 84),
                FlowDirection = FlowDirection.LeftToRight,
                WrapContents = true,
            };
            foreach (var preset in Presets.Chat)
            {
                var chip = MainForm.GhostButton(preset.Name);
                chip.AutoSize = true;
                chip.Height = 34;
                chip.Click += (_, _) =>
                {
                    if (preset.Name != "自定义") _nameInput.Text = preset.Name;
                    _endpointInput.Text = preset.Endpoint;
                    _modelInput.Text = preset.Model;
                    _accessType = preset.AccessType;
                    _avatarEmoji = "brand:" + preset.Id;
                    _avatarColor = preset.Color;
                    _resultLabel.Text = $"已填 {preset.Name}，再填 API Key 保存";
                };
                presetRow.Controls.Add(chip);
            }
            Controls.Add(presetRow);
            y += 92;
        }

        AddField("名称", _nameInput, ref y);
        if (_isWork)
        {
            AddField("启动命令（工作 agent）", _commandInput, ref y);
            var note = MainForm.LabelOf("工作 agent 在服务器端暂为占位回复，CLI 接入后生效。",
                9.5f, MainForm.Faint);
            note.Location = new Point(24, y);
            Controls.Add(note);
            y += 30;
        }
        else
        {
            AddField("baseURL", _endpointInput, ref y);
            AddField("模型", _modelInput, ref y);
            AddField("API Key（只存服务器，不回显）", _apiKeyInput, ref y);

            var modelsBtn = MainForm.GhostButton("拉取模型");
            modelsBtn.SetBounds(24, y, 240, 40);
            modelsBtn.Click += async (_, _) => await ListModelsAsync();
            Controls.Add(modelsBtn);
            var testBtn = MainForm.GhostButton("测试连接");
            testBtn.SetBounds(276, y, 240, 40);
            testBtn.Click += async (_, _) => await TestConnectionAsync();
            Controls.Add(testBtn);
            y += 52;
            _resultLabel.SetBounds(24, y, 492, 52);
            _resultLabel.AutoSize = false;
            Controls.Add(_resultLabel);
            y += 58;
        }

        _saveButton.SetBounds(24, y, 492, 44);
        _saveButton.Click += async (_, _) => await SaveAsync();
        Controls.Add(_saveButton);
        y += 56;

        if (existing is not null)
        {
            var deleteBtn = MainForm.GhostButton("删除这个 bot");
            deleteBtn.ForeColor = MainForm.Red;
            deleteBtn.SetBounds(24, y, 492, 40);
            deleteBtn.Click += async (_, _) => await DeleteAsync();
            Controls.Add(deleteBtn);
        }

        if (existing is not null)
        {
            _nameInput.Text = existing.Str("name");
            _endpointInput.Text = existing.Str("endpoint");
            _modelInput.Text = existing.Str("model");
            _commandInput.Text = existing.Str("command");
        }
    }

    private void AddField(string label, TextBox input, ref int y)
    {
        var labelControl = MainForm.LabelOf(label, 10.5f, MainForm.Dim, true);
        labelControl.Location = new Point(24, y);
        Controls.Add(labelControl);
        y += 26;
        input.SetBounds(24, y, 492, 42);
        Controls.Add(input);
        y += 52;
    }

    private JsonObject FormArgs() => new()
    {
        ["memberId"] = _existing is null ? null : _existing.Int("id"),
        ["endpoint"] = _endpointInput.Text.Trim(),
        ["model"] = _modelInput.Text.Trim(),
        ["apiKey"] = _apiKeyInput.Text.Trim(),
        ["accessType"] = _accessType,
    };

    private async Task ListModelsAsync()
    {
        _resultLabel.ForeColor = MainForm.Dim;
        _resultLabel.Text = "正在向官网拉取模型…";
        try
        {
            var data = await _main.Api.CallAsync("listModels", FormArgs());
            var models = data.Arr("models")
                .Select(n => n?.GetValue<string>() ?? "").Where(s => s.Length > 0).ToList();
            if (!data.Bool("ok") || models.Count == 0)
            {
                _resultLabel.Text = data.Str("message", "拉取失败，检查 baseURL 和 Key");
                return;
            }
            _resultLabel.Text = $"拉到 {models.Count} 个模型，选一个";
            using var dialog = new Form
            {
                Text = "选择模型",
                Width = 420,
                Height = 480,
                BackColor = MainForm.Panel,
                ForeColor = MainForm.TextColor,
                StartPosition = FormStartPosition.CenterParent,
                FormBorderStyle = FormBorderStyle.FixedDialog,
                MaximizeBox = false,
                MinimizeBox = false,
                AutoScaleDimensions = new SizeF(96F, 96F),
                AutoScaleMode = AutoScaleMode.Dpi,
            };
            var list = new ListBox
            {
                Dock = DockStyle.Fill,
                BackColor = MainForm.Panel,
                ForeColor = MainForm.TextColor,
                BorderStyle = BorderStyle.None,
                Font = new Font("Microsoft YaHei UI", 11.5f),
                ItemHeight = 34,
            };
            list.Items.AddRange(models.Cast<object>().ToArray());
            list.DoubleClick += (_, _) => dialog.DialogResult = DialogResult.OK;
            dialog.Controls.Add(list);
            if (dialog.ShowDialog(this) == DialogResult.OK && list.SelectedItem is string picked)
                _modelInput.Text = picked;
        }
        catch (Exception e)
        {
            _resultLabel.Text = e.Message;
        }
    }

    private async Task TestConnectionAsync()
    {
        _resultLabel.ForeColor = MainForm.Dim;
        _resultLabel.Text = "正在测试连接…";
        try
        {
            var data = await _main.Api.CallAsync("testConnection", FormArgs(), timeoutSeconds: 90);
            _resultLabel.ForeColor = data.Bool("ok") ? MainForm.Green : MainForm.Red;
            _resultLabel.Text = data.Str("message");
        }
        catch (Exception e)
        {
            _resultLabel.ForeColor = MainForm.Red;
            _resultLabel.Text = e.Message;
        }
    }

    private async Task SaveAsync()
    {
        var name = _nameInput.Text.Trim();
        if (name.Length == 0)
        {
            MessageBox.Show("先填名称", "TOMO");
            return;
        }
        var e = _existing;
        var args = new JsonObject
        {
            ["id"] = e is null ? null : e.Int("id"),
            ["name"] = name,
            // 未在原生端编辑的字段原样带回，不覆盖网页版设的性格/头像/说明
            ["role"] = e?.Str("role") ?? "",
            ["description"] = e?.Str("description") ?? "",
            ["agentType"] = _isWork ? "work" : "chat",
            ["accessType"] = _isWork ? e!.Str("accessType", "manual") : _accessType,
            ["connectionStatus"] = "pending",
            ["endpoint"] = _endpointInput.Text.Trim(),
            ["model"] = _modelInput.Text.Trim(),
            ["apiKey"] = _apiKeyInput.Text.Trim(),
            ["clearApiKey"] = false,
            ["command"] = _commandInput.Text.Trim(),
            ["workdir"] = e?.Str("workdir") ?? "",
            ["machine"] = e?.Str("machine") ?? "",
            ["accessNote"] = e?.Str("accessNote") ?? "",
            ["personaPreset"] = e?.Str("personaPreset") ?? "",
            ["speakingStyle"] = e?.Str("speakingStyle") ?? "",
            ["personaCustom"] = e?.Str("personaCustom") ?? "",
            ["workDuties"] = e?.Str("workDuties") ?? "",
            ["workStyle"] = e?.Str("workStyle") ?? "",
            ["workCustom"] = e?.Str("workCustom") ?? "",
            ["usagePercent"] = e is null || e.IsNull("usagePercent") ? null : e.Int("usagePercent"),
            ["avatarEmoji"] = _avatarEmoji,
            ["avatarColor"] = _avatarColor,
        };
        _saveButton.Enabled = false;
        try
        {
            var data = await _main.Api.CallAsync("saveMember", args);
            if (data.Bool("ok"))
            {
                DialogResult = DialogResult.OK;
                Close();
            }
            else
            {
                MessageBox.Show(data.Str("error", "保存失败"), "TOMO",
                    MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }
        catch (Exception ex)
        {
            MessageBox.Show(ex.Message, "TOMO", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        finally
        {
            _saveButton.Enabled = true;
        }
    }

    private async Task DeleteAsync()
    {
        if (_existing is null) return;
        var confirm = MessageBox.Show(
            $"删除「{_existing.Str("name", "bot")}」？连同它的单聊记录一起删，并从所有房间移出，不能恢复。",
            "TOMO", MessageBoxButtons.OKCancel, MessageBoxIcon.Warning);
        if (confirm != DialogResult.OK) return;
        try
        {
            var data = await _main.Api.CallAsync("deleteMember",
                new JsonObject { ["id"] = _existing.Int("id") });
            if (data.Bool("ok"))
            {
                DialogResult = DialogResult.OK;
                Close();
            }
            else
            {
                MessageBox.Show(data.Str("error", "删除失败"), "TOMO");
            }
        }
        catch (Exception ex)
        {
            MessageBox.Show(ex.Message, "TOMO", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }
}

/// <summary>新建/编辑房间：名称 + 成员勾选（未配置 bot 不能加入）+ 删除。</summary>
internal sealed class RoomEditForm : Form
{
    private readonly MainForm _main;
    private readonly JsonObject? _existing;
    private readonly TextBox _nameInput = MainForm.Input("如：三家对比");
    private readonly Dictionary<int, CheckBox> _checks = new();
    private readonly Button _saveButton;

    public RoomEditForm(MainForm main, JsonObject? existing)
    {
        _main = main;
        _existing = existing;
        Text = existing is null ? "新建房间" : "编辑房间";
        Width = 520;
        Height = 600;
        BackColor = MainForm.Panel;
        ForeColor = MainForm.TextColor;
        StartPosition = FormStartPosition.CenterParent;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        AutoScaleDimensions = new SizeF(96F, 96F);
        AutoScaleMode = AutoScaleMode.Dpi;
        Font = new Font("Microsoft YaHei UI", 10.5f);

        var nameLabel = MainForm.LabelOf("房间名称", 10.5f, MainForm.Dim, true);
        nameLabel.Location = new Point(24, 18);
        Controls.Add(nameLabel);
        _nameInput.SetBounds(24, 46, 452, 42);
        if (existing is not null) _nameInput.Text = existing.Str("name");
        Controls.Add(_nameInput);

        var memberLabel = MainForm.LabelOf("成员（只有配置好的 bot 能加入）", 10.5f, MainForm.Dim, true);
        memberLabel.Location = new Point(24, 104);
        Controls.Add(memberLabel);

        var listPanel = new FlowLayoutPanel
        {
            Location = new Point(24, 132),
            Size = new Size(452, 320),
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            AutoScroll = true,
        };
        var currentIds = existing?.Arr("memberIds")
            .Select(n => n?.GetValue<int>() ?? -1).ToHashSet() ?? new HashSet<int>();
        foreach (var bot in main.Bots())
        {
            var inRoom = currentIds.Contains(bot.Int("id"));
            var configured = bot.Bool("configured");
            var check = new CheckBox
            {
                Text = bot.Str("name", "bot") + (configured
                    ? " · " + bot.Str("model")
                    : $"（未配置 · 差：{MainForm.MissingText(bot)}）"),
                ForeColor = configured || inRoom ? MainForm.TextColor : MainForm.Faint,
                Font = new Font("Microsoft YaHei UI", 11f),
                AutoSize = true,
                Checked = inRoom,
                Enabled = configured || inRoom,
                Margin = new Padding(2, 6, 2, 6),
            };
            _checks[bot.Int("id")] = check;
            listPanel.Controls.Add(check);
        }
        if (main.Bots().Count == 0)
        {
            listPanel.Controls.Add(MainForm.LabelOf("还没有 bot，先回主窗口添加并配置。",
                10.5f, MainForm.Dim));
        }
        Controls.Add(listPanel);

        _saveButton = MainForm.PrimaryButton(existing is null ? "创建房间" : "保存");
        _saveButton.SetBounds(24, 466, 452, 44);
        _saveButton.Click += async (_, _) => await SaveAsync();
        Controls.Add(_saveButton);

        if (existing is not null)
        {
            var deleteBtn = MainForm.GhostButton("删除这个房间");
            deleteBtn.ForeColor = MainForm.Red;
            deleteBtn.SetBounds(24, 522, 452, 40);
            deleteBtn.Click += async (_, _) => await DeleteAsync();
            Controls.Add(deleteBtn);
        }
    }

    private async Task SaveAsync()
    {
        var name = _nameInput.Text.Trim();
        if (name.Length == 0)
        {
            MessageBox.Show("先填房间名称", "TOMO");
            return;
        }
        var memberIds = new JsonArray();
        foreach (var (id, check) in _checks)
            if (check.Checked) memberIds.Add(id);
        var args = new JsonObject { ["name"] = name, ["memberIds"] = memberIds };
        if (_existing is not null) args["id"] = _existing.Int("id");
        _saveButton.Enabled = false;
        try
        {
            var data = await _main.Api.CallAsync(
                _existing is null ? "createRoom" : "updateRoom", args);
            if (data.Bool("ok"))
            {
                DialogResult = DialogResult.OK;
                Close();
            }
            else
            {
                MessageBox.Show(data.Str("error", "保存失败"), "TOMO",
                    MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }
        catch (Exception ex)
        {
            MessageBox.Show(ex.Message, "TOMO", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        finally
        {
            _saveButton.Enabled = true;
        }
    }

    private async Task DeleteAsync()
    {
        if (_existing is null) return;
        var confirm = MessageBox.Show(
            $"删除房间「{_existing.Str("name")}」？房间消息一起删，不能恢复。",
            "TOMO", MessageBoxButtons.OKCancel, MessageBoxIcon.Warning);
        if (confirm != DialogResult.OK) return;
        try
        {
            var data = await _main.Api.CallAsync("deleteRoom",
                new JsonObject { ["id"] = _existing.Int("id") });
            if (data.Bool("ok"))
            {
                DialogResult = DialogResult.OK;
                Close();
            }
            else
            {
                MessageBox.Show(data.Str("error", "删除失败"), "TOMO");
            }
        }
        catch (Exception ex)
        {
            MessageBox.Show(ex.Message, "TOMO", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }
}
