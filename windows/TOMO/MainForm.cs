using System.Text.Json.Nodes;

namespace TOMO;

/// <summary>
/// TOMO Windows 原生桌面版主窗口：登录/注册、Bot/Room 侧栏、单聊/群聊。
/// 原生界面直连 TOMO 服务器 API，账号与数据在服务端，与网页版/安卓版同一套。
/// </summary>
public sealed class MainForm : Form
{
    internal static readonly Color Bg = ColorTranslator.FromHtml("#08090C");
    internal static readonly Color Panel = ColorTranslator.FromHtml("#0F1116");
    internal static readonly Color Surface = ColorTranslator.FromHtml("#1B1E27");
    internal static readonly Color Hover = ColorTranslator.FromHtml("#21242F");
    internal static readonly Color TextColor = ColorTranslator.FromHtml("#F0F2F7");
    internal static readonly Color Dim = ColorTranslator.FromHtml("#9AA1B1");
    internal static readonly Color Faint = ColorTranslator.FromHtml("#666E80");
    internal static readonly Color Border = ColorTranslator.FromHtml("#262A36");
    internal static readonly Color Red = ColorTranslator.FromHtml("#F87171");
    internal static readonly Color Green = ColorTranslator.FromHtml("#4ADE80");
    internal static readonly Color Amber = ColorTranslator.FromHtml("#E8B33D");

    private static readonly string[] EffortLabels = { "Off", "Low", "High", "Max" };
    private static readonly string[] EffortValues = { "off", "low", "medium", "high" };

    internal readonly Api Api;
    private readonly LocalConfig _config;
    private JsonObject? _state;
    private readonly System.Windows.Forms.Timer _pollTimer = new() { Interval = 4000 };
    private int _pollTick;

    // 当前聊天
    private int? _chatConversationId;
    private int? _chatRoomId;
    private int? _chatBotId;
    private string _chatTitle = "";
    private List<JsonObject> _chatMessages = new();
    private bool _chatHasMore;
    private int _effortIndex = 2; // 默认 High，与网页版一致
    private int? _replyTargetId;
    private bool _sending;
    private JsonObject? _pendingAttachment;
    private string _pendingAttachmentName = "";

    // 控件
    private Panel _loginPanel = new();
    private Panel _mainPanel = new();
    private FlowLayoutPanel _sidebarList = new();
    private Label _userLabel = new();
    private Button _inviteButton = new();
    private Label _chatTitleLabel = new();
    private Label _chatSubLabel = new();
    private FlowLayoutPanel _roomChips = new();
    private FlowLayoutPanel _messagesPanel = new();
    private TextBox _composer = new();
    private Button _sendButton = new();
    private Button _effortButton = new();
    private Button _atButton = new();
    private Button _historyButton = new();
    private Button _newChatButton = new();
    private Button _editChatButton = new();
    private Label _attachmentLabel = new();
    private Label _statusLabel = new();

    public MainForm()
    {
        _config = LocalConfig.Load();
        Api = new Api(_config.ServerUrl, _config.SessionToken);
        // 布局按 96 DPI 设计，AutoScaleMode.Dpi 让全部控件（含固定像素
        // 位置/尺寸）随显示缩放等比放大；不设的话 125%/150% 下只有字体
        // 变大、控件不变，标题与副标题重叠、输入框文字被裁（v0.1.0 实测）。
        AutoScaleDimensions = new SizeF(96F, 96F);
        AutoScaleMode = AutoScaleMode.Dpi;
        Text = "TOMO";
        Width = 1120;
        Height = 740;
        MinimumSize = new Size(880, 560);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Bg;
        ForeColor = TextColor;
        Font = new Font("Microsoft YaHei UI", 10f);
        Icon = DrawAppIcon();

        BuildLoginPanel();
        BuildMainPanel();
        Controls.Add(_mainPanel);
        Controls.Add(_loginPanel);

        _pollTimer.Tick += async (_, _) =>
        {
            _pollTick++;
            if (_mainPanel.Visible && !_sending)
            {
                if (_chatConversationId is not null || _chatRoomId is not null)
                    await LoadMessagesAsync(null, false);
                if (_pollTick % 5 == 0)
                {
                    await RefreshStateAsync();
                    RebuildSidebar();
                }
            }
        };

        Shown += async (_, _) =>
        {
            if (string.IsNullOrEmpty(Api.SessionToken))
            {
                ShowLogin("");
                return;
            }
            ShowLogin("正在恢复登录…");
            try
            {
                var status = await Api.CallAsync("authStatus");
                if (status.Bool("needsLogin", true))
                {
                    ClearToken();
                    ShowLogin("登录已过期，请重新登录");
                }
                else
                {
                    await RefreshStateAsync();
                    ShowMain();
                }
            }
            catch (Exception e)
            {
                ShowLogin(e.Message + "（可改服务器地址后重试登录）");
            }
        };
    }

    /// <summary>珍珠轨道图标：运行时绘制（仓库不存二进制图标）。</summary>
    private static Icon DrawAppIcon()
    {
        using var bmp = new Bitmap(64, 64);
        using (var g = Graphics.FromImage(bmp))
        {
            g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            g.Clear(Bg);
            using var ringPen = new Pen(ColorTranslator.FromHtml("#D8CFC0"), 2.5f);
            var state = g.Save();
            g.TranslateTransform(32, 32);
            g.RotateTransform(-18);
            g.DrawEllipse(ringPen, -26, -10, 52, 20);
            using var pearl = new SolidBrush(ColorTranslator.FromHtml("#F5F0E8"));
            g.FillEllipse(pearl, 23, -3, 6, 6);
            g.FillEllipse(pearl, -27, -6, 5, 5);
            g.Restore(state);
            using var bigPearl = new SolidBrush(ColorTranslator.FromHtml("#EDE4D6"));
            g.FillEllipse(bigPearl, 21, 21, 22, 22);
            g.FillEllipse(Brushes.White, 25, 24, 7, 7);
        }
        return Icon.FromHandle(bmp.GetHicon());
    }

    /* ---------- 通用控件 ---------- */

    internal static Button PrimaryButton(string text) => new()
    {
        Text = text,
        BackColor = Color.White,
        ForeColor = Color.Black,
        FlatStyle = FlatStyle.Flat,
        FlatAppearance = { BorderSize = 0 },
        Height = 40,
        Cursor = Cursors.Hand,
        Font = new Font("Microsoft YaHei UI", 10.5f),
    };

    internal static Button GhostButton(string text) => new()
    {
        Text = text,
        BackColor = Surface,
        ForeColor = TextColor,
        FlatStyle = FlatStyle.Flat,
        FlatAppearance = { BorderColor = Border, BorderSize = 1 },
        Height = 36,
        Cursor = Cursors.Hand,
        Font = new Font("Microsoft YaHei UI", 10f),
    };

    internal static TextBox Input(string placeholder, bool password = false) => new()
    {
        PlaceholderText = placeholder,
        BackColor = Surface,
        ForeColor = TextColor,
        BorderStyle = BorderStyle.FixedSingle,
        Height = 42,
        Font = new Font("Microsoft YaHei UI", 11f),
        UseSystemPasswordChar = password,
    };

    internal static Label LabelOf(string text, float size, Color color, bool bold = false) => new()
    {
        Text = text,
        ForeColor = color,
        AutoSize = true,
        Font = new Font("Microsoft YaHei UI", size, bold ? FontStyle.Bold : FontStyle.Regular),
    };

    private void SetStatus(string text) => _statusLabel.Text = text;

    /* ---------- 登录 / 注册 ---------- */

    private bool _registerMode;
    private TextBox _inviteInput = new();
    private TextBox _usernameInput = new();
    private TextBox _displayNameInput = new();
    private TextBox _passwordInput = new();
    private TextBox _serverInput = new();
    private Label _loginError = new();
    private Button _loginSubmit = new();
    private Button _loginTab = new();
    private Button _registerTab = new();
    private Label _serverLabel = new();
    private Label _versionLabel = new();

    private void BuildLoginPanel()
    {
        _loginPanel = new Panel { Dock = DockStyle.Fill, BackColor = Bg };
        var card = new Panel
        {
            Width = 420,
            Height = 640,
            BackColor = Bg,
            Anchor = AnchorStyles.None,
        };
        _loginPanel.Controls.Add(card);
        _loginPanel.Resize += (_, _) =>
        {
            card.Left = (_loginPanel.Width - card.Width) / 2;
            card.Top = Math.Max(10, (_loginPanel.Height - card.Height) / 2);
        };

        // 标签按实际文本宽度居中（不写死 x），间距留足行高，
        // 任何缩放下标题/副标题都不重叠、不偏心
        var logo = LabelOf("○", 36, TextColor);
        logo.Location = new Point((card.Width - logo.PreferredWidth) / 2, 8);
        card.Controls.Add(logo);
        var title = LabelOf("TOMO", 28, TextColor, true);
        title.Location = new Point((card.Width - title.PreferredWidth) / 2, logo.Bottom + 6);
        card.Controls.Add(title);
        var subtitle = LabelOf("把多个 AI 放进同一个聊天界面", 11, Dim);
        subtitle.Location = new Point((card.Width - subtitle.PreferredWidth) / 2, title.Bottom + 8);
        card.Controls.Add(subtitle);

        _loginTab = PrimaryButton("登录");
        _loginTab.SetBounds(30, 160, 175, 40);
        _loginTab.Click += (_, _) => SetRegisterMode(false);
        card.Controls.Add(_loginTab);
        _registerTab = GhostButton("注册");
        _registerTab.SetBounds(215, 160, 175, 40);
        _registerTab.Click += (_, _) => SetRegisterMode(true);
        card.Controls.Add(_registerTab);

        _inviteInput = Input("邀请码（向管理员要）");
        _inviteInput.SetBounds(30, 214, 360, 42);
        card.Controls.Add(_inviteInput);
        _usernameInput = Input("用户名（小写字母/数字）");
        _usernameInput.SetBounds(30, 214, 360, 42);
        card.Controls.Add(_usernameInput);
        _displayNameInput = Input("昵称（AI 会这样称呼你，可空）");
        _displayNameInput.SetBounds(30, 262, 360, 42);
        card.Controls.Add(_displayNameInput);
        _passwordInput = Input("密码（至少 8 位）", password: true);
        _passwordInput.SetBounds(30, 262, 360, 42);
        _passwordInput.KeyDown += async (_, e) =>
        {
            if (e.KeyCode == Keys.Enter) await SubmitLoginAsync();
        };
        card.Controls.Add(_passwordInput);

        _loginError = LabelOf("", 10.5f, Red);
        _loginError.SetBounds(30, 312, 360, 44);
        _loginError.AutoSize = false;
        card.Controls.Add(_loginError);

        _loginSubmit = PrimaryButton("登录");
        _loginSubmit.SetBounds(30, 362, 360, 44);
        _loginSubmit.Click += async (_, _) => await SubmitLoginAsync();
        card.Controls.Add(_loginSubmit);

        _serverLabel = LabelOf("服务器地址（自建 TOMO 才需要改）", 9.5f, Faint);
        _serverLabel.Location = new Point(30, 436);
        card.Controls.Add(_serverLabel);
        _serverInput = Input(Api.DefaultServer);
        _serverInput.Text = Api.BaseUrl;
        _serverInput.Font = new Font("Microsoft YaHei UI", 10f);
        _serverInput.SetBounds(30, 460, 360, 40);
        card.Controls.Add(_serverInput);

        _versionLabel = LabelOf($"TOMO Windows v{Api.AppVersion}", 9.5f, Faint);
        _versionLabel.Location = new Point((card.Width - _versionLabel.PreferredWidth) / 2, 530);
        card.Controls.Add(_versionLabel);

        SetRegisterMode(false);
    }

    private void SetRegisterMode(bool register)
    {
        _registerMode = register;
        _inviteInput.Visible = register;
        _displayNameInput.Visible = register;
        _usernameInput.Top = register ? 262 : 214;
        _passwordInput.Top = register ? 310 : 262;
        _loginError.Top = register ? 360 : 312;
        _loginSubmit.Top = register ? 410 : 362;
        _serverLabel.Top = register ? 484 : 436;
        _serverInput.Top = register ? 508 : 460;
        _versionLabel.Top = register ? 578 : 530;
        _loginSubmit.Text = register ? "注册并登录" : "登录";
        _loginTab.BackColor = register ? Surface : Color.White;
        _loginTab.ForeColor = register ? TextColor : Color.Black;
        _registerTab.BackColor = register ? Color.White : Surface;
        _registerTab.ForeColor = register ? Color.Black : TextColor;
    }

    private void ShowLogin(string message)
    {
        _pollTimer.Stop();
        _mainPanel.Visible = false;
        _loginPanel.Visible = true;
        _loginPanel.BringToFront();
        _loginError.Text = message;
        _serverInput.Text = Api.BaseUrl;
    }

    private async Task SubmitLoginAsync()
    {
        var server = Api.NormalizeServer(_serverInput.Text);
        Api.BaseUrl = server;
        var username = _usernameInput.Text.Trim();
        var password = _passwordInput.Text;
        if (username.Length == 0) { _loginError.Text = "先填用户名"; return; }
        if (password.Length == 0) { _loginError.Text = "先填密码"; return; }
        var args = new JsonObject { ["username"] = username, ["password"] = password };
        if (_registerMode)
        {
            var invite = _inviteInput.Text.Trim();
            if (invite.Length == 0) { _loginError.Text = "注册需要邀请码，向管理员要"; return; }
            args["inviteCode"] = invite;
            args["displayName"] = _displayNameInput.Text.Trim();
        }
        _loginSubmit.Enabled = false;
        _loginSubmit.Text = _registerMode ? "注册中…" : "登录中…";
        _loginError.Text = "";
        try
        {
            var data = await Api.CallAsync(_registerMode ? "authRegister" : "authLogin", args);
            if (data.Bool("ok") && data.Str("sessionToken").Length > 0)
            {
                Api.SessionToken = data.Str("sessionToken");
                _config.ServerUrl = server;
                _config.SessionToken = Api.SessionToken;
                _config.Save();
                _passwordInput.Text = "";
                await RefreshStateAsync();
                ShowMain();
            }
            else
            {
                _loginError.Text = data.Str("error", "失败了，再试一次");
            }
        }
        catch (Exception e)
        {
            _loginError.Text = e.Message;
        }
        finally
        {
            _loginSubmit.Enabled = true;
            _loginSubmit.Text = _registerMode ? "注册并登录" : "登录";
        }
    }

    private void ClearToken()
    {
        Api.SessionToken = "";
        _config.SessionToken = "";
        _config.Save();
    }

    private async Task LogoutAsync()
    {
        try { await Api.CallAsync("authLogout"); } catch { /* 本地先退 */ }
        ClearToken();
        _state = null;
        ShowLogin("");
    }

    /* ---------- 状态数据 ---------- */

    internal JsonArray Members => _state.Arr("members");
    internal JsonArray Rooms => _state.Arr("rooms");
    internal JsonArray Conversations => _state.Arr("conversations");
    internal JsonObject? Viewer => _state.Obj("viewer");

    internal JsonObject? MemberById(int id) =>
        Members.OfType<JsonObject>().FirstOrDefault(m => m.Int("id") == id);

    internal JsonObject? RoomById(int id) =>
        Rooms.OfType<JsonObject>().FirstOrDefault(r => r.Int("id") == id);

    internal static bool IsBot(JsonObject m) =>
        m.Str("kind") != "owner" || m.Str("agentType") == "chat";

    internal List<JsonObject> Bots() =>
        Members.OfType<JsonObject>().Where(IsBot).ToList();

    internal static string MissingText(JsonObject m) =>
        string.Join("、", m.Arr("missing").Select(n => n?.GetValue<string>() ?? ""));

    internal async Task RefreshStateAsync()
    {
        try
        {
            _state = await Api.CallAsync("getState");
        }
        catch (Exception e)
        {
            SetStatus(e.Message);
        }
    }

    /* ---------- 主界面 ---------- */

    private void BuildMainPanel()
    {
        _mainPanel = new Panel { Dock = DockStyle.Fill, BackColor = Bg, Visible = false };

        var sidebar = new Panel
        {
            Dock = DockStyle.Left,
            Width = 292,
            BackColor = Panel,
            Padding = new Padding(14, 12, 14, 12),
        };
        var header = new Panel { Dock = DockStyle.Top, Height = 86 };
        var title = LabelOf("TOMO", 17, TextColor, true);
        title.Location = new Point(2, 0);
        header.Controls.Add(title);
        _userLabel = LabelOf("", 9.5f, Faint);
        _userLabel.Location = new Point(2, 32);
        header.Controls.Add(_userLabel);
        var usageBtn = GhostButton("额度");
        usageBtn.SetBounds(0, 52, 76, 32);
        usageBtn.Click += async (_, _) => await ShowUsageAsync();
        header.Controls.Add(usageBtn);
        _inviteButton = GhostButton("邀请码");
        _inviteButton.SetBounds(84, 52, 84, 32);
        _inviteButton.Click += async (_, _) => await ShowInviteAsync();
        header.Controls.Add(_inviteButton);
        var logoutBtn = GhostButton("退出");
        logoutBtn.SetBounds(176, 52, 76, 32);
        logoutBtn.Click += async (_, _) =>
        {
            if (MessageBox.Show("退出登录？账号与聊天记录在服务器上，退出不丢数据。",
                    "TOMO", MessageBoxButtons.OKCancel) == DialogResult.OK)
                await LogoutAsync();
        };
        header.Controls.Add(logoutBtn);
        sidebar.Controls.Add(header);

        _sidebarList = new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            AutoScroll = true,
            BackColor = Panel,
        };
        sidebar.Controls.Add(_sidebarList);
        _sidebarList.BringToFront();
        _mainPanel.Controls.Add(sidebar);

        var chatPanel = new Panel { Dock = DockStyle.Fill, BackColor = Bg };
        var chatHeader = new Panel { Dock = DockStyle.Top, Height = 62, Padding = new Padding(18, 10, 14, 6) };
        _chatTitleLabel = LabelOf("选一个 bot 或房间开始聊", 14, TextColor, true);
        _chatTitleLabel.Location = new Point(18, 8);
        chatHeader.Controls.Add(_chatTitleLabel);
        _chatSubLabel = LabelOf("", 9.5f, Dim);
        _chatSubLabel.Location = new Point(18, 36);
        chatHeader.Controls.Add(_chatSubLabel);
        _historyButton = GhostButton("历史");
        _historyButton.Size = new Size(72, 34);
        _historyButton.Anchor = AnchorStyles.Top | AnchorStyles.Right;
        _historyButton.Click += (_, _) => ShowHistoryDialog();
        chatHeader.Controls.Add(_historyButton);
        _newChatButton = GhostButton("新对话");
        _newChatButton.Size = new Size(84, 34);
        _newChatButton.Anchor = AnchorStyles.Top | AnchorStyles.Right;
        _newChatButton.Click += async (_, _) =>
        {
            if (_chatBotId is int botId && MemberById(botId) is { } bot)
                await CreateConversationAsync(bot);
        };
        chatHeader.Controls.Add(_newChatButton);
        _editChatButton = GhostButton("编辑");
        _editChatButton.Size = new Size(72, 34);
        _editChatButton.Anchor = AnchorStyles.Top | AnchorStyles.Right;
        _editChatButton.Click += (_, _) =>
        {
            if (_chatRoomId is int roomId && RoomById(roomId) is { } room)
                EditRoom(room);
            else if (_chatBotId is int botId && MemberById(botId) is { } bot)
                EditBot(bot);
        };
        chatHeader.Controls.Add(_editChatButton);
        chatHeader.Resize += (_, _) =>
        {
            _editChatButton.Left = chatHeader.Width - _editChatButton.Width - 14;
            _newChatButton.Left = _editChatButton.Left - _newChatButton.Width - 8;
            _historyButton.Left = _newChatButton.Left - _historyButton.Width - 8;
            _historyButton.Top = _newChatButton.Top = _editChatButton.Top = 12;
        };
        chatPanel.Controls.Add(chatHeader);

        _roomChips = new FlowLayoutPanel
        {
            Dock = DockStyle.Top,
            Height = 44,
            FlowDirection = FlowDirection.LeftToRight,
            WrapContents = false,
            AutoScroll = true,
            Padding = new Padding(16, 4, 10, 4),
            Visible = false,
        };
        chatPanel.Controls.Add(_roomChips);

        var composerPanel = new Panel
        {
            Dock = DockStyle.Bottom,
            Height = 118,
            BackColor = Panel,
            Padding = new Padding(16, 10, 16, 12),
        };
        _attachmentLabel = LabelOf("", 9.5f, Amber);
        _attachmentLabel.Dock = DockStyle.Top;
        _attachmentLabel.Height = 18;
        composerPanel.Controls.Add(_attachmentLabel);
        _composer = new TextBox
        {
            Multiline = true,
            Dock = DockStyle.Top,
            Height = 48,
            BackColor = Surface,
            ForeColor = TextColor,
            BorderStyle = BorderStyle.FixedSingle,
            Font = new Font("Microsoft YaHei UI", 11.5f),
            PlaceholderText = "说点什么…（Enter 发送，Ctrl+Enter 换行）",
            ScrollBars = ScrollBars.Vertical,
        };
        _composer.KeyDown += async (_, e) =>
        {
            if (e.KeyCode == Keys.Enter && !e.Control)
            {
                e.SuppressKeyPress = true;
                await SendCurrentAsync();
            }
            else if (e.KeyCode == Keys.Enter && e.Control)
            {
                var pos = _composer.SelectionStart;
                _composer.Text = _composer.Text.Insert(pos, "\r\n");
                _composer.SelectionStart = pos + 2;
                e.SuppressKeyPress = true;
            }
        };
        composerPanel.Controls.Add(_composer);
        var composerBtns = new Panel { Dock = DockStyle.Bottom, Height = 40 };
        var imageBtn = GhostButton("图片");
        imageBtn.SetBounds(0, 4, 72, 34);
        imageBtn.Click += (_, _) => PickImage();
        composerBtns.Controls.Add(imageBtn);
        _atButton = GhostButton("@");
        _atButton.SetBounds(80, 4, 52, 34);
        _atButton.Click += (_, _) => ShowMentionDialog();
        composerBtns.Controls.Add(_atButton);
        _effortButton = GhostButton("推理 " + EffortLabels[_effortIndex]);
        _effortButton.SetBounds(140, 4, 96, 34);
        _effortButton.Click += (_, _) =>
        {
            _effortIndex = (_effortIndex + 1) % EffortLabels.Length;
            _effortButton.Text = "推理 " + EffortLabels[_effortIndex];
        };
        composerBtns.Controls.Add(_effortButton);
        _statusLabel = LabelOf("", 9.5f, Faint);
        _statusLabel.SetBounds(248, 12, 320, 20);
        composerBtns.Controls.Add(_statusLabel);
        _sendButton = PrimaryButton("发送");
        _sendButton.Size = new Size(96, 38);
        _sendButton.Anchor = AnchorStyles.Top | AnchorStyles.Right;
        _sendButton.Click += async (_, _) => await SendCurrentAsync();
        composerBtns.Controls.Add(_sendButton);
        composerBtns.Resize += (_, _) =>
            _sendButton.Left = composerBtns.Width - _sendButton.Width;
        composerPanel.Controls.Add(composerBtns);
        chatPanel.Controls.Add(composerPanel);

        _messagesPanel = new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            AutoScroll = true,
            BackColor = Bg,
            Padding = new Padding(16, 8, 16, 12),
        };
        _messagesPanel.Resize += (_, _) => ResizeMessageRows();
        chatPanel.Controls.Add(_messagesPanel);
        _messagesPanel.BringToFront();

        _mainPanel.Controls.Add(chatPanel);
        chatPanel.BringToFront();
    }

    private void ShowMain()
    {
        _loginPanel.Visible = false;
        _mainPanel.Visible = true;
        _mainPanel.BringToFront();
        var name = Viewer.Str("name");
        var username = Viewer.Str("username");
        _userLabel.Text = $"{(string.IsNullOrEmpty(name) ? username : name)} · {Api.BaseUrl}";
        _inviteButton.Visible = Viewer.Bool("isAdmin");
        RebuildSidebar();
        _pollTimer.Start();
        if (_chatConversationId is null && _chatRoomId is null)
        {
            var firstBot = Bots().FirstOrDefault();
            if (firstBot is not null) _ = OpenBotChatAsync(firstBot);
        }
    }

    private void RebuildSidebar()
    {
        if (!_mainPanel.Visible) return;
        _sidebarList.SuspendLayout();
        _sidebarList.Controls.Clear();
        var width = Math.Max(220, _sidebarList.ClientSize.Width - 24);

        _sidebarList.Controls.Add(SectionHeader("Bot", "+ 添加 bot", width, () => EditBot(null)));
        var bots = Bots();
        if (bots.Count == 0)
            _sidebarList.Controls.Add(SidebarNote("还没有 bot，点「+ 添加 bot」选一家填 API Key 就能聊。", width));
        foreach (var bot in bots)
            _sidebarList.Controls.Add(BotRow(bot, width));

        _sidebarList.Controls.Add(SectionHeader("Room", "+ 新建房间", width, () => EditRoom(null)));
        var rooms = Rooms.OfType<JsonObject>().ToList();
        if (rooms.Count == 0)
            _sidebarList.Controls.Add(SidebarNote("还没有房间。建一个把几个 bot 拉进来，@所有bot 一起回复。", width));
        foreach (var room in rooms)
            _sidebarList.Controls.Add(RoomRow(room, width));

        _sidebarList.ResumeLayout();
    }

    private Panel SectionHeader(string title, string action, int width, Action onClick)
    {
        var row = new Panel { Width = width, Height = 44, Margin = new Padding(0, 10, 0, 2) };
        var label = LabelOf(title, 13, TextColor, true);
        label.Location = new Point(2, 10);
        row.Controls.Add(label);
        var btn = GhostButton(action);
        btn.Size = new Size(104, 32);
        btn.Left = width - btn.Width;
        btn.Top = 6;
        btn.Click += (_, _) => onClick();
        row.Controls.Add(btn);
        return row;
    }

    private Label SidebarNote(string text, int width)
    {
        var font = new Font("Microsoft YaHei UI", 10f);
        return new Label
        {
            Text = text,
            ForeColor = Dim,
            Font = font,
            Width = width,
            Height = MeasureTextHeight(text, font, width) + 8,
            Margin = new Padding(2, 4, 0, 4),
        };
    }

    private Panel BotRow(JsonObject bot, int width)
    {
        var row = new Panel
        {
            Width = width,
            Height = 62,
            BackColor = Bg,
            Margin = new Padding(0, 3, 0, 3),
            Cursor = Cursors.Hand,
        };
        var avatar = AvatarControl(bot, 42);
        avatar.Location = new Point(8, 10);
        row.Controls.Add(avatar);
        var insufficient = bot.Str("quotaState") == "insufficient";
        var name = LabelOf(bot.Str("name", "bot"), 11.5f, insufficient ? Dim : TextColor, true);
        name.Location = new Point(avatar.Right + 10, 8);
        row.Controls.Add(name);
        var sub = !bot.Bool("configured")
            ? "未配置 · 差：" + MissingText(bot)
            : insufficient
                ? "余额不足 · " + bot.Str("model")
                : bot.Str("model") is { Length: > 0 } model ? model : "已配置";
        var subLabel = LabelOf(sub, 9.5f, insufficient ? Amber : Dim);
        subLabel.Location = new Point(avatar.Right + 10, name.Bottom + 2);
        row.Controls.Add(subLabel);
        row.Height = Math.Max(avatar.Bottom, subLabel.Bottom) + 10;
        var editBtn = GhostButton("编辑");
        editBtn.Size = new Size(60, 32);
        editBtn.Left = width - editBtn.Width - 6;
        editBtn.Top = (row.Height - editBtn.Height) / 2;
        editBtn.Click += (_, _) => EditBot(bot);
        row.Controls.Add(editBtn);
        void Open(object? s, EventArgs e) => _ = OpenBotChatAsync(bot);
        row.Click += Open;
        name.Click += Open;
        subLabel.Click += Open;
        avatar.Click += Open;
        return row;
    }

    private Panel RoomRow(JsonObject room, int width)
    {
        var row = new Panel
        {
            Width = width,
            Height = 62,
            BackColor = Bg,
            Margin = new Padding(0, 3, 0, 3),
            Cursor = Cursors.Hand,
        };
        var hash = LabelOf("#", 16, Dim, true);
        hash.SetBounds(8, 10, 42, 42);
        hash.TextAlign = ContentAlignment.MiddleCenter;
        hash.BackColor = Surface;
        row.Controls.Add(hash);
        var name = LabelOf(room.Str("name", "房间"), 11.5f, TextColor, true);
        name.Location = new Point(hash.Right + 10, 8);
        row.Controls.Add(name);
        var names = room.Arr("memberIds")
            .Select(n => MemberById(n?.GetValue<int>() ?? -1)?.Str("name") ?? "")
            .Where(s => s.Length > 0);
        var subLabel = LabelOf(string.Join("、", names) is { Length: > 0 } joined ? joined : "还没有 bot",
            9.5f, Dim);
        subLabel.Location = new Point(hash.Right + 10, name.Bottom + 2);
        row.Controls.Add(subLabel);
        row.Height = Math.Max(hash.Bottom, subLabel.Bottom) + 10;
        var editBtn = GhostButton("编辑");
        editBtn.Size = new Size(60, 32);
        editBtn.Left = width - editBtn.Width - 6;
        editBtn.Top = (row.Height - editBtn.Height) / 2;
        editBtn.Click += (_, _) => EditRoom(room);
        row.Controls.Add(editBtn);
        void Open(object? s, EventArgs e) => OpenRoomChat(room);
        row.Click += Open;
        name.Click += Open;
        subLabel.Click += Open;
        hash.Click += Open;
        return row;
    }

    /// <summary>头像：品牌色底 + 首字母；有上传头像图时异步替换。</summary>
    internal Control AvatarControl(JsonObject? member, int size)
    {
        var name = member?.Str("name", "?") ?? "?";
        var letter = name.Length > 0 ? name[..1].ToUpperInvariant() : "?";
        var color = Surface;
        var colorHex = member?.Str("avatarColor") ?? "";
        if (colorHex.Length > 0)
        {
            try { color = ColorTranslator.FromHtml(colorHex); } catch { /* 用默认底色 */ }
        }
        if (member?.Str("quotaState") == "insufficient")
            color = ColorTranslator.FromHtml("#3A3F4D");
        var box = new PictureBox
        {
            Size = new Size(size, size),
            BackColor = color,
            SizeMode = PictureBoxSizeMode.Zoom,
        };
        box.Paint += (_, e) =>
        {
            if (box.Image is not null) return;
            using var font = new Font("Microsoft YaHei UI", size * 0.42f, FontStyle.Bold);
            var textSize = e.Graphics.MeasureString(letter, font);
            e.Graphics.DrawString(letter, font, Brushes.White,
                (size - textSize.Width) / 2, (size - textSize.Height) / 2);
            if (member is not null)
            {
                var ok = member.Bool("configured") && member.Str("quotaState") != "insufficient";
                using var dot = new SolidBrush(ok ? Green : Faint);
                var d = Math.Max(9, size / 4);
                e.Graphics.FillEllipse(dot, size - d - 1, size - d - 1, d, d);
            }
        };
        var avatarUrl = member?.Str("avatarUrl") ?? "";
        if (avatarUrl.Length > 0)
        {
            _ = Task.Run(async () =>
            {
                try
                {
                    var bytes = await Api.FetchBytesAsync(avatarUrl);
                    using var ms = new MemoryStream(bytes);
                    var img = Image.FromStream(ms);
                    if (!box.IsDisposed)
                        box.BeginInvoke(() => box.Image = img);
                }
                catch { /* 保留首字母头像 */ }
            });
        }
        return box;
    }

    private async Task ShowUsageAsync()
    {
        SetStatus("正在查额度…");
        try
        {
            var data = await Api.CallAsync("getUsage", new JsonObject { ["force"] = false });
            var items = data.Arr("items").OfType<JsonObject>().ToList();
            var lines = items.Count == 0
                ? "还没有 bot，先添加并配置。"
                : string.Join("\n\n", items.Select(item =>
                {
                    var m = MemberById(item.Int("memberId"));
                    var detail = item.Arr("detail").FirstOrDefault()?.GetValue<string>() ?? "";
                    return $"{m?.Str("name", "bot")}：{item.Str("headline")}"
                           + (detail.Length > 0 ? "\n" + detail : "");
                }));
            MessageBox.Show(lines, "额度", MessageBoxButtons.OK);
        }
        catch (Exception e)
        {
            MessageBox.Show(e.Message, "额度", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        finally
        {
            SetStatus("");
        }
    }

    private async Task ShowInviteAsync()
    {
        try
        {
            var data = await Api.CallAsync("adminCreateInviteCodes", new JsonObject
            {
                ["count"] = 1,
                ["label"] = "Windows 版生成",
                ["role"] = "member",
                ["expiresInDays"] = 30,
            });
            var codes = data.Arr("codes").OfType<JsonObject>().ToList();
            if (!data.Bool("ok") || codes.Count == 0)
            {
                MessageBox.Show(data.Str("error", "生成失败"), "邀请码");
                return;
            }
            var code = codes[0].Str("code");
            var result = MessageBox.Show(
                $"{code}\n\n一次性、30 天过期，只显示这一次。点「是」复制。",
                "邀请码", MessageBoxButtons.YesNo);
            if (result == DialogResult.Yes) Clipboard.SetText(code);
        }
        catch (Exception e)
        {
            MessageBox.Show(e.Message, "邀请码", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    /* ---------- 聊天 ---------- */

    private async Task OpenBotChatAsync(JsonObject bot)
    {
        var botId = bot.Int("id");
        var latest = Conversations.OfType<JsonObject>()
            .FirstOrDefault(c => c.Int("memberId") == botId);
        if (latest is not null)
        {
            _chatConversationId = latest.Int("id");
            _chatRoomId = null;
            _chatBotId = botId;
            _chatTitle = bot.Str("name", "bot");
            await ShowChatAsync();
        }
        else
        {
            await CreateConversationAsync(bot);
        }
    }

    private async Task CreateConversationAsync(JsonObject bot)
    {
        try
        {
            var data = await Api.CallAsync("createConversation", new JsonObject
            {
                ["memberId"] = bot.Int("id"),
                ["title"] = "",
            });
            _chatConversationId = data.Int("id");
            _chatRoomId = null;
            _chatBotId = bot.Int("id");
            _chatTitle = bot.Str("name", "bot");
            await RefreshStateAsync();
            RebuildSidebar();
            await ShowChatAsync();
        }
        catch (Exception e)
        {
            MessageBox.Show(e.Message, "TOMO", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    private void OpenRoomChat(JsonObject room)
    {
        _chatRoomId = room.Int("id");
        _chatConversationId = null;
        _chatBotId = null;
        _chatTitle = room.Str("name", "房间");
        _replyTargetId = room.Arr("memberIds")
            .Select(n => MemberById(n?.GetValue<int>() ?? -1))
            .FirstOrDefault(m => m is not null && m.Bool("configured"))?.Int("id");
        _ = ShowChatAsync();
    }

    private async Task ShowChatAsync()
    {
        _chatMessages = new List<JsonObject>();
        _pendingAttachment = null;
        _attachmentLabel.Text = "";
        _chatTitleLabel.Text = _chatTitle;
        if (_chatRoomId is int roomId)
        {
            var room = RoomById(roomId);
            var names = room?.Arr("memberIds")
                .Select(n => MemberById(n?.GetValue<int>() ?? -1)?.Str("name") ?? "")
                .Where(s => s.Length > 0) ?? Enumerable.Empty<string>();
            _chatSubLabel.Text = string.Join("、", names) is { Length: > 0 } joined ? joined : "还没有 bot";
            _composer.PlaceholderText = "说点什么… @某个bot 点名，@所有bot 全员回复（Enter 发送）";
        }
        else if (_chatBotId is int botId && MemberById(botId) is { } bot)
        {
            _chatSubLabel.Text = bot.Bool("configured")
                ? bot.Str("model")
                : "未配置 · 差：" + MissingText(bot);
            _composer.PlaceholderText = "说点什么…（Enter 发送，Ctrl+Enter 换行）";
        }
        _historyButton.Visible = _chatConversationId is not null;
        _newChatButton.Visible = _chatConversationId is not null;
        _editChatButton.Visible = true;
        _atButton.Visible = _chatRoomId is not null;
        RebuildRoomChips();
        await LoadMessagesAsync(null, true);
        _composer.Focus();
    }

    private void RebuildRoomChips()
    {
        _roomChips.Controls.Clear();
        _roomChips.Visible = _chatRoomId is not null;
        if (_chatRoomId is not int roomId || RoomById(roomId) is not { } room) return;
        foreach (var node in room.Arr("memberIds"))
        {
            var member = MemberById(node?.GetValue<int>() ?? -1);
            if (member is null) continue;
            var selected = _replyTargetId == member.Int("id");
            var chip = GhostButton((selected ? "● " : "") + member.Str("name", "bot")
                                   + (member.Bool("configured") ? "" : "（未配置）"));
            chip.AutoSize = true;
            chip.Height = 32;
            if (selected)
            {
                chip.BackColor = Color.White;
                chip.ForeColor = Color.Black;
            }
            var memberId = member.Int("id");
            chip.Click += (_, _) =>
            {
                _replyTargetId = memberId;
                RebuildRoomChips();
            };
            _roomChips.Controls.Add(chip);
        }
    }

    private void ShowMentionDialog()
    {
        if (_chatRoomId is not int roomId || RoomById(roomId) is not { } room) return;
        var labels = new List<string> { "所有bot" };
        labels.AddRange(room.Arr("memberIds")
            .Select(n => MemberById(n?.GetValue<int>() ?? -1)?.Str("name") ?? "")
            .Where(s => s.Length > 0));
        using var dialog = new Form
        {
            Text = "@ 谁回复",
            Width = 300,
            Height = 420,
            BackColor = Panel,
            ForeColor = TextColor,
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
            BackColor = Panel,
            ForeColor = TextColor,
            BorderStyle = BorderStyle.None,
            Font = new Font("Microsoft YaHei UI", 12f),
            ItemHeight = 36,
        };
        list.Items.AddRange(labels.Cast<object>().ToArray());
        list.DoubleClick += (_, _) => dialog.DialogResult = DialogResult.OK;
        dialog.Controls.Add(list);
        if (dialog.ShowDialog(this) == DialogResult.OK && list.SelectedItem is string picked)
        {
            var pos = _composer.SelectionStart;
            _composer.Text = _composer.Text.Insert(pos, "@" + picked + " ");
            _composer.SelectionStart = pos + picked.Length + 2;
            _composer.Focus();
        }
    }

    private void ShowHistoryDialog()
    {
        if (_chatBotId is not int botId) return;
        var mine = Conversations.OfType<JsonObject>()
            .Where(c => c.Int("memberId") == botId).ToList();
        if (mine.Count == 0)
        {
            MessageBox.Show("还没有历史对话", "TOMO");
            return;
        }
        using var dialog = new Form
        {
            Text = "历史对话",
            Width = 460,
            Height = 440,
            BackColor = Panel,
            ForeColor = TextColor,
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
            BackColor = Panel,
            ForeColor = TextColor,
            BorderStyle = BorderStyle.None,
            Font = new Font("Microsoft YaHei UI", 11f),
            ItemHeight = 36,
        };
        foreach (var c in mine)
        {
            var title = c.Str("title");
            var when = c.Str("updatedAt").Replace("T", " ");
            if (when.Length > 16) when = when[..16];
            list.Items.Add($"{(title.Length == 0 ? "（未命名对话）" : title)}  ·  {when}");
        }
        list.DoubleClick += (_, _) => dialog.DialogResult = DialogResult.OK;
        dialog.Controls.Add(list);
        if (dialog.ShowDialog(this) == DialogResult.OK && list.SelectedIndex >= 0)
        {
            _chatConversationId = mine[list.SelectedIndex].Int("id");
            _ = ShowChatAsync();
        }
    }

    private static bool IsHiddenSystem(JsonObject m)
    {
        if (m.Str("kind") != "system") return false;
        var c = m.Str("content");
        return c.Contains("已加入（") || c.EndsWith("已移出团队。") || c.Contains("的单聊已开始");
    }

    private async Task LoadMessagesAsync(int? beforeId, bool scrollBottom)
    {
        if (_chatConversationId is null && _chatRoomId is null) return;
        try
        {
            var args = new JsonObject
            {
                ["conversationId"] = _chatConversationId is int cid ? cid : null,
                ["roomId"] = _chatRoomId is int rid ? rid : null,
                ["beforeId"] = beforeId is int bid ? bid : null,
                ["limit"] = 50,
            };
            var data = await Api.CallAsync("getMessages", args);
            var page = data.Arr("messages").OfType<JsonObject>()
                .Where(m => !IsHiddenSystem(m)).ToList();
            if (beforeId is not null)
            {
                _chatMessages = page.Concat(_chatMessages).ToList();
                _chatHasMore = data.Bool("hasMore");
                RebuildMessages(false);
            }
            else
            {
                var oldLast = _chatMessages.Count == 0 ? -1 : _chatMessages[^1].Int("id");
                var newLast = page.Count == 0 ? -1 : page[^1].Int("id");
                if (_chatMessages.Count > 0 && page.Count > 0
                    && _chatMessages[0].Int("id") < page[0].Int("id"))
                {
                    _chatMessages = _chatMessages
                        .Where(m => m.Int("id") < page[0].Int("id"))
                        .Concat(page).ToList();
                }
                else
                {
                    _chatMessages = page;
                    _chatHasMore = data.Bool("hasMore");
                }
                if (scrollBottom || oldLast != newLast)
                    RebuildMessages(scrollBottom || NearBottom());
            }
        }
        catch (Exception e)
        {
            if (scrollBottom) SetStatus(e.Message);
        }
    }

    private bool NearBottom()
    {
        var scroll = _messagesPanel.VerticalScroll;
        return scroll.Maximum - scroll.Value - _messagesPanel.ClientSize.Height < 220;
    }

    private void ResizeMessageRows()
    {
        var width = Math.Max(320, _messagesPanel.ClientSize.Width - 40);
        foreach (Control row in _messagesPanel.Controls)
            row.Width = width;
    }

    private void RebuildMessages(bool scrollBottom)
    {
        var width = Math.Max(320, _messagesPanel.ClientSize.Width - 40);
        _messagesPanel.SuspendLayout();
        _messagesPanel.Controls.Clear();
        if (_chatHasMore)
        {
            var earlier = GhostButton("加载更早的消息");
            earlier.AutoSize = true;
            earlier.Click += async (_, _) =>
            {
                if (_chatMessages.Count > 0)
                    await LoadMessagesAsync(_chatMessages[0].Int("id"), false);
            };
            var wrap = new Panel { Width = width, Height = 44 };
            earlier.Left = (width - 150) / 2;
            wrap.Controls.Add(earlier);
            _messagesPanel.Controls.Add(wrap);
        }
        if (_chatMessages.Count == 0)
        {
            var empty = LabelOf("还没有消息，说点什么吧。", 11, Dim);
            empty.Width = width;
            empty.TextAlign = ContentAlignment.MiddleCenter;
            _messagesPanel.Controls.Add(empty);
        }
        foreach (var m in _chatMessages)
            _messagesPanel.Controls.Add(MessageRow(m, width));
        if (_sending)
        {
            var thinking = LabelOf("思考中…", 10.5f, Dim);
            thinking.Margin = new Padding(48, 4, 0, 8);
            _messagesPanel.Controls.Add(thinking);
        }
        _messagesPanel.ResumeLayout();
        if (scrollBottom)
        {
            _messagesPanel.VerticalScroll.Value = _messagesPanel.VerticalScroll.Maximum;
            _messagesPanel.PerformLayout();
        }
    }

    private Panel MessageRow(JsonObject m, int width)
    {
        var kind = m.Str("kind", "member");
        var row = new Panel { Width = width, Margin = new Padding(0, 5, 0, 5) };
        if (kind is "system" or "task")
        {
            var label = LabelOf(m.Str("content"), 9.5f, Faint);
            label.Width = width;
            label.TextAlign = ContentAlignment.MiddleCenter;
            label.AutoSize = false;
            label.Height = MeasureTextHeight(m.Str("content"), label.Font, width - 80) + 6;
            row.Height = label.Height + 4;
            row.Controls.Add(label);
            return row;
        }
        var isUser = kind == "user";
        var bubble = Bubble(m, isUser, (int)(width * 0.72));
        if (isUser)
        {
            bubble.Left = width - bubble.Width - 4;
            row.Height = bubble.Height + 4;
            row.Controls.Add(bubble);
        }
        else
        {
            var senderId = m.IsNull("senderId") ? (int?)null : m.Int("senderId");
            var sender = senderId is int sid ? MemberById(sid) : null;
            var avatar = AvatarControl(sender, 38);
            avatar.Location = new Point(0, 2);
            row.Controls.Add(avatar);
            var nameLabel = LabelOf(m.Str("senderName"), 9.5f, Dim, true);
            nameLabel.Location = new Point(avatar.Right + 10, 0);
            row.Controls.Add(nameLabel);
            bubble.Left = avatar.Right + 10;
            bubble.Top = nameLabel.Bottom + 2;
            row.Height = bubble.Top + bubble.Height + 4;
            row.Controls.Add(bubble);
        }
        return row;
    }

    private static int MeasureTextHeight(string text, Font font, int maxWidth)
    {
        var size = TextRenderer.MeasureText(text, font,
            new Size(maxWidth, int.MaxValue),
            TextFormatFlags.WordBreak | TextFormatFlags.TextBoxControl);
        return size.Height;
    }

    private Panel Bubble(JsonObject m, bool isUser, int maxWidth)
    {
        var panel = new Panel
        {
            BackColor = isUser ? Color.White : Surface,
            Padding = new Padding(14, 10, 14, 10),
        };
        var y = 10;
        var content = m.Str("content");
        var textWidth = maxWidth - 28;
        if (content.Length > 0)
        {
            var label = new Label
            {
                Text = content,
                ForeColor = isUser ? Color.Black : TextColor,
                Font = new Font("Microsoft YaHei UI", 11.5f),
                AutoSize = false,
                Width = textWidth,
                Height = MeasureTextHeight(content,
                    new Font("Microsoft YaHei UI", 11.5f), textWidth) + 4,
                Location = new Point(14, y),
            };
            // 气泡宽度贴合文本（短消息不拉满）
            var natural = TextRenderer.MeasureText(content, label.Font,
                new Size(textWidth, int.MaxValue),
                TextFormatFlags.WordBreak | TextFormatFlags.TextBoxControl).Width;
            label.Width = Math.Min(textWidth, Math.Max(40, natural));
            panel.Controls.Add(label);
            y += label.Height + 4;
            panel.Width = label.Width + 28;
        }
        else
        {
            panel.Width = 120;
        }
        foreach (var node in m.Arr("attachments"))
        {
            if (node is not JsonObject a) continue;
            if (a.Str("kind") == "image")
            {
                var url = a.Str("thumbUrl");
                if (url.Length == 0) url = a.Str("imageUrl");
                if (url.Length == 0) continue;
                var picture = new PictureBox
                {
                    Size = new Size(240, 240),
                    SizeMode = PictureBoxSizeMode.Zoom,
                    Location = new Point(14, y),
                    BackColor = Hover,
                    Cursor = Cursors.Hand,
                };
                var fullUrl = a.Str("imageUrl");
                picture.Click += (_, _) => ShowImageDialog(fullUrl.Length > 0 ? fullUrl : url);
                panel.Controls.Add(picture);
                panel.Width = Math.Max(panel.Width, 268);
                y += 246;
                _ = LoadPictureAsync(picture, url);
            }
            else
            {
                var label = LabelOf("附件：" + a.Str("name", "文件"), 10,
                    isUser ? Color.DimGray : Dim);
                label.Location = new Point(14, y);
                panel.Controls.Add(label);
                y += 24;
            }
        }
        panel.Height = y + 8;
        panel.DoubleClick += (_, _) =>
        {
            if (content.Length > 0) Clipboard.SetText(content);
            SetStatus("已复制");
        };
        return panel;
    }

    private async Task LoadPictureAsync(PictureBox picture, string url)
    {
        try
        {
            var bytes = await Api.FetchBytesAsync(url);
            using var ms = new MemoryStream(bytes);
            var img = Image.FromStream(ms);
            if (!picture.IsDisposed)
                picture.BeginInvoke(() => picture.Image = img);
        }
        catch { /* 保留占位 */ }
    }

    private void ShowImageDialog(string url)
    {
        using var dialog = new Form
        {
            Text = "图片",
            Width = 760,
            Height = 640,
            BackColor = Bg,
            StartPosition = FormStartPosition.CenterParent,
            AutoScaleDimensions = new SizeF(96F, 96F),
            AutoScaleMode = AutoScaleMode.Dpi,
        };
        var picture = new PictureBox
        {
            Dock = DockStyle.Fill,
            SizeMode = PictureBoxSizeMode.Zoom,
            BackColor = Bg,
        };
        dialog.Controls.Add(picture);
        _ = LoadPictureAsync(picture, url);
        dialog.ShowDialog(this);
    }

    private void PickImage()
    {
        using var dialog = new OpenFileDialog
        {
            Title = "选一张图片",
            Filter = "图片|*.jpg;*.jpeg;*.png;*.webp;*.bmp;*.gif",
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            using var original = Image.FromFile(dialog.FileName);
            var scaled = ScaleImage(original, 1280);
            var thumb = ScaleImage(original, 480);
            _pendingAttachment = new JsonObject
            {
                ["name"] = Path.GetFileName(dialog.FileName),
                ["mime"] = "image/jpeg",
                ["kind"] = "image",
                ["imageBase64"] = ImageBase64(scaled, 85L),
                ["thumbBase64"] = ImageBase64(thumb, 80L),
                ["size"] = new FileInfo(dialog.FileName).Length,
            };
            _pendingAttachmentName = Path.GetFileName(dialog.FileName);
            _attachmentLabel.Text = $"图片已附上：{_pendingAttachmentName}（发送时一起发出，点这里移除）";
            _attachmentLabel.Click -= RemoveAttachment;
            _attachmentLabel.Click += RemoveAttachment;
        }
        catch (Exception e)
        {
            MessageBox.Show("图片处理失败：" + e.Message, "TOMO",
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    private void RemoveAttachment(object? sender, EventArgs e)
    {
        _pendingAttachment = null;
        _attachmentLabel.Text = "";
    }

    private static Bitmap ScaleImage(Image original, int maxSide)
    {
        var longest = Math.Max(original.Width, original.Height);
        if (longest <= maxSide) return new Bitmap(original);
        var ratio = (float)maxSide / longest;
        return new Bitmap(original,
            Math.Max(1, (int)(original.Width * ratio)),
            Math.Max(1, (int)(original.Height * ratio)));
    }

    private static string ImageBase64(Bitmap bmp, long quality)
    {
        var encoder = System.Drawing.Imaging.ImageCodecInfo.GetImageEncoders()
            .First(c => c.FormatID == System.Drawing.Imaging.ImageFormat.Jpeg.Guid);
        using var parameters = new System.Drawing.Imaging.EncoderParameters(1);
        parameters.Param[0] = new System.Drawing.Imaging.EncoderParameter(
            System.Drawing.Imaging.Encoder.Quality, quality);
        using var ms = new MemoryStream();
        bmp.Save(ms, encoder, parameters);
        return Convert.ToBase64String(ms.ToArray());
    }

    private async Task SendCurrentAsync()
    {
        if (_sending) return;
        if (_chatConversationId is null && _chatRoomId is null)
        {
            SetStatus("先选一个 bot 或房间");
            return;
        }
        var content = _composer.Text.Trim();
        if (content.Length == 0 && _pendingAttachment is null)
        {
            SetStatus("先写点内容或添加图片再发送");
            return;
        }
        var attachments = new JsonArray();
        if (_pendingAttachment is not null) attachments.Add(_pendingAttachment.DeepClone());
        var args = new JsonObject
        {
            ["content"] = content,
            ["conversationId"] = _chatConversationId is int cid ? cid : null,
            ["roomId"] = _chatRoomId is int rid ? rid : null,
            ["targetMemberId"] = _chatRoomId is not null && _replyTargetId is int tid ? tid : null,
            ["reasoningEffort"] = EffortValues[_effortIndex],
            ["attachments"] = attachments,
        };
        _chatMessages.Add(new JsonObject
        {
            ["id"] = -1,
            ["kind"] = "user",
            ["content"] = content,
            ["senderName"] = "",
            ["attachments"] = new JsonArray(),
        });
        _composer.Text = "";
        _pendingAttachment = null;
        _attachmentLabel.Text = "";
        _sending = true;
        _sendButton.Enabled = false;
        _sendButton.Text = "发送中";
        SetStatus("");
        RebuildMessages(true);
        try
        {
            var data = await Api.CallAsync("sendMessage", args, timeoutSeconds: 300);
            var pendingLocal = data.Arr("pendingLocal").OfType<JsonObject>().ToList();
            foreach (var pending in pendingLocal)
                await HandlePendingLocalAsync(pending);
        }
        catch (Exception e)
        {
            SetStatus(e.Message);
        }
        finally
        {
            _sending = false;
            _sendButton.Enabled = true;
            _sendButton.Text = "发送";
            await LoadMessagesAsync(null, true);
            await RefreshStateAsync();
            RebuildSidebar();
        }
    }

    /// <summary>本地 Ollama：桌面版直连本机 Ollama 拿回复，再写回服务器消息流。</summary>
    private async Task HandlePendingLocalAsync(JsonObject pending)
    {
        try
        {
            var reply = await Api.CallLocalOllamaAsync(
                pending.Str("endpoint", "http://localhost:11434/v1"),
                pending.Str("model"),
                pending.Arr("turns"));
            var result = await Api.CallAsync("postLocalReply", new JsonObject
            {
                ["memberId"] = pending.Int("memberId"),
                ["conversationId"] = pending.IsNull("conversationId")
                    ? null : pending.Int("conversationId"),
                ["roomId"] = pending.IsNull("roomId") ? null : pending.Int("roomId"),
                ["content"] = reply,
            });
            if (!result.Bool("ok"))
                SetStatus(result.Str("error", "本地回复写回失败"));
        }
        catch (Exception e)
        {
            SetStatus(e.Message);
        }
    }

    private void EditBot(JsonObject? existing)
    {
        using var dialog = new BotEditForm(this, existing);
        if (dialog.ShowDialog(this) == DialogResult.OK)
        {
            _ = RefreshAndRebuildAsync();
        }
    }

    private void EditRoom(JsonObject? existing)
    {
        using var dialog = new RoomEditForm(this, existing);
        if (dialog.ShowDialog(this) == DialogResult.OK)
        {
            _ = RefreshAndRebuildAsync();
        }
    }

    internal async Task RefreshAndRebuildAsync()
    {
        await RefreshStateAsync();
        RebuildSidebar();
        if (_chatConversationId is not null || _chatRoomId is not null)
            await ShowChatAsync();
    }
}
