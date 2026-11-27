import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {}

@MainActor
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = GameViewController()
        self.window = window
        window.makeKeyAndVisible()
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        (window?.rootViewController as? GameViewController)?.becameActive()
    }
}

/// A stable origin retains the game's localStorage across launches and app bundle updates.
final class GameResource: NSObject, WKURLSchemeHandler {
    static let scheme = "penguinpaths"
    static let home = URL(string: "penguinpaths://localhost/index.html")!

    static func isHome(_ url: URL?) -> Bool {
        guard let url else { return false }
        return url.scheme == scheme && url.host == "localhost" && url.path == "/index.html" &&
            url.user == nil && url.password == nil && url.port == nil
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard Self.isHome(task.request.url), let file = Bundle.main.url(forResource: "index", withExtension: "html") else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        do {
            let data = try Data(contentsOf: file, options: .mappedIfSafe)
            task.didReceive(URLResponse(url: Self.home, mimeType: "text/html",
                                        expectedContentLength: data.count, textEncodingName: "utf-8"))
            task.didReceive(data)
            task.didFinish()
        } catch { task.didFailWithError(error) }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

@MainActor
private final class MessageRelay: NSObject, WKScriptMessageHandler {
    weak var controller: GameViewController?
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        controller?.receive(message)
    }
}

@MainActor
final class GameViewController: UIViewController, WKNavigationDelegate {
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    private var web: WKWebView!
    private let relay = MessageRelay()
    private let store = StoreCoordinator()
    private let ads = InterstitialController()
    private var loaded = false
    private var requestIDs = Set<String>()
    private var pageGeneration = 0

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.03, green: 0.34, blue: 0.39, alpha: 1)
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.setURLSchemeHandler(GameResource(), forURLScheme: GameResource.scheme)
        relay.controller = self
        config.userContentController.add(relay, name: "puhingStore")
        var marker = "globalThis.PENGUIN_DISTRIBUTION='store';"
        #if DEBUG
        marker += "globalThis.PENGUIN_STAGE_TEST=true;"
        #endif
        config.userContentController.addUserScript(WKUserScript(source: marker, injectionTime: .atDocumentStart,
                                                                  forMainFrameOnly: true))
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.backgroundColor = .clear
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        // The game's viewport-fit=cover stylesheet consumes WebKit's safe-area insets.
        NSLayoutConstraint.activate([web.topAnchor.constraint(equalTo: view.topAnchor),
                                     web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
                                     web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
                                     web.trailingAnchor.constraint(equalTo: view.trailingAnchor)])
        store.changed = { [weak self] in self?.updateCommerce() }
        ads.changed = { [weak self] in self?.reply() }
        web.load(URLRequest(url: GameResource.home))
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        store.start()
        updateCommerce()
    }
    func becameActive() { store.refreshAfterActivation(); updateCommerce() }

    private func updateCommerce() {
        ads.update(allowed: store.status == .free && !store.price.isEmpty, presenter: self)
        reply()
    }

    func receive(_ message: WKScriptMessage) {
        guard message.name == "puhingStore", message.webView === web, message.frameInfo.isMainFrame,
              GameResource.isHome(message.frameInfo.request.url),
              let body = message.body as? [String: Any], body["v"] as? Int == 1,
              let id = body["id"] as? String, !id.isEmpty, id.count <= 64,
              let action = body["action"] as? String,
              ["status", "buy", "restore", "ad", "privacy"].contains(action),
              !requestIDs.contains(id) else { return }
        if action == "status" { reply(id: id); return }
        guard requestIDs.count < 12 else { reply(id: id, outcome: "unavailable"); return }
        requestIDs.insert(id)
        let generation = pageGeneration
        Task { [weak self] in
            guard let self else { return }
            let outcome: String
            switch action {
            case "buy": outcome = await store.purchase()
            case "restore": outcome = await store.restore()
            case "ad": outcome = await ads.present(from: self)
            case "privacy": outcome = await ads.privacy(from: self)
            default: outcome = "unavailable"
            }
            guard generation == pageGeneration else { return }
            requestIDs.remove(id)
            reply(id: id, outcome: outcome)
        }
    }

    private func reply(id: String? = nil, outcome: String = "ok") {
        guard loaded || id != nil, web != nil else { return }
        var event: [String: Any] = ["v": 1, "status": store.status.rawValue, "price": store.price,
                                     "adReady": ads.ready, "privacyRequired": ads.privacyRequired,
                                     "configured": store.isConfigured || ads.isConfigured, "outcome": outcome]
        if let id { event["id"] = id }
        // WebKit supplies a structured argument. Store titles, prices and request IDs never become source.
        web.callAsyncJavaScript("if (typeof globalThis.PuhingStoreReply === 'function') globalThis.PuhingStoreReply(event);",
                                arguments: ["event": event], in: nil, in: .page, completionHandler: nil)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.targetFrame?.isMainFrame == true && GameResource.isHome(action.request.url) ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        pageGeneration += 1
        requestIDs.removeAll()
        loaded = false
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { loaded = true; reply() }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.load(URLRequest(url: GameResource.home)) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code == NSURLErrorCancelled || presentedViewController != nil { return }
        let alert = UIAlertController(title: "Penguin Paths", message: "The bundled game could not be opened.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Retry", style: .default) { [weak self] _ in
            self?.web.load(URLRequest(url: GameResource.home))
        })
        present(alert, animated: true)
    }
}
