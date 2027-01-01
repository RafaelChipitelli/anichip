// anichip on the iPhone: a web view with the page in www/, and the requests it cannot make
// itself. Websites refuse a page of another origin, and a page cannot set Referer.
import AVFoundation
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
    for name in ["save", "player", "awake", "tap", "log"] { config.userContentController.add(self, name: name) }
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

// anichip://app/<file> is a file of www/, anichip://app/data is everything in Saved, and
// anichip://app/fetch?u=<address>&h=<headers>&m=<method>&b=<body> is that address, asked for by the app.
class Files: NSObject, WKURLSchemeHandler {
  private var running: [ObjectIdentifier: URLSessionDataTask?] = [:] // main thread only
  private let types = ["html": "text/html", "css": "text/css", "js": "text/javascript", "mjs": "text/javascript", "json": "application/json",
    "svg": "image/svg+xml", "png": "image/png", "ico": "image/x-icon"]

  func webView(_ page: WKWebView, start task: WKURLSchemeTask) {
    let url = task.request.url!
    if url.path == "/data" { return answer(task, url, 200, ["Content-Type": "application/json"], Saved.all()) }
    if url.path != "/fetch" {
      let file = Bundle.main.bundleURL.appendingPathComponent("www" + url.path)
      let data = try? Data(contentsOf: file)
      return answer(task, url, data == nil ? 404 : 200, ["Content-Type": types[file.pathExtension] ?? "text/plain"], data ?? Data())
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
