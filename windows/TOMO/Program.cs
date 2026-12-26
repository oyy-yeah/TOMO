namespace TOMO;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        // PerMonitorV2 DPI 感知（csproj 的 ApplicationHighDpiMode 同值，
        // 这里显式再设一次兜底）：125%/150% 缩放下按真实像素渲染，
        // 配合各窗体 AutoScaleMode.Dpi 等比缩放，布局不重叠不裁切。
        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        ApplicationConfiguration.Initialize();
        Application.Run(new MainForm());
    }
}
