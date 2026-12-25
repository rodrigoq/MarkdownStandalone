using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

static class Program
{
    public const string AppName = "Markdown Standalone";

    // La variable de entorno permite que las pruebas no toquen los datos del usuario.
    public static readonly string DataDir = Environment.GetEnvironmentVariable("MARKDOWN_STANDALONE_DATA") ?? Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MarkdownStandalone");

    [STAThread]
    static void Main(string[] args)
    {
        // Las DLL administradas de WebView2 están embebidas; hay que resolverlas
        // antes de compilar cualquier método que las use (por eso Run va aparte).
        AppDomain.CurrentDomain.AssemblyResolve += (_, e) =>
        {
            var data = ReadResource(new AssemblyName(e.Name).Name + ".dll");
            return data == null ? null : Assembly.Load(data);
        };
        Run(args);
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Run(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        foreach (var extra in args.Skip(1)) MainForm.OpenWindow(extra);
        Application.Run(new MainForm(args.FirstOrDefault()));
    }

    public static byte[] ReadResource(string name)
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
        if (stream == null) return null;
        using var memory = new MemoryStream();
        stream.CopyTo(memory);
        return memory.ToArray();
    }
}

/// <summary>Lee y escribe texto conservando la codificación original del archivo.</summary>
sealed class TextDocument
{
    static readonly Encoding Utf8 = new UTF8Encoding(false, true);

    public string Path;
    public Encoding Encoding = Utf8;
    public bool HasBom;
    DateTime stamp;

    public string Read()
    {
        byte[] bytes;
        var newStamp = File.GetLastWriteTimeUtc(Path);
        using (var stream = new FileStream(Path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
        using (var memory = new MemoryStream())
        {
            stream.CopyTo(memory);
            bytes = memory.ToArray();
        }
        stamp = newStamp;

        foreach (var candidate in new Encoding[] { new UTF8Encoding(true, true), Encoding.Unicode, Encoding.BigEndianUnicode })
        {
            var bom = candidate.GetPreamble();
            if (bytes.Length >= bom.Length && bytes.Take(bom.Length).SequenceEqual(bom))
            {
                Encoding = candidate;
                HasBom = true;
                return candidate.GetString(bytes, bom.Length, bytes.Length - bom.Length);
            }
        }

        HasBom = false;
        try
        {
            Encoding = Utf8;
            return Utf8.GetString(bytes);
        }
        catch (DecoderFallbackException)
        {
            // Archivos viejos de Windows en ANSI.
            Encoding = Encoding.GetEncoding(1252, EncoderFallback.ExceptionFallback, DecoderFallback.ReplacementFallback);
            return Encoding.GetString(bytes);
        }
    }

    public void Write(string path, string content)
    {
        byte[] body;
        var encoding = Encoding;
        try
        {
            body = encoding.GetBytes(content);
        }
        catch (EncoderFallbackException) when (encoding.CodePage == 1252)
        {
            encoding = Utf8;
            body = encoding.GetBytes(content);
        }
        File.WriteAllBytes(path, HasBom ? encoding.GetPreamble().Concat(body).ToArray() : body);
        Encoding = encoding;
        Path = path;
        stamp = File.GetLastWriteTimeUtc(path);
    }

    public bool ChangedOnDisk => Path != null && File.Exists(Path) && File.GetLastWriteTimeUtc(Path) != stamp;

    public void AcceptDiskVersion() => stamp = File.GetLastWriteTimeUtc(Path);
}

sealed class MainForm : Form
{
    const string Origin = "https://app.markdownstandalone.example";
    const string Filter = "Markdown (*.md;*.markdown)|*.md;*.markdown|Texto (*.txt)|*.txt|Todos los archivos (*.*)|*.*";

    static readonly Dictionary<string, string> MimeTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        [".html"] = "text/html; charset=utf-8", [".js"] = "text/javascript; charset=utf-8",
        [".css"] = "text/css; charset=utf-8", [".txt"] = "text/plain; charset=utf-8", [".ttf"] = "font/ttf",
        [".png"] = "image/png", [".jpg"] = "image/jpeg", [".jpeg"] = "image/jpeg", [".gif"] = "image/gif",
        [".webp"] = "image/webp", [".svg"] = "image/svg+xml", [".bmp"] = "image/bmp",
        [".ico"] = "image/x-icon", [".avif"] = "image/avif"
    };

    static readonly string[] ContextMenuItems =
        { "undo", "redo", "cut", "copy", "paste", "pasteAndMatchStyle", "selectAll", "copyImage", "copyLinkLocation" };

    static readonly string WindowStateFile = Path.Combine(Program.DataDir, "window.txt");

    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
    readonly ZipArchive web = new ZipArchive(new MemoryStream(Program.ReadResource("web.zip")));
    readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
    readonly TextDocument document = new TextDocument();
    bool ready, dirty, closeAfterSave, checkingDisk;

    public MainForm(string path)
    {
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        MinimumSize = new Size(480, 320);
        RestoreWindow();
        if (!string.IsNullOrEmpty(path))
        {
            try { document.Path = Path.GetFullPath(path); }
            catch (Exception e) { ShowError("No se pudo abrir " + path, e); }
        }
        UpdateTitle();
        Controls.Add(view);
    }

    string DocumentDir => document.Path == null ? null : Path.GetDirectoryName(document.Path);

    // ----- inicio -----

    protected override async void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        try
        {
            CoreWebView2Environment.SetLoaderDllFolderPath(ExtractLoader());
            var options = new CoreWebView2EnvironmentOptions { Language = CultureInfo.CurrentUICulture.Name };
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.DataDir, "WebView2"), options);
            await view.EnsureCoreWebView2Async(environment);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            MessageBox.Show(this, "Falta el componente Microsoft Edge WebView2 Runtime.\n\n" +
                "Se descarga gratis de https://developer.microsoft.com/microsoft-edge/webview2/",
                Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
            return;
        }
        catch (Exception error)
        {
            if (IsDisposed) return;
            ShowError("No se pudo iniciar la aplicación.", error);
            Close();
            return;
        }

        var core = view.CoreWebView2;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false; // F5 perdería los cambios
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.AddWebResourceRequestedFilter(Origin + "/*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += OnResourceRequested;
        core.WebMessageReceived += OnMessage;
        core.NavigationStarting += (_, args) => args.Cancel = args.Uri != Origin + "/";
        core.NewWindowRequested += (_, args) =>
        {
            args.Handled = true;
            OpenExternal(args.Uri);
        };
        core.ContextMenuRequested += (_, args) =>
        {
            for (var i = args.MenuItems.Count - 1; i >= 0; i--)
                if (!ContextMenuItems.Contains(args.MenuItems[i].Name)) args.MenuItems.RemoveAt(i);
            if (args.MenuItems.Count == 0) args.Handled = true;
        };
        core.Navigate(Origin + "/");
        view.Focus();
    }

    static string ExtractLoader()
    {
        var version = typeof(CoreWebView2Environment).Assembly.GetName().Version.ToString();
        var folder = Path.Combine(Program.DataDir, "runtime", version);
        var file = Path.Combine(folder, "WebView2Loader.dll");
        var data = Program.ReadResource("WebView2Loader.dll");
        if (!File.Exists(file) || new FileInfo(file).Length != data.Length)
        {
            Directory.CreateDirectory(folder);
            var temp = file + "." + Process.GetCurrentProcess().Id;
            File.WriteAllBytes(temp, data);
            try
            {
                if (File.Exists(file)) File.Delete(file);
                File.Move(temp, file);
            }
            catch (IOException) when (File.Exists(file))
            {
                File.Delete(temp); // otra ventana lo extrajo al mismo tiempo
            }
        }
        return folder;
    }

    // ----- archivos que pide la página -----

    void OnResourceRequested(object sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        byte[] data = null;
        var extension = "";
        try
        {
            var uri = new Uri(e.Request.Uri);
            if (uri.AbsolutePath == "/__doc__")
            {
                var file = ResolveRelative(GetQueryValue(uri, "p"));
                extension = Path.GetExtension(file ?? "");
                // Solo imágenes: un documento no debe poder leer otros archivos.
                if (file != null && MimeTypes.TryGetValue(extension, out var type) && type.StartsWith("image/") && File.Exists(file))
                    data = File.ReadAllBytes(file);
            }
            else
            {
                var name = uri.AbsolutePath == "/" ? "index.html" : uri.AbsolutePath.TrimStart('/');
                extension = Path.GetExtension(name);
                data = ReadWebFile(name);
            }
        }
        catch (Exception error) when (error is IOException || error is UnauthorizedAccessException ||
                                      error is ArgumentException || error is NotSupportedException)
        {
            data = null;
        }

        var environment = view.CoreWebView2.Environment;
        if (data == null)
        {
            e.Response = environment.CreateWebResourceResponse(null, 404, "Not Found", "");
            return;
        }
        MimeTypes.TryGetValue(extension, out var mime);
        e.Response = environment.CreateWebResourceResponse(new MemoryStream(data), 200, "OK",
            "Content-Type: " + (mime ?? "application/octet-stream"));
    }

    byte[] ReadWebFile(string name)
    {
        var entry = web.Entries.FirstOrDefault(x => x.FullName.Replace('\\', '/') == name);
        if (entry == null) return null;
        using var stream = entry.Open();
        using var memory = new MemoryStream();
        stream.CopyTo(memory);
        return memory.ToArray();
    }

    static string GetQueryValue(Uri uri, string key) => uri.Query.TrimStart('?').Split('&')
        .Where(x => x.StartsWith(key + "="))
        .Select(x => Uri.UnescapeDataString(x.Substring(key.Length + 1)))
        .FirstOrDefault();

    /// <summary>Ruta relativa al documento. Sin unidades ni recursos de red (\\servidor).</summary>
    string ResolveRelative(string path)
    {
        if (DocumentDir == null || string.IsNullOrEmpty(path) || path.Contains(":")) return null;
        path = path.Replace('/', '\\').TrimStart('\\');
        return path.Length == 0 ? null : Path.GetFullPath(Path.Combine(DocumentDir, path));
    }

    // ----- mensajes de la página -----

    void Send(object message) => view.CoreWebView2.PostWebMessageAsJson(json.Serialize(message));

    void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!e.Source.StartsWith(Origin + "/")) return;
        var message = json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson);
        // AdditionalObjects es null cuando el mensaje no trae archivos.
        var dropped = (e.AdditionalObjects ?? new object[0]).OfType<CoreWebView2File>().Select(x => x.Path).ToArray();
        // Los diálogos no deben abrirse dentro del evento de WebView2.
        BeginInvoke((Action)(() => HandleMessage(message, dropped)));
    }

    void HandleMessage(Dictionary<string, object> message, string[] dropped)
    {
        switch ((string)message["type"])
        {
            case "ready":
                ready = true;
                if (document.Path != null && !LoadDocument(false))
                {
                    document.Path = null;
                    UpdateTitle();
                }
                if (document.Path == null) Send(new { type = "load", content = "", keepScroll = false });
                break;
            case "dirty":
                dirty = (bool)message["value"];
                UpdateTitle();
                break;
            case "save":
                if (Save((string)message["content"], (bool)message["saveAs"]))
                    Send(new { type = "saved", version = message["version"] });
                else
                    closeAfterSave = false;
                break;
            case "savedAck":
                if (closeAfterSave && !(bool)message["dirty"])
                {
                    dirty = false;
                    Close();
                }
                closeAfterSave = false;
                break;
            case "new":
                OpenWindow(null);
                break;
            case "open":
                using (var dialog = new OpenFileDialog { Filter = Filter, Multiselect = true, InitialDirectory = DocumentDir ?? "" })
                    if (dialog.ShowDialog(this) == DialogResult.OK) OpenFiles(dialog.FileNames);
                break;
            case "drop":
                OpenFiles(dropped.Where(File.Exists));
                break;
            case "openRelative":
                OpenRelative((string)message["path"]);
                break;
            case "openExternal":
                OpenExternal((string)message["url"]);
                break;
            case "associate":
                Associate();
                break;
        }
    }

    // ----- abrir y guardar -----

    bool LoadDocument(bool keepScroll)
    {
        try
        {
            Send(new { type = "load", content = document.Read(), keepScroll });
            return true;
        }
        catch (Exception e)
        {
            ShowError("No se pudo abrir " + document.Path, e);
            return false;
        }
    }

    void OpenFiles(IEnumerable<string> paths)
    {
        foreach (var path in paths)
        {
            // Una ventana vacía se reutiliza; si no, cada archivo va en la suya.
            if (document.Path == null && !dirty)
            {
                document.Path = path;
                if (!LoadDocument(false)) document.Path = null;
                UpdateTitle();
            }
            else
            {
                OpenWindow(path);
            }
        }
    }

    public static void OpenWindow(string path) =>
        Process.Start(Application.ExecutablePath, path == null ? "" : "\"" + path + "\"");

    bool Save(string content, bool saveAs)
    {
        var path = document.Path;
        if (path == null || saveAs)
        {
            using var dialog = new SaveFileDialog
            {
                Filter = Filter, DefaultExt = "md", InitialDirectory = DocumentDir ?? "",
                FileName = path == null ? "documento.md" : Path.GetFileName(path)
            };
            if (dialog.ShowDialog(this) != DialogResult.OK) return false;
            path = dialog.FileName;
        }
        else if (document.ChangedOnDisk && !Confirm("Otro programa modificó el archivo desde que lo abriste.\n\n¿Reemplazarlo con tu versión?"))
        {
            return false;
        }

        try
        {
            document.Write(path, content);
        }
        catch (Exception e)
        {
            ShowError("No se pudo guardar " + path, e);
            return false;
        }
        UpdateTitle();
        return true;
    }

    protected override void OnActivated(EventArgs e)
    {
        base.OnActivated(e);
        if (ready) BeginInvoke((Action)CheckDisk);
    }

    void CheckDisk()
    {
        if (checkingDisk || closeAfterSave || !document.ChangedOnDisk) return;
        checkingDisk = true;
        try
        {
            if (!dirty || Confirm("Otro programa modificó el archivo.\n\n¿Recargarlo y perder tus cambios sin guardar?"))
                LoadDocument(true);
            else
                document.AcceptDiskVersion();
        }
        finally
        {
            checkingDisk = false;
        }
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (dirty)
        {
            var name = document.Path == null ? "el documento" : Path.GetFileName(document.Path);
            var answer = MessageBox.Show(this, "¿Guardar los cambios en " + name + "?", Program.AppName,
                MessageBoxButtons.YesNoCancel, MessageBoxIcon.Warning);
            if (answer != DialogResult.No) e.Cancel = true;
            if (answer == DialogResult.Yes)
            {
                closeAfterSave = true;
                Send(new { type = "requestSave" });
            }
        }
        if (!e.Cancel) SaveWindow();
        base.OnFormClosing(e);
    }

    // ----- enlaces -----

    void OpenRelative(string path)
    {
        string file = null;
        try { file = ResolveRelative(path); }
        catch (Exception e) when (e is ArgumentException || e is NotSupportedException || e is IOException) { }

        if (file == null || !(File.Exists(file) || Directory.Exists(file)))
        {
            MessageBox.Show(this, "No se encontró " + path, Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }
        var extension = Path.GetExtension(file).ToLowerInvariant();
        if (File.Exists(file) && (extension == ".md" || extension == ".markdown"))
            OpenWindow(file);
        else
            Process.Start("explorer.exe", "/select,\"" + file + "\""); // se muestra, nunca se ejecuta
    }

    void OpenExternal(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return;
        if (uri.Scheme != "http" && uri.Scheme != "https" && uri.Scheme != "mailto") return;
        try { Process.Start(uri.AbsoluteUri); }
        catch (Exception e) { ShowError("No se pudo abrir el enlace.", e); }
    }

    // ----- asociación con .md (solo para el usuario actual) -----

    [DllImport("shell32.dll")]
    static extern void SHChangeNotify(int eventId, uint flags, IntPtr item1, IntPtr item2);

    void Associate()
    {
        const string progId = "MarkdownStandalone.md";
        const string capabilities = @"Software\MarkdownStandalone\Capabilities";
        var exe = Application.ExecutablePath;
        var command = "\"" + exe + "\" \"%1\"";
        void Set(string key, string name, string value) =>
            Registry.SetValue(@"HKEY_CURRENT_USER\" + key, name, value);

        try
        {
            Set(@"Software\Classes\" + progId, "", "Documento Markdown");
            Set(@"Software\Classes\" + progId + @"\DefaultIcon", "", "\"" + exe + "\",0");
            Set(@"Software\Classes\" + progId + @"\shell\open\command", "", command);
            var application = @"Software\Classes\Applications\" + Path.GetFileName(exe);
            Set(application, "FriendlyAppName", Program.AppName);
            Set(application + @"\shell\open\command", "", command);
            Set(capabilities, "ApplicationName", Program.AppName);
            Set(capabilities, "ApplicationDescription", "Editor de Markdown con vista previa");
            foreach (var extension in new[] { ".md", ".markdown" })
            {
                Set(@"Software\Classes\" + extension + @"\OpenWithProgids", progId, "");
                Set(application + @"\SupportedTypes", extension, "");
                Set(capabilities + @"\FileAssociations", extension, progId);
            }
            Set(@"Software\RegisteredApplications", "MarkdownStandalone", capabilities);
            SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero); // SHCNE_ASSOCCHANGED
        }
        catch (Exception e)
        {
            ShowError("No se pudo registrar la aplicación.", e);
            return;
        }
        MessageBox.Show(this, "Listo, la aplicación quedó registrada.\n\n" +
            "Windows exige que el último paso lo hagas vos:\n\n" +
            "1. Clic derecho en un archivo .md → Abrir con → Elegir otra aplicación.\n" +
            "2. Elegí " + Program.AppName + ".\n" +
            "3. Marcá «Usar siempre esta aplicación» y aceptá.\n\n" +
            "Si después movés el .exe de carpeta, volvé a usar este botón.",
            Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
    }

    // ----- ventana -----

    void UpdateTitle() => Text = (dirty ? "● " : "") +
        (document.Path == null ? "Sin título" : Path.GetFileName(document.Path)) + " — " + Program.AppName;

    void RestoreWindow()
    {
        var area = Screen.PrimaryScreen.WorkingArea;
        var bounds = new Rectangle(0, 0, area.Width * 4 / 5, area.Height * 4 / 5);
        bounds.Offset(area.X + area.Width / 10, area.Y + area.Height / 10);
        try
        {
            var saved = File.ReadAllText(WindowStateFile).Split(',').Select(int.Parse).ToArray();
            var rectangle = new Rectangle(saved[0], saved[1], saved[2], saved[3]);
            if (Screen.AllScreens.Any(x => x.WorkingArea.Contains(rectangle.X + rectangle.Width / 2, rectangle.Y + 10)))
                bounds = rectangle;
            if (saved[4] == 1) WindowState = FormWindowState.Maximized;
        }
        catch (Exception e) when (e is IOException || e is UnauthorizedAccessException ||
                                  e is FormatException || e is OverflowException || e is IndexOutOfRangeException)
        {
            // primera ejecución
        }
        StartPosition = FormStartPosition.Manual;
        Bounds = bounds;
    }

    void SaveWindow()
    {
        var bounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        var maximized = WindowState == FormWindowState.Maximized ? 1 : 0;
        try
        {
            Directory.CreateDirectory(Program.DataDir);
            File.WriteAllText(WindowStateFile, string.Join(",", bounds.X, bounds.Y, bounds.Width, bounds.Height, maximized));
        }
        catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { }
    }

    bool Confirm(string text) => MessageBox.Show(this, text, Program.AppName, MessageBoxButtons.YesNo,
        MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes;

    void ShowError(string text, Exception e) =>
        MessageBox.Show(this, text + "\n\n" + e.Message, Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
}
