// anichip on the iPhone: a web view with the page in www/, and the requests it cannot make
// itself. Websites refuse a page of another origin, and a page cannot set Referer.
import AVFoundation
import CryptoKit
import UIKit
import WebKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  var window: UIWindow?

  func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
    // Sound even with the silent switch on, as video apps do.
    try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
    window = UIWindow(frame: UIScreen.main.bounds)
    window?.rootViewController = PageController()
    window?.makeKeyAndVisible()
    return true
  }
}

class PageController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
  private var page: WKWebView!
  private var playing = false
  private let finger = UIImpactFeedbackGenerator(style: .medium)

  override func loadView() {
    let config = WKWebViewConfiguration()
    config.allowsInlineMediaPlayback = true
    config.mediaTypesRequiringUserActionForPlayback = []
    config.preferences.javaScriptCanOpenWindowsAutomatically = true // the links to other sites are looked up first
    config.setURLSchemeHandler(Files(), forURLScheme: "anichip")
    for name in ["save", "player", "awake", "tap", "started", "log"] { config.userContentController.add(self, name: name) }
    page = WKWebView(frame: .zero, configuration: config)
    page.isOpaque = false
    page.backgroundColor = UIColor(red: 0.043, green: 0.043, blue: 0.047, alpha: 1)
    page.scrollView.contentInsetAdjustmentBehavior = .never // the page leaves the room itself
    page.scrollView.alwaysBounceVertical = true // a short page can be pulled down too
    page.allowsBackForwardNavigationGestures = true
    page.allowsLinkPreview = false // holding a show opens the menu of the page
    page.navigationDelegate = self
    page.uiDelegate = self
    page.isInspectable = true
    view = page
    Web.open()
    Web.failed = { [weak self] in
      self?.setPlaying(false)
      self?.page.reload()
    }
    // The build test starts the app with "-test <address of a video>", see phone.js.
    var url = URLComponents(string: "anichip://app/index.html")!
    if let test = UserDefaults.standard.string(forKey: "test") { url.queryItems = [URLQueryItem(name: "test", value: test)] }
    page.load(URLRequest(url: url.url!))
  }

  override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
  override var prefersStatusBarHidden: Bool { playing }
  override var prefersHomeIndicatorAutoHidden: Bool { playing }
  override var supportedInterfaceOrientations: UIInterfaceOrientationMask { playing ? .landscape : .portrait }

  // The player takes the whole screen on its side, even with the rotation locked.
  private func setPlaying(_ on: Bool) {
    playing = on
    page.allowsBackForwardNavigationGestures = !on
    if !on { UIApplication.shared.isIdleTimerDisabled = false }
    setNeedsStatusBarAppearanceUpdate()
    setNeedsUpdateOfHomeIndicatorAutoHidden()
    setNeedsUpdateOfSupportedInterfaceOrientations()
    view.window?.windowScene?.requestGeometryUpdate(.iOS(interfaceOrientations: on ? .landscapeRight : .portrait))
  }

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    switch message.name {
    case "player": setPlaying(message.body as? Bool ?? false)
    case "awake": UIApplication.shared.isIdleTimerDisabled = message.body as? Bool ?? false // only while it plays
    case "started": Web.started()
    case "tap": finger.impactOccurred() // felt by the finger that pulls the page down
    case "save":
      guard let file = message.body as? [String: String], let name = file["name"], let text = file["text"] else { return }
      Saved.write(name, text)
    default:
      guard UserDefaults.standard.string(forKey: "test") != nil else { return }
      let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("log.txt")
      let old = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
      try? "\(old)\(message.body)\n".write(to: file, atomically: true, encoding: .utf8)
    }
  }

  // Other sites open in the browser.
  func webView(_ page: WKWebView, createWebViewWith config: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = action.request.url, url.scheme == "https" { UIApplication.shared.open(url) }
    return nil
  }
  // iOS ends the page when it is short of memory.
  func webViewWebContentProcessDidTerminate(_ page: WKWebView) {
    setPlaying(false)
    page.reload()
  }
}

// What the page keeps: the history, the favorites and copies of the lists. They stay when a new
// version is installed over this one.
enum Saved {
  static let folder: URL = {
    let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("anichip")
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    return folder
  }()
  static func write(_ name: String, _ text: String) {
    guard name.range(of: #"^[\w-]+\.json$"#, options: .regularExpression) != nil else { return }
    try? text.write(to: folder.appendingPathComponent(name), atomically: true, encoding: .utf8)
  }
  static func all() -> Data {
    var files: [String: String] = [:]
    for name in (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? [] {
      files[name] = try? String(contentsOf: folder.appendingPathComponent(name), encoding: .utf8)
    }
    return (try? JSONSerialization.data(withJSONObject: files)) ?? Data("{}".utf8)
  }
}

// The pages, which are most of anichip. The ones in the app are replaced by newer ones from the releases on
// GitHub, signed with the same key as the updates of the PC (update.mjs), so the cable is needed only when
// this file changes: the pages say which AnichipShell they need. Ones that do not start are taken out again.
enum Web {
  private static let info = Bundle.main.infoDictionary!
  private static let own = info["CFBundleShortVersionString"] as! String
  private static let shell = info["AnichipShell"] as! Int
  private static let folder = Saved.folder.deletingLastPathComponent().appendingPathComponent("web")
  private static let notes = UserDefaults.standard // tries: starts that were not finished; refused: the version taken out
  private(set) static var version = own
  private(set) static var root = Bundle.main.bundleURL.appendingPathComponent("www")
  static var failed: () -> Void = {}

  #if targetEnvironment(simulator) // the build test has updates and a key of its own
  private static let source = URL(string: notes.string(forKey: "updates") ?? "https://localhost")!
  private static let key = Data(base64Encoded: notes.string(forKey: "key") ?? "")!
  #else
  private static let source = URL(string: "https://github.com/RafaelChipitelli/anichip/releases/latest/download")!
  private static let key = Data(base64Encoded: "6fRASEcz4Uy07losBx/xRxx1CPLgArhyk9dfRGx6x48=")!
  #endif

  struct Problem: LocalizedError { let errorDescription: String? }
  private struct Update: Decodable {
    struct Pages: Decodable { let sha256: String, shell: Int, signature: String }
    let version: String, web: Pages?
  }

  private static func newer(_ a: String, _ b: String) -> Bool { a.compare(b, options: .numeric) == .orderedDescending }

  // When the app opens, and after an update.
  static func open() {
    guard let got = try? String(contentsOf: folder.appendingPathComponent("version"), encoding: .utf8) else { return }
    if !newer(got, own) { return goBack() } // the app was installed again since
    if notes.integer(forKey: "tries") >= 2 {
      notes.set(got, forKey: "refused")
      return goBack()
    }
    notes.set(notes.integer(forKey: "tries") + 1, forKey: "tries")
    (version, root) = (got, folder)
    DispatchQueue.main.asyncAfter(deadline: .now() + 20) {
      guard version == got, notes.integer(forKey: "tries") > 0, UIApplication.shared.applicationState == .active else { return }
      notes.set(got, forKey: "refused")
      goBack()
      failed()
    }
  }
  static func started() { notes.set(0, forKey: "tries") }
  private static func goBack() {
    (version, root) = (own, Bundle.main.bundleURL.appendingPathComponent("www"))
    notes.set(0, forKey: "tries")
    try? FileManager.default.removeItem(at: folder)
  }

  private static func get(_ name: String) async throws -> Data {
    let request = URLRequest(url: source.appendingPathComponent(name), cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
    let (data, response) = try await URLSession.shared.data(for: request)
    if let http = response as? HTTPURLResponse, http.statusCode != 200 { throw Problem(errorDescription: "Could not get the update (\(http.statusCode)).") }
    return data
  }
  // The newest version when it is not this one, and whether it has to be installed from the PC.
  private static func latest() async throws -> (Update, cable: Bool)? {
    let update = try JSONDecoder().decode(Update.self, from: await get("update.json"))
    guard let pages = update.web, newer(update.version, version), update.version != notes.string(forKey: "refused") else { return nil }
    let signed = Data("iphone \(update.version) \(pages.shell) \(pages.sha256)".utf8)
    guard let signature = Data(base64Encoded: pages.signature),
      try Curve25519.Signing.PublicKey(rawRepresentation: key).isValidSignature(signature, for: signed)
    else { throw Problem(errorDescription: "The update is not signed by anichip.") }
    return (update, pages.shell > shell)
  }
  static func check() async -> [String: Any] {
    guard let (update, cable) = try? await latest() else { return ["current": version] }
    return ["current": version, "version": update.version, "cable": cable]
  }
  static func install() async throws {
    guard let (update, cable) = try await latest(), !cable else { return }
    let data = try await get("anichip-iphone.json")
    guard SHA256.hash(data: data).map({ String(format: "%02x", $0) }).joined() == update.web!.sha256 else {
      throw Problem(errorDescription: "The update did not download correctly.")
    }
    // All of it is written aside first, so that half an update is never used.
    let files = FileManager.default
    let new = folder.appendingPathExtension("new")
    try? files.removeItem(at: new)
    for (name, text) in try JSONDecoder().decode([String: Data].self, from: data) {
      let file = new.appendingPathComponent(name)
      guard !name.contains("..") else { continue }
      try files.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
      try text.write(to: file)
    }
    try Data(update.version.utf8).write(to: new.appendingPathComponent("version"))
    try? files.removeItem(at: folder)
    try files.moveItem(at: new, to: folder)
    notes.set(0, forKey: "tries")
    await MainActor.run { open() }
  }
}

// anichip://app/<file> is a file of the pages, anichip://app/data is everything in Saved,
// anichip://app/update tells of a new version and anichip://app/update/install gets it, and
// anichip://app/fetch?u=<address>&h=<headers>&m=<method>&b=<body> is that address, asked for by the app.
class Files: NSObject, WKURLSchemeHandler {
  private var running: [ObjectIdentifier: URLSessionDataTask?] = [:] // main thread only
  private let types = ["html": "text/html", "css": "text/css", "js": "text/javascript", "mjs": "text/javascript", "json": "application/json",
    "svg": "image/svg+xml", "png": "image/png", "ico": "image/x-icon"]

  func webView(_ page: WKWebView, start task: WKURLSchemeTask) {
    let url = task.request.url!
    if url.path == "/data" { return answer(task, url, 200, ["Content-Type": "application/json"], Saved.all()) }
    if url.path.hasPrefix("/update") {
      let id = ObjectIdentifier(task)
      running.updateValue(nil, forKey: id)
      Task { @MainActor in
        var (status, type, data) = (200, "application/json", Data())
        do {
          if url.path == "/update/install" { try await Web.install() }
          data = try JSONSerialization.data(withJSONObject: await Web.check())
        } catch {
          (status, type, data) = (502, "text/plain", Data(error.localizedDescription.utf8))
        }
        guard self.running.removeValue(forKey: id) != nil else { return }
        self.answer(task, url, status, ["Content-Type": type], data)
      }
      return
    }
    if url.path != "/fetch" {
      let file = Web.root.appendingPathComponent(url.path)
      let data = try? Data(contentsOf: file)
      return answer(task, url, data == nil ? 404 : 200, ["Content-Type": types[file.pathExtension] ?? "text/plain", "Cache-Control": "no-store"], data ?? Data())
    }
    let asked = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
    let value = { (name: String) in asked.first { $0.name == name }?.value }
    guard let target = value("u").flatMap({ URL(string: $0) }), target.scheme == "https" else {
      return answer(task, url, 400, [:], Data("Not an https address.".utf8))
    }
    var request = URLRequest(url: target)
    request.httpMethod = value("m") ?? "GET"
    request.httpBody = value("b").map { Data($0.utf8) }
    let headers = value("h").flatMap { try? JSONDecoder().decode([String: String].self, from: Data($0.utf8)) } ?? [:]
    for (name, text) in headers { request.setValue(text, forHTTPHeaderField: name) }
    if let range = task.request.value(forHTTPHeaderField: "Range") { request.setValue(range, forHTTPHeaderField: "Range") }
    let id = ObjectIdentifier(task)
    let work = URLSession.shared.dataTask(with: request) { data, response, error in
      DispatchQueue.main.async {
        // The page may have given up on it, and answering then is an error.
        guard self.running.removeValue(forKey: id) != nil else { return }
        guard let http = response as? HTTPURLResponse, let data else {
          return task.didFailWithError(error ?? URLError(.badServerResponse))
        }
        var headers = ["Content-Type": http.value(forHTTPHeaderField: "Content-Type") ?? "application/octet-stream"]
        headers["X-Url"] = http.url?.absoluteString // where it ended up, see boot.js
        for name in ["Retry-After", "Content-Range"] { headers[name] = http.value(forHTTPHeaderField: name) }
        self.answer(task, url, http.statusCode, headers, data)
      }
    }
    running[id] = work
    work.resume()
  }

  func webView(_ page: WKWebView, stop task: WKURLSchemeTask) {
    running.removeValue(forKey: ObjectIdentifier(task))??.cancel()
  }

  private func answer(_ task: WKURLSchemeTask, _ url: URL, _ status: Int, _ headers: [String: String], _ data: Data) {
    var all = headers
    all["Content-Length"] = String(data.count)
    task.didReceive(HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: all)!)
    task.didReceive(data)
    task.didFinish()
  }
}
