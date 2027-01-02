// anichip on the iPhone: a web view with the page in www/, and the requests it cannot make
// itself. Websites refuse a page of another origin, and a page cannot set Referer.
import AVFoundation
import BackgroundTasks
import CryptoKit
import ImageIO
import SwiftUI
import UIKit
import UserNotifications
import WebKit
import WidgetKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
  var window: UIWindow?

  func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
    // Sound even with the silent switch on, as video apps do.
    try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
    UNUserNotificationCenter.current().delegate = self
    Alerts.register()
    // iOS also starts it only to look for new episodes, which needs no page.
    if app.applicationState != .background { show() }
    return true
  }
  // MyAnimeList opens anichip://mal at the end of the sign-in, and the widget anichip://show/<id> and anichip://play/<id>.
  func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any]) -> Bool {
    guard url.scheme == "anichip", ["mal", "show", "play"].contains(url.host) else { return false }
    show()
    go(to: url)
    return true
  }
  private func go(to url: URL) {
    let page = window?.rootViewController as? PageController
    if url.host == "mal" { page?.signedIn(url) } else { page?.open(show: url.lastPathComponent, playing: url.host == "play") }
  }
  func applicationWillEnterForeground(_ app: UIApplication) { show() }
  private func show() {
    guard window == nil else { return }
    window = UIWindow(frame: UIScreen.main.bounds)
    window?.rootViewController = PageController()
    window?.makeKeyAndVisible()
    #if targetEnvironment(simulator) // iOS asks before it opens an address in an app, and nobody is there to answer
    if let back = UserDefaults.standard.string(forKey: "back").flatMap({ URL(string: $0) }) { go(to: back) }
    #endif
  }

  func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
    [.banner, .list, .sound]
  }
  // A tap on a notification opens the page of its show.
  @MainActor
  func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
    guard let id = response.notification.request.content.userInfo["id"] as? String else { return }
    show()
    (window?.rootViewController as? PageController)?.open(show: id)
  }
}

class PageController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
  private var page: WKWebView!
  private var playing = false
  private var ready = false // the page answers
  private var wanted: (id: String, playing: Bool)? // the show to open once it does
  private var signIn: URL? // and the sign-in to end
  private let finger = UIImpactFeedbackGenerator(style: .medium)

  override func loadView() {
    let config = WKWebViewConfiguration()
    config.allowsInlineMediaPlayback = true
    config.mediaTypesRequiringUserActionForPlayback = []
    config.preferences.javaScriptCanOpenWindowsAutomatically = true // the links to other sites are looked up first
    config.setURLSchemeHandler(Files(), forURLScheme: "anichip")
    for name in ["save", "player", "awake", "tap", "started", "alerts", "check", "mal", "widget", "log"] { config.userContentController.add(self, name: name) }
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
    case "started":
      Web.started()
      ready = true
      if let show = wanted { open(show: show.id, playing: show.playing) }
      if let url = signIn { signedIn(url) }
    case "alerts": Alerts.update()
    case "check": // only in the build test
      guard UserDefaults.standard.string(forKey: "test") != nil else { return }
      Task { @MainActor in
        await Alerts.check()
        note(await Alerts.state())
      }
    case "mal": break // nothing is sent by it: it tells the page that signedIn is called
    case "widget":
      guard let text = message.body as? String else { return }
      Feed.take(text) { [weak self] said in
        guard UserDefaults.standard.string(forKey: "test") != nil else { return }
        self?.note("widget: \(said)")
      }
    case "tap": finger.impactOccurred() // felt by the finger that pulls the page down
    case "save":
      guard let file = message.body as? [String: String], let name = file["name"], let text = file["text"] else { return }
      Saved.write(name, text)
    default:
      guard UserDefaults.standard.string(forKey: "test") != nil else { return }
      note("\(message.body)")
    }
  }

  func open(show id: String, playing: Bool = false) {
    guard ready else { return wanted = (id, playing) }
    wanted = nil
    guard let name = id.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "-"))) else { return }
    page.evaluateJavaScript(playing ? "playShow(decodeURIComponent('\(name)')); 0" : "closePlayer?.(); location.hash = '#/anime/\(name)'; 0")
  }

  func signedIn(_ url: URL) {
    guard ready else { return signIn = url }
    signIn = nil
    guard let address = try? JSONEncoder().encode([url.absoluteString]) else { return }
    page.evaluateJavaScript("signedIn(...\(String(decoding: address, as: UTF8.self))); 0")
  }

  private func note(_ text: String) {
    let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("log.txt")
    let old = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
    try? "\(old)\(text)\n".write(to: file, atomically: true, encoding: .utf8)
  }

  // Other sites open in the browser.
  func webView(_ page: WKWebView, createWebViewWith config: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = action.request.url, url.scheme == "https" { UIApplication.shared.open(url) }
    return nil
  }
  // iOS ends the page when it is short of memory.
  func webViewWebContentProcessDidTerminate(_ page: WKWebView) {
    ready = false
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

// What the widget shows (Widget.swift). The page says which shows (widget.js), and their pictures are got here,
// no bigger than the widget needs: iOS gives it little memory.
enum Feed {
  private static var last = Task<Void, Never> {}
  @MainActor static func take(_ text: String, said: @escaping (String) -> Void) {
    guard let shows = try? JSONDecoder().decode([Show].self, from: Data(text.utf8)) else { return said("not understood") }
    let before = last
    last = Task { @MainActor in
      await before.value
      let changed = await keep(shows)
      WidgetCenter.shared.reloadAllTimelines() // also with the same shows: iOS may have failed to draw it, and then waits an hour
      said("\(Shared.shows.map(\.line)) in the \(Shared.place), \(shows.filter { Shared.picture($0, wide: true) != nil }.count) pictures, \(changed ? "changed" : "the same")")
      #if targetEnvironment(simulator)
      if UserDefaults.standard.string(forKey: "test") == "widget" { draw(shows) }
      #endif
    }
  }
  private static func keep(_ shows: [Show]) async -> Bool {
    let old = Shared.shows
    var changed = old != shows
    for (address, size) in shows.flatMap({ [($0.art, 1100), ($0.cover, 600)] }) where Shared.read(Shared.name(address)) == nil {
      guard let url = URL(string: address), url.scheme == "https", let (data, _) = try? await URLSession.shared.data(from: url), let small = shrink(data, to: size) else { continue }
      if Shared.write(Shared.name(address), small) { changed = true }
    }
    guard changed, let data = try? JSONEncoder().encode(shows) else { return false }
    Shared.write("shows.json", data)
    if old.first != shows.first { Shared.write("since", Data("\(Date().timeIntervalSince1970)".utf8)) }
    let used = Set(shows.flatMap { [$0.art, $0.cover] })
    for address in Set(old.flatMap { [$0.art, $0.cover] }).subtracting(used) { Shared.remove(Shared.name(address)) }
    return true
  }
  private static func shrink(_ data: Data, to size: Int) -> Data? {
    let options = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: size] as CFDictionary
    guard let source = CGImageSourceCreateWithData(data as CFData, nil), let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options) else { return nil }
    return UIImage(cgImage: image).jpegData(compressionQuality: 0.8)
  }
  #if targetEnvironment(simulator)
  // Nobody is there to put the widget on the screen, so the build test takes its picture from here.
  @MainActor private static func draw(_ shows: [Show]) {
    for (i, show) in shows.enumerated() {
      for wide in [false, true] {
        let size = CGSize(width: wide ? 338 : 158, height: 158)
        let view = ZStack { ShowPicture(show: show, wide: wide); ShowText(show: show, wide: wide, index: i, count: shows.count) }.frame(width: size.width, height: size.height).clipShape(RoundedRectangle(cornerRadius: 23))
        let drawing = ImageRenderer(content: view)
        drawing.scale = 3
        let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("widget-\(i)-\(wide ? "medium" : "small").png")
        try? drawing.uiImage?.pngData()?.write(to: file)
      }
    }
  }
  #endif
}

// The notifications of new episodes. The page says which ones to wait for, and when each should be on the site
// (alerts.mjs). Each has a notification set for then, so it comes even if the app never runs again. When iOS
// lets the app run in the background, it looks at the site: what is there is told at once, and what is not is put off.
enum Alerts {
  struct Episode: Codable {
    let id: String, title: String, ep: String
    let aired: Double
    var at: Double
    let url: String?, find: String?, agent: String?
    var key: String { "\(id) \(ep)" }
  }
  private static let task = "io.github.rafaelchipitelli.anichip.episodes"
  private static let file = "alerts.json"
  private static let center = UNUserNotificationCenter.current()
  private static var plan: [Episode] {
    get { (try? JSONDecoder().decode([Episode].self, from: Data(contentsOf: Saved.folder.appendingPathComponent(file)))) ?? [] }
    set { if let data = try? JSONEncoder().encode(newValue) { Saved.write(file, String(decoding: data, as: UTF8.self)) } }
  }
  // The ones found on the site, which are not told again.
  private static var told: [String] {
    get { UserDefaults.standard.stringArray(forKey: "told") ?? [] }
    set { UserDefaults.standard.set(Array(newValue.suffix(100)), forKey: "told") }
  }

  static func register() {
    BGTaskScheduler.shared.register(forTaskWithIdentifier: task, using: .main) { run in
      let work = Task { @MainActor in
        await check()
        run.setTaskCompleted(success: !Task.isCancelled)
      }
      run.expirationHandler = { work.cancel() }
    }
  }
  // Asks iOS to run the app once the next episode is on air. iOS chooses when, from how much the app is used.
  private static func ask() {
    BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: task)
    guard let first = plan.filter({ $0.url != nil && !told.contains($0.key) }).map(\.aired).min() else { return }
    let request = BGAppRefreshTaskRequest(identifier: task)
    request.earliestBeginDate = max(Date(timeIntervalSince1970: first), Date(timeIntervalSinceNow: 15 * 60))
    try? BGTaskScheduler.shared.submit(request)
  }

  // After the page wrote the plan.
  static func update() {
    center.removeAllPendingNotificationRequests()
    let waiting = plan.filter { !told.contains($0.key) && $0.at > Date().timeIntervalSince1970 }
    ask()
    guard !waiting.isEmpty else { return }
    #if targetEnvironment(simulator)
    let options: UNAuthorizationOptions = [.alert, .sound, .provisional] // nobody is there to answer
    #else
    let options: UNAuthorizationOptions = [.alert, .sound]
    #endif
    center.requestAuthorization(options: options) { allowed, _ in
      guard allowed else { return }
      for episode in waiting { set(episode, at: episode.at) }
    }
  }
  private static func set(_ episode: Episode, at: Double?) {
    let content = UNMutableNotificationContent()
    content.title = "New episode released"
    content.body = "\(episode.title), episode \(episode.ep)"
    content.sound = .default
    content.userInfo = ["id": episode.id]
    let wait = at.map { UNTimeIntervalNotificationTrigger(timeInterval: max(1, $0 - Date().timeIntervalSince1970), repeats: false) }
    center.removePendingNotificationRequests(withIdentifiers: [episode.key]) // one shown at once leaves the one set before
    center.add(UNNotificationRequest(identifier: episode.key, content: content, trigger: wait))
  }

  static func check() async {
    for var episode in plan where !told.contains(episode.key) {
      let now = Date().timeIntervalSince1970
      // After its time the notification was shown already.
      guard episode.aired <= now, episode.at > now, let find = episode.find, let url = episode.url.flatMap({ URL(string: $0) }) else { continue }
      var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
      request.setValue(episode.agent, forHTTPHeaderField: "User-Agent")
      guard let (data, response) = try? await URLSession.shared.data(for: request), (response as? HTTPURLResponse)?.statusCode == 200 else { continue }
      if String(decoding: data, as: UTF8.self).range(of: find, options: .regularExpression) != nil {
        set(episode, at: nil)
        told.append(episode.key)
      } else if episode.at < now + 3600 {
        episode.at = now + 3600
        set(episode, at: episode.at)
        plan = plan.map { $0.key == episode.key ? episode : $0 }
      }
    }
    ask()
  }

  static func allowed() async -> Bool? {
    switch await center.notificationSettings().authorizationStatus {
    case .notDetermined: return nil
    case .denied: return false
    default: return true
    }
  }
  static func state() async -> String { // for the build test
    try? await Task.sleep(nanoseconds: 12_000_000_000)
    let shown = await center.deliveredNotifications().map { $0.request.content.body }.sorted()
    let set = await center.pendingNotificationRequests().map { "\($0.content.body) in \(Int(($0.trigger as? UNTimeIntervalNotificationTrigger)?.timeInterval ?? 0))s" }.sorted()
    return "shown: \(shown) set: \(set)"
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
// anichip://app/alerts says if notifications are allowed, anichip://app/update tells of a new version and anichip://app/update/install gets it, and
// anichip://app/fetch?u=<address>&h=<headers>&m=<method>&b=<body> is that address, asked for by the app.
class Files: NSObject, WKURLSchemeHandler {
  private var running: [ObjectIdentifier: URLSessionDataTask?] = [:] // main thread only
  private let types = ["html": "text/html", "css": "text/css", "js": "text/javascript", "mjs": "text/javascript", "json": "application/json",
    "svg": "image/svg+xml", "png": "image/png", "ico": "image/x-icon"]

  func webView(_ page: WKWebView, start task: WKURLSchemeTask) {
    let url = task.request.url!
    if url.path == "/data" { return answer(task, url, 200, ["Content-Type": "application/json"], Saved.all()) }
    if url.path == "/alerts" || url.path.hasPrefix("/update") {
      let id = ObjectIdentifier(task)
      running.updateValue(nil, forKey: id)
      Task { @MainActor in
        var (status, type, data) = (200, "application/json", Data())
        do {
          if url.path == "/update/install" { try await Web.install() }
          let about: [String: Any] = url.path == "/alerts" ? ["allowed": await Alerts.allowed() ?? NSNull()] : await Web.check()
          data = try JSONSerialization.data(withJSONObject: about)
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
        for name in ["Retry-After", "Content-Range", "Last-Modified"] { headers[name] = http.value(forHTTPHeaderField: name) }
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
