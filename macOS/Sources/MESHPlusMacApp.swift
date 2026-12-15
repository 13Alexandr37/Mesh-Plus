import AppKit
import Darwin
import Foundation
import SwiftUI
import WebKit

@MainActor
final class LocalMeshServer: ObservableObject {
    enum LaunchState {
        case starting
        case ready(URL)
        case failed(String)
    }

    @Published private(set) var launchState: LaunchState = .starting
    @Published private(set) var statusMessage: String?

    private var process: Process?
    private var pendingOAuthURL: URL?
    private var stopping = false

    deinit {
        if let process, process.isRunning {
            process.terminate()
        }
    }

    var baseURL: URL? {
        guard case let .ready(url) = launchState else { return nil }
        return url
    }

    func start() {
        guard process == nil else { return }
        stopping = false
        launchState = .starting
        Task { await launchServer() }
    }

    func stop() {
        stopping = true
        if let process, process.isRunning {
            process.terminate()
        }
        process = nil
    }

    func clearStatusMessage() {
        statusMessage = nil
    }

    func completeOAuthCallback(_ callbackURL: URL) async -> Bool {
        guard callbackURL.scheme?.lowercased() == "dnevnik-mes" else { return false }
        guard let baseURL else {
            pendingOAuthURL = callbackURL
            return true
        }
        return await postOAuthCallback(callbackURL, to: baseURL)
    }

    private func launchServer() async {
        do {
            guard
                let resourcesURL = Bundle.main.resourceURL,
                let nodeURL = Bundle.main.url(forResource: "node", withExtension: nil)
            else {
                throw LaunchError.missingResources
            }

            let serverDirectory = resourcesURL.appendingPathComponent("Server", isDirectory: true)
            let serverScript = serverDirectory.appendingPathComponent("server.js")
            guard FileManager.default.isExecutableFile(atPath: nodeURL.path) else {
                throw LaunchError.nodeNotExecutable
            }
            guard FileManager.default.fileExists(atPath: serverScript.path) else {
                throw LaunchError.missingResources
            }

            let supportDirectory = try applicationSupportDirectory()
            let port = try Self.reserveLoopbackPort()
            let rootURL = URL(string: "http://127.0.0.1:\(port)")!

            let child = Process()
            child.executableURL = nodeURL
            child.arguments = [serverScript.path]
            child.currentDirectoryURL = serverDirectory
            child.environment = [
                "HOME": NSHomeDirectory(),
                "PATH": "/usr/bin:/bin:/usr/sbin:/sbin",
                "PORT": String(port),
                "MESH_DATA_DIR": supportDirectory.path,
                "MESH_OAUTH_NATIVE_REDIRECT_URI": "dnevnik-mes://oauth2redirect",
                "NODE_ENV": "production",
            ]
            child.standardOutput = FileHandle.nullDevice
            child.standardError = FileHandle.nullDevice
            child.terminationHandler = { [weak self] terminatedProcess in
                DispatchQueue.main.async {
                    guard
                        let self,
                        self.process === terminatedProcess,
                        !self.stopping
                    else { return }
                    self.process = nil
                    self.launchState = .failed("Локальный сервер завершился. Попробуй запустить приложение ещё раз.")
                }
            }

            try child.run()
            process = child

            for _ in 0..<80 {
                guard child.isRunning else {
                    throw LaunchError.serverStopped
                }
                if await serverResponds(at: rootURL) {
                    launchState = .ready(rootURL)
                    if let pendingOAuthURL {
                        self.pendingOAuthURL = nil
                        _ = await postOAuthCallback(pendingOAuthURL, to: rootURL)
                    }
                    return
                }
                try await Task.sleep(nanoseconds: 200_000_000)
            }

            throw LaunchError.serverTimedOut
        } catch {
            process?.terminate()
            process = nil
            launchState = .failed(error.localizedDescription)
        }
    }

    private func applicationSupportDirectory() throws -> URL {
        let base = try FileManager.default.url(
            for: .applicationSupportDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )
        let directory = base.appendingPathComponent("MESH+", isDirectory: true)
        try FileManager.default.createDirectory(
            at: directory,
            withIntermediateDirectories: true,
            attributes: [.posixPermissions: 0o700]
        )
        return directory
    }

    private func serverResponds(at rootURL: URL) async -> Bool {
        var request = URLRequest(url: rootURL.appendingPathComponent("api/auth/status"))
        request.timeoutInterval = 1
        do {
            let (_, response) = try await URLSession.shared.data(for: request)
            return (response as? HTTPURLResponse)?.statusCode == 200
        } catch {
            return false
        }
    }

    private func postOAuthCallback(_ callbackURL: URL, to rootURL: URL) async -> Bool {
        var request = URLRequest(url: rootURL.appendingPathComponent("api/auth/complete"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: ["url": callbackURL.absoluteString])

        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
                let payload = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
                statusMessage = payload?["error"] as? String ?? "Не удалось завершить вход через mos.ru."
                return false
            }
            statusMessage = "Вход через mos.ru завершён."
            return true
        } catch {
            statusMessage = "Не удалось связаться с локальным сервером: \(error.localizedDescription)"
            return false
        }
    }

    private static func reserveLoopbackPort() throws -> UInt16 {
        if let preferredPort = try? bindLoopbackPort(18_787) {
            return preferredPort
        }
        return try bindLoopbackPort(0)
    }

    private static func bindLoopbackPort(_ preferredPort: UInt16) throws -> UInt16 {
        let socketFD = Darwin.socket(AF_INET, SOCK_STREAM, 0)
        guard socketFD >= 0 else { throw LaunchError.cannotChoosePort }
        defer { Darwin.close(socketFD) }

        var address = sockaddr_in()
        address.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        address.sin_family = sa_family_t(AF_INET)
        address.sin_port = preferredPort.bigEndian
        address.sin_addr = in_addr(s_addr: inet_addr("127.0.0.1"))

        let bindResult = withUnsafePointer(to: &address) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                Darwin.bind(socketFD, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
            }
        }
        guard bindResult == 0 else { throw LaunchError.cannotChoosePort }

        var boundAddress = sockaddr_in()
        var length = socklen_t(MemoryLayout<sockaddr_in>.size)
        let nameResult = withUnsafeMutablePointer(to: &boundAddress) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                Darwin.getsockname(socketFD, $0, &length)
            }
        }
        guard nameResult == 0 else { throw LaunchError.cannotChoosePort }
        return UInt16(bigEndian: boundAddress.sin_port)
    }

    private enum LaunchError: LocalizedError {
        case missingResources
        case nodeNotExecutable
        case cannotChoosePort
        case serverStopped
        case serverTimedOut

        var errorDescription: String? {
            switch self {
            case .missingResources:
                return "Не найдены ресурсы MESH+. Пересобери приложение через macOS/build-macos-app.sh."
            case .nodeNotExecutable:
                return "Не удалось запустить встроенный Node.js."
            case .cannotChoosePort:
                return "Не удалось выбрать свободный локальный порт."
            case .serverStopped:
                return "Локальный сервер MESH+ не запустился."
            case .serverTimedOut:
                return "Локальный сервер не ответил вовремя."
            }
        }
    }
}

@MainActor
final class WebBrowserController: ObservableObject {
    @Published private(set) var canGoBack = false
    @Published private(set) var canGoForward = false
    @Published private(set) var title = "MESH+"

    weak var webView: WKWebView?

    func attach(_ webView: WKWebView) {
        self.webView = webView
        refreshState()
    }

    func goBack() {
        webView?.goBack()
        refreshState()
    }

    func goForward() {
        webView?.goForward()
        refreshState()
    }

    func reload() {
        webView?.reload()
    }

    func refreshState() {
        guard let webView else { return }
        let nextCanGoBack = webView.canGoBack
        let nextCanGoForward = webView.canGoForward
        let nextTitle = webView.title?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false
            ? webView.title!
            : "MESH+"
        if canGoBack != nextCanGoBack { canGoBack = nextCanGoBack }
        if canGoForward != nextCanGoForward { canGoForward = nextCanGoForward }
        if title != nextTitle { title = nextTitle }
    }
}

@MainActor
struct MESHWebView: NSViewRepresentable {
    let url: URL
    @ObservedObject var browser: WebBrowserController
    let onOAuthCallback: (URL) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(parent: self)
    }

    func makeNSView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = true
        let contentController = WKUserContentController()
        contentController.addUserScript(WKUserScript(
            source: """
            (() => {
              const markNativeView = () => document.documentElement?.classList.add('mesh-native-macos');
              markNativeView();
              document.addEventListener('DOMContentLoaded', markNativeView, { once: true });
            })();
            """,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
        configuration.userContentController = contentController

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.underPageBackgroundColor = .windowBackgroundColor
        browser.attach(webView)
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateNSView(_ webView: WKWebView, context: Context) {
        context.coordinator.parent = self
        if webView.url?.host != url.host || webView.url?.port != url.port {
            webView.load(URLRequest(url: url))
        }
    }

    static func dismantleNSView(_ webView: WKWebView, coordinator: Coordinator) {
        coordinator.parent.browser.webView = nil
        webView.navigationDelegate = nil
        webView.uiDelegate = nil
    }

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        var parent: MESHWebView
        private var popupWindows: [NSWindow] = []
        private var popupIdentifiers = Set<ObjectIdentifier>()

        init(parent: MESHWebView) {
            self.parent = parent
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            guard let destination = navigationAction.request.url else {
                decisionHandler(.allow)
                return
            }

            if destination.scheme?.lowercased() == "dnevnik-mes" {
                parent.onOAuthCallback(destination)
                decisionHandler(.cancel)
                return
            }

            if isLocalMeshURL(destination) || popupIdentifiers.contains(ObjectIdentifier(webView)) {
                decisionHandler(.allow)
                return
            }

            if ["http", "https"].contains(destination.scheme?.lowercased() ?? "") {
                NSWorkspace.shared.open(destination)
            }
            decisionHandler(.cancel)
        }

        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            guard navigationAction.targetFrame == nil, let destination = navigationAction.request.url else {
                return nil
            }

            if destination.absoluteString == "about:blank" {
                let popup = WKWebView(
                    frame: NSRect(x: 0, y: 0, width: 900, height: 680),
                    configuration: configuration
                )
                popup.navigationDelegate = self
                popup.uiDelegate = self
                popup.allowsBackForwardNavigationGestures = true
                popupIdentifiers.insert(ObjectIdentifier(popup))

                let window = NSWindow(
                    contentRect: NSRect(x: 0, y: 0, width: 900, height: 680),
                    styleMask: [.titled, .closable, .miniaturizable, .resizable],
                    backing: .buffered,
                    defer: false
                )
                window.title = "MESH+"
                window.contentView = popup
                window.center()
                window.makeKeyAndOrderFront(nil)
                popupWindows.append(window)
                return popup
            }

            if destination.scheme?.lowercased() == "dnevnik-mes" {
                parent.onOAuthCallback(destination)
            } else if ["http", "https"].contains(destination.scheme?.lowercased() ?? "") {
                NSWorkspace.shared.open(destination)
            }
            return nil
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            parent.browser.refreshState()
        }

        func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
            parent.browser.refreshState()
        }

        private func isLocalMeshURL(_ url: URL) -> Bool {
            url.scheme?.lowercased() == "http" &&
                url.host == parent.url.host &&
                url.port == parent.url.port
        }
    }
}

@MainActor
struct MainWindowView: View {
    @ObservedObject var server: LocalMeshServer
    @ObservedObject var browser: WebBrowserController

    var body: some View {
        VStack(spacing: 0) {
            titleBar
            Group {
                switch server.launchState {
                case .starting:
                    startupView
                case let .ready(url):
                    MESHWebView(
                        url: url,
                        browser: browser,
                        onOAuthCallback: handleOAuthCallback
                    )
                case let .failed(message):
                    errorView(message)
                }
            }
        }
        .ignoresSafeArea(.container, edges: .top)
        .frame(minWidth: 900, minHeight: 640)
        .onAppear { server.start() }
        .onOpenURL { url in
            handleOAuthCallback(url)
        }
        .overlay(alignment: .bottom) {
            if let message = server.statusMessage {
                Text(message)
                    .font(.callout)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 9)
                    .background(.regularMaterial, in: Capsule())
                    .padding(.bottom, 14)
                    .onTapGesture { server.clearStatusMessage() }
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
    }

    private var titleBar: some View {
        HStack(spacing: 8) {
            Button(action: browser.goBack) {
                Image(systemName: "chevron.left")
            }
            .disabled(!browser.canGoBack)
            .help("Назад")

            Button(action: browser.goForward) {
                Image(systemName: "chevron.right")
            }
            .disabled(!browser.canGoForward)
            .help("Вперёд")

            Rectangle()
                .fill(Color.primary.opacity(0.12))
                .frame(width: 1, height: 18)
                .padding(.horizontal, 4)

            HStack(spacing: 7) {
                RoundedRectangle(cornerRadius: 7, style: .continuous)
                    .fill(Color(red: 182.0 / 255.0, green: 243.0 / 255.0, blue: 107.0 / 255.0))
                    .overlay {
                        Text("M+")
                            .font(.system(size: 11, weight: .black, design: .rounded))
                            .foregroundStyle(Color(red: 20.0 / 255.0, green: 32.0 / 255.0, blue: 12.0 / 255.0))
                    }
                    .frame(width: 25, height: 25)
                    .accessibilityLabel("MESH+")

                Text(windowTitle)
                    .font(.system(size: 13, weight: .semibold))
                    .lineLimit(1)
                    .truncationMode(.middle)
            }

            Spacer(minLength: 12)

            Button(action: browser.reload) {
                Image(systemName: "arrow.clockwise")
            }
            .help("Обновить страницу")
            .keyboardShortcut("r", modifiers: .command)
        }
        .buttonStyle(.plain)
        .padding(.leading, 82)
        .padding(.trailing, 16)
        .frame(height: 44)
        .background(WindowDragHandle())
        .overlay(alignment: .bottom) {
            Rectangle()
                .fill(Color.primary.opacity(0.08))
                .frame(height: 1)
        }
    }

    private var windowTitle: String {
        let pageTitle = browser.title
            .replacingOccurrences(of: " — MESH+", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return pageTitle.isEmpty || pageTitle == "MESH+" ? "MESH+" : "MESH+  ·  \(pageTitle)"
    }

    private var startupView: some View {
        VStack(spacing: 14) {
            Image(systemName: "book.closed.fill")
                .font(.system(size: 38))
                .foregroundStyle(.tint)
            Text("Запускаю MESH+")
                .font(.title2.weight(.semibold))
            ProgressView()
                .controlSize(.small)
            Text("Поднимаю защищённый локальный сервер…")
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func errorView(_ message: String) -> some View {
        VStack(spacing: 14) {
            Image(systemName: "exclamationmark.triangle.fill")
                .font(.system(size: 34))
                .foregroundStyle(.orange)
            Text("Не удалось запустить MESH+")
                .font(.title2.weight(.semibold))
            Text(message)
                .multilineTextAlignment(.center)
                .foregroundStyle(.secondary)
            Button("Попробовать ещё раз") {
                server.start()
            }
            .buttonStyle(.borderedProminent)
        }
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func handleOAuthCallback(_ url: URL) {
        Task {
            if await server.completeOAuthCallback(url) {
                browser.reload()
            }
        }
    }
}

private struct WindowDragHandle: NSViewRepresentable {
    func makeNSView(context: Context) -> NSView {
        DraggableView()
    }

    func updateNSView(_ view: NSView, context: Context) {}

    private final class DraggableView: NSView {
        override var mouseDownCanMoveWindow: Bool { true }
    }
}

@MainActor
final class MESHPlusAppDelegate: NSObject, NSApplicationDelegate {
    weak var server: LocalMeshServer?

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }

    func applicationWillTerminate(_ notification: Notification) {
        server?.stop()
    }
}

@MainActor
@main
struct MESHPlusMacApp: App {
    @NSApplicationDelegateAdaptor(MESHPlusAppDelegate.self) private var appDelegate
    @StateObject private var server = LocalMeshServer()
    @StateObject private var browser = WebBrowserController()

    var body: some Scene {
        WindowGroup("MESH+") {
            MainWindowView(server: server, browser: browser)
                .onAppear { appDelegate.server = server }
        }
        .defaultSize(width: 1320, height: 900)
        .windowStyle(.hiddenTitleBar)
    }
}
