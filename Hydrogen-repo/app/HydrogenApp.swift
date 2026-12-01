import AppKit
import WebKit

private let appPort = 4173
private let appURL = URL(string: "http://127.0.0.1:\(appPort)/")!
private let healthURL = URL(string: "http://127.0.0.1:\(appPort)/api/health")!
private let serverLog = "/tmp/hydrogen-native-server.log"

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var spinner: NSProgressIndicator!
    private var serverProcess: Process?
    private var ownsServer = false
    private var rootURL: URL?
    private var snapshotPath: String?
    private var themeReloaded = false
    private var snapshotRoute = "#/home"
    private var snapshotTheme = ""
    private var snapshotSkin = ""

    func applicationDidFinishLaunching(_ notification: Notification) {
        if let flag = CommandLine.arguments.firstIndex(of: "--snapshot"), flag + 1 < CommandLine.arguments.count {
            snapshotPath = CommandLine.arguments[flag + 1]
        }
        if let flag = CommandLine.arguments.firstIndex(of: "--route"), flag + 1 < CommandLine.arguments.count {
            let value = CommandLine.arguments[flag + 1]
            snapshotRoute = value.hasPrefix("#/") ? value : "#/" + value
        }
        if let flag = CommandLine.arguments.firstIndex(of: "--theme"), flag + 1 < CommandLine.arguments.count {
            snapshotTheme = CommandLine.arguments[flag + 1]
        }
        if let flag = CommandLine.arguments.firstIndex(of: "--skin"), flag + 1 < CommandLine.arguments.count {
            snapshotSkin = CommandLine.arguments[flag + 1]
        }
        buildMenu()
        makeWindow()
        NSApp.activate(ignoringOtherApps: true)
        boot()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationWillTerminate(_ notification: Notification) {
        if ownsServer {
            serverProcess?.terminate()
        }
    }

    // MARK: - Window

    private func makeWindow() {
        let content = NSRect(x: 0, y: 0, width: 1440, height: 900)
        window = NSWindow(contentRect: content,
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "Hydrogen"
        window.minSize = NSSize(width: 1000, height: 680)
        window.tabbingMode = .disallowed
        window.setFrameAutosaveName("HydrogenMainWindow")
        window.center()

        let container = NSView(frame: content)
        container.wantsLayer = true
        container.layer?.backgroundColor = NSColor.windowBackgroundColor.cgColor

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        config.applicationNameForUserAgent = "Hydrogen/1.0"

        webView = WKWebView(frame: content, configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.isHidden = true
        container.addSubview(webView)

        spinner = NSProgressIndicator()
        spinner.style = .spinning
        spinner.controlSize = .regular
        spinner.isIndeterminate = true
        spinner.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(spinner)
        NSLayoutConstraint.activate([
            spinner.centerXAnchor.constraint(equalTo: container.centerXAnchor),
            spinner.centerYAnchor.constraint(equalTo: container.centerYAnchor),
        ])
        spinner.startAnimation(nil)

        window.contentView = container
        window.makeKeyAndOrderFront(nil)
    }

    // MARK: - Boot

    private func boot() {
        log("boot args=\(CommandLine.arguments)")
        guard let root = locateProject() else {
            fail("没有找到 server.py。\n请把 Hydrogen.app 放在项目文件夹里，或设置 HYDROGEN_HOME。")
            return
        }
        rootURL = root
        log("root=\(root.path)")
        checkHealth { [weak self] ok in
            guard let self else { return }
            if ok {
                self.log("server already up")
                self.loadApp()
            } else {
                self.log("starting server")
                self.startServer(root)
                self.waitForServer(80)
            }
        }
    }

    private func locateProject() -> URL? {
        let parent = Bundle.main.bundleURL.deletingLastPathComponent()
        if FileManager.default.fileExists(atPath: parent.appendingPathComponent("server.py").path) {
            return parent
        }
        if let home = ProcessInfo.processInfo.environment["HYDROGEN_HOME"], !home.isEmpty {
            let url = URL(fileURLWithPath: home, isDirectory: true)
            if FileManager.default.fileExists(atPath: url.appendingPathComponent("server.py").path) {
                return url
            }
        }
        return nil
    }

    private func pythonExecutable() -> (url: URL, python3Prefix: Bool) {
        let candidates = ["/usr/bin/python3", "/opt/homebrew/bin/python3", "/usr/local/bin/python3"]
        for path in candidates where FileManager.default.isExecutableFile(atPath: path) {
            return (URL(fileURLWithPath: path), false)
        }
        return (URL(fileURLWithPath: "/usr/bin/env"), true)
    }

    private func startServer(_ root: URL) {
        let python = pythonExecutable()
        let process = Process()
        process.executableURL = python.url
        var args: [String] = []
        if python.python3Prefix { args.append("python3") }
        args += [root.appendingPathComponent("server.py").path, "--no-browser", "--port", "\(appPort)"]
        process.arguments = args
        process.currentDirectoryURL = root

        FileManager.default.createFile(atPath: serverLog, contents: nil)
        if let log = FileHandle(forWritingAtPath: serverLog) {
            log.truncateFile(atOffset: 0)
            process.standardOutput = log
            process.standardError = log
        }

        do {
            try process.run()
            serverProcess = process
            ownsServer = true
        } catch {
            fail("无法启动本地服务：\(error.localizedDescription)")
        }
    }

    private func waitForServer(_ remaining: Int) {
        checkHealth { [weak self] ok in
            guard let self else { return }
            if ok {
                self.loadApp()
            } else if remaining > 0 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
                    self.waitForServer(remaining - 1)
                }
            } else {
                self.fail("本地服务没有启动成功。\n日志：\(serverLog)")
            }
        }
    }

    private func checkHealth(_ completion: @escaping (Bool) -> Void) {
        var request = URLRequest(url: healthURL)
        request.timeoutInterval = 1.0
        request.cachePolicy = .reloadIgnoringLocalCacheData
        URLSession.shared.dataTask(with: request) { data, response, _ in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let body = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            let ok = status == 200 && body.contains("\"app\"") && body.contains("hydrogen")
            DispatchQueue.main.async { completion(ok) }
        }.resume()
    }

    private func loadApp() {
        let routeURL = snapshotPath == nil ? appURL : URL(string: appURL.absoluteString + snapshotRoute)!
        log("load \(routeURL.absoluteString)")
        webView.load(URLRequest(url: routeURL))
    }

    @discardableResult
    private func log(_ message: String) -> Bool {
        let line = "\(Date()) \(message)\n"
        let url = URL(fileURLWithPath: "/tmp/hydrogen-native.log")
        if !FileManager.default.fileExists(atPath: url.path) {
            FileManager.default.createFile(atPath: url.path, contents: nil)
        }
        guard let handle = try? FileHandle(forWritingTo: url) else { return false }
        handle.seekToEndOfFile()
        handle.write(line.data(using: .utf8) ?? Data())
        try? handle.close()
        return true
    }

    private func saveSnapshot() {
        guard let path = snapshotPath else { return }
        let config = WKSnapshotConfiguration()
        config.rect = webView.bounds
        webView.takeSnapshot(with: config) { [weak self] image, error in
            guard let self else { return }
            if let image,
               let tiff = image.tiffRepresentation,
               let rep = NSBitmapImageRep(data: tiff),
               let png = rep.representation(using: .png, properties: [:]) {
                try? png.write(to: URL(fileURLWithPath: path))
                self.log("snapshot written \(path)")
            } else {
                self.log("snapshot failed \(error?.localizedDescription ?? "nil")")
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
                NSApp.terminate(nil)
            }
        }
    }

    private func fail(_ message: String) {
        spinner?.stopAnimation(nil)
        let alert = NSAlert()
        alert.alertStyle = .critical
        alert.messageText = "Hydrogen 无法启动"
        alert.informativeText = message
        alert.addButton(withTitle: "退出")
        log("fail \(message)")
        alert.runModal()
        NSApp.terminate(nil)
    }

    // MARK: - WebKit

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        spinner.stopAnimation(nil)
        spinner.isHidden = true
        webView.isHidden = false
        window.title = "Hydrogen"
        log("didFinish \(webView.url?.absoluteString ?? "nil")")
        if snapshotPath != nil {
            if !snapshotSkin.isEmpty {
                DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) {
                    // On Settings, click the real swatch so the choice is saved
                    // as well as applied; elsewhere only force the preview skin.
                    let script = "const card=document.querySelector('[data-skin=\"\(self.snapshotSkin)\"]'); if(card){card.click();} document.documentElement.dataset.skin=\"\(self.snapshotSkin)\"; true"
                    webView.evaluateJavaScript(script) { _, _ in
                        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { self.saveSnapshot() }
                    }
                }
                return
            }
            if snapshotTheme == "dark" {
                DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) {
                    webView.evaluateJavaScript("document.querySelector('#theme-mode [data-mode=\"dark\"]')?.click(); true") { _, _ in
                        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { self.saveSnapshot() }
                    }
                }
            } else if snapshotTheme == "light" {
                if !themeReloaded {
                    themeReloaded = true
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                        webView.evaluateJavaScript("document.querySelector('#theme-mode [data-mode=\"light\"]')?.click(); true") { _, _ in
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { webView.reload() }
                        }
                    }
                } else {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 3.0) { self.saveSnapshot() }
                }
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + 3.0) { self.saveSnapshot() }
            }
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        showLoadError(error)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showLoadError(error)
    }

    private func showLoadError(_ error: Error) {
        log("load error \(error.localizedDescription)")
        spinner.stopAnimation(nil)
        spinner.isHidden = true
        webView.isHidden = false
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = "页面没有打开"
        alert.informativeText = error.localizedDescription
        alert.addButton(withTitle: "好")
        alert.runModal()
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = navigationAction.request.url,
           navigationAction.navigationType == .linkActivated,
           url.host != "127.0.0.1" {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            NSWorkspace.shared.open(url)
        }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = "Hydrogen"
        alert.informativeText = message
        alert.addButton(withTitle: "好")
        alert.runModal()
        completionHandler()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = "Hydrogen"
        alert.informativeText = message
        alert.addButton(withTitle: "确定")
        alert.addButton(withTitle: "取消")
        completionHandler(alert.runModal() == .alertFirstButtonReturn)
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.title = "选择图片"
        panel.prompt = "选择"
        panel.canChooseFiles = true
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.allowedFileTypes = ["png", "jpg", "jpeg", "gif", "webp", "heic", "heif", "bmp", "tif", "tiff"]
        let complete: (NSApplication.ModalResponse) -> Void = { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
        if let window = webView.window {
            panel.beginSheetModal(for: window, completionHandler: complete)
        } else {
            panel.begin(completionHandler: complete)
        }
    }

    // MARK: - Menu

    private func buildMenu() {
        let main = NSMenu()

        let appItem = NSMenuItem()
        main.addItem(appItem)
        let appMenu = NSMenu()
        appItem.submenu = appMenu
        appMenu.addItem(withTitle: "关于 Hydrogen", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "隐藏 Hydrogen", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let hideOthers = appMenu.addItem(withTitle: "隐藏其他", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "退出 Hydrogen", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")

        let fileItem = NSMenuItem()
        main.addItem(fileItem)
        let fileMenu = NSMenu(title: "文件")
        fileItem.submenu = fileMenu
        let closeItem = fileMenu.addItem(withTitle: "关闭窗口", action: #selector(closeWindow), keyEquivalent: "w")
        closeItem.target = self

        let editItem = NSMenuItem()
        main.addItem(editItem)
        let editMenu = NSMenu(title: "编辑")
        editItem.submenu = editMenu
        editMenu.addItem(withTitle: "撤销", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "重做", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: "剪切", action: Selector(("cut:")), keyEquivalent: "x")
        editMenu.addItem(withTitle: "复制", action: Selector(("copy:")), keyEquivalent: "c")
        editMenu.addItem(withTitle: "粘贴", action: Selector(("paste:")), keyEquivalent: "v")
        editMenu.addItem(withTitle: "全选", action: Selector(("selectAll:")), keyEquivalent: "a")

        let viewItem = NSMenuItem()
        main.addItem(viewItem)
        let viewMenu = NSMenu(title: "显示")
        viewItem.submenu = viewMenu
        let reloadItem = viewMenu.addItem(withTitle: "刷新", action: #selector(reloadPage), keyEquivalent: "r")
        reloadItem.target = self
        viewMenu.addItem(withTitle: "进入全屏幕", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f").keyEquivalentModifierMask = [.command, .control]

        let windowItem = NSMenuItem()
        main.addItem(windowItem)
        let windowMenu = NSMenu(title: "窗口")
        windowItem.submenu = windowMenu
        windowMenu.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "缩放", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        NSApp.windowsMenu = windowMenu

        NSApp.mainMenu = main
    }

    @objc private func reloadPage() {
        webView.reload()
    }

    @objc private func closeWindow() {
        window.performClose(nil)
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
