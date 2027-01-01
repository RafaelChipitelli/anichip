// The iPhone test of anichip: a web view with the page in www/, and the requests it cannot make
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

class PageController: UIViewController, WKScriptMessageHandler {
  override func loadView() {
    let config = WKWebViewConfiguration()
    config.allowsInlineMediaPlayback = true
    config.mediaTypesRequiringUserActionForPlayback = []
    config.setURLSchemeHandler(Files(), forURLScheme: "anichip")
    config.userContentController.add(self, name: "log")
    let page = WKWebView(frame: .zero, configuration: config)
    page.isOpaque = false
    page.backgroundColor = UIColor(red: 0.04, green: 0.04, blue: 0.05, alpha: 1)
    page.isInspectable = true
    view = page
    // The build test starts the app with "-test <show>", and the page then plays it by itself.
    var url = URLComponents(string: "anichip://app/index.html")!
    if let show = UserDefaults.standard.string(forKey: "test") { url.queryItems = [URLQueryItem(name: "test", value: show)] }
    page.load(URLRequest(url: url.url!))
  }

  override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    guard UserDefaults.standard.string(forKey: "test") != nil else { return }
    let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("log.txt")
    let old = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
    try? "\(old)\(message.body)\n".write(to: file, atomically: true, encoding: .utf8)
  }
}

// anichip://app/<file> is a file of www/. anichip://app/fetch?u=<address>&r=<referer>&a=<user agent> is
// that address, asked for by the app.
class Files: NSObject, WKURLSchemeHandler {
  private var running: [ObjectIdentifier: URLSessionDataTask?] = [:] // main thread only
  private let types = ["html": "text/html", "css": "text/css", "js": "text/javascript", "mjs": "text/javascript"]

  func webView(_ page: WKWebView, start task: WKURLSchemeTask) {
    let url = task.request.url!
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
    request.setValue(value("a"), forHTTPHeaderField: "User-Agent")
    if let referer = value("r") { request.setValue(referer, forHTTPHeaderField: "Referer") }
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
