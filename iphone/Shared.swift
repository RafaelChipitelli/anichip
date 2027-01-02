// What the app and its widget have in common: the shows to continue, where they are kept, and how one looks.
import SwiftUI
import UIKit
import WidgetKit

struct Show: Codable, Hashable {
  let id: String, title: String, line: String // "Episode 6 · 14m left"
  let part: Double // of the episode, 0 before it is started
  let art: String, cover: String // addresses of the pictures
}

// iOS keeps the files of the app and of the widget apart. They meet in the folder of an app group, or, when the
// signature of the app has no group, in the keychain. Who installs the app signs it again and may change the
// names of both, so they are read from the profile that comes inside the app.
enum Shared {
  private static let group = "group.io.github.rafaelchipitelli.anichip"
  private static let profile: [String: Any] = {
    guard let file = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"), let data = try? Data(contentsOf: file),
      let from = data.range(of: Data("<?xml".utf8)), let to = data.range(of: Data("</plist>".utf8)), from.lowerBound < to.upperBound,
      let all = try? PropertyListSerialization.propertyList(from: data[from.lowerBound..<to.upperBound], format: nil) as? [String: Any]
    else { return [:] }
    return all["Entitlements"] as? [String: Any] ?? [:]
  }()
  private static let folder: URL? = {
    let groups = (profile["com.apple.security.application-groups"] as? [String] ?? []).sorted { ($0.contains("anichip") ? 0 : 1, $0) < ($1.contains("anichip") ? 0 : 1, $1) }
    for name in groups + [group] {
      guard let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: name) else { continue }
      let folder = root.appendingPathComponent("widget")
      if (try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)) != nil { return folder }
    }
    return nil
  }()
  private static func item(_ name: String) -> [CFString: Any] {
    let team = (profile["com.apple.developer.team-identifier"] as? String).map { "\($0).anichip" }
    var query: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "anichip widget", kSecAttrAccount: name]
    if let team { query[kSecAttrAccessGroup] = team }
    return query
  }
  static var place: String { folder != nil ? "group" : "keychain" }

  static func read(_ name: String) -> Data? {
    if let folder { return try? Data(contentsOf: folder.appendingPathComponent(name)) }
    var found: AnyObject?
    SecItemCopyMatching(item(name).merging([kSecReturnData: true]) { $1 } as CFDictionary, &found)
    return found as? Data
  }
  @discardableResult
  static func write(_ name: String, _ data: Data) -> Bool {
    if let folder { return (try? data.write(to: folder.appendingPathComponent(name), options: .atomic)) != nil }
    SecItemDelete(item(name) as CFDictionary)
    return SecItemAdd(item(name).merging([kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlock]) { $1 } as CFDictionary, nil) == errSecSuccess
  }
  static func remove(_ name: String) {
    if let folder { try? FileManager.default.removeItem(at: folder.appendingPathComponent(name)) } else { SecItemDelete(item(name) as CFDictionary) }
  }
  static var shows: [Show] { read("shows.json").flatMap { try? JSONDecoder().decode([Show].self, from: $0) } ?? [] }
  static func picture(_ show: Show, wide: Bool) -> UIImage? {
    (read(name(wide ? show.art : show.cover)) ?? read(name(show.cover))).flatMap { UIImage(data: $0) }
  }
  // The name of the copy of a picture.
  static func name(_ address: String) -> String {
    String(address.utf8.reduce(UInt64(5381)) { ($0 &* 33) ^ UInt64($1) }, radix: 36) + ".jpg"
  }
}

// One show, as on top of the app: its picture, and over it where it stopped.
struct ShowText: View {
  let show: Show, wide: Bool, index: Int, count: Int
  var body: some View {
    HStack(alignment: .bottom, spacing: 12) {
      VStack(alignment: .leading, spacing: 0) {
        if count > 1 {
          HStack(spacing: 4) {
            ForEach(0..<count, id: \.self) { i in Capsule().fill(.white.opacity(i == index ? 1 : 0.45)).frame(width: i == index ? 14 : 5, height: 5) }
          }
        }
        Spacer(minLength: 0)
        Text(show.title).font(.system(size: wide ? 17 : 14, weight: .semibold)).lineLimit(wide ? 1 : 2).foregroundStyle(.white)
        Text(show.line).font(.system(size: wide ? 13 : 12)).lineLimit(1).foregroundStyle(.white.opacity(0.85)).padding(.top, 2)
        if show.part > 0 {
          Capsule().fill(.white.opacity(0.35)).frame(height: 3)
            .overlay(alignment: .leading) { GeometryReader { bar in Capsule().fill(.white).frame(width: max(3, bar.size.width * show.part)) } }
            .padding(.top, 8)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      if wide {
        Link(destination: URL(string: "anichip://play/\(show.id)")!) {
          Image(systemName: "play.fill").font(.system(size: 17)).foregroundStyle(.black).frame(width: 42, height: 42).background(.white, in: Circle())
        }
      }
    }
    .padding(15)
    .shadow(color: .black.opacity(0.35), radius: 3)
  }
}
struct ShowPicture: View {
  let show: Show, wide: Bool
  var body: some View {
    ZStack {
      Color(red: 0.08, green: 0.08, blue: 0.086)
      if let picture = Shared.picture(show, wide: wide) {
        // The faces are nearer to the top.
        GeometryReader { box in
          let scale = max(box.size.width / picture.size.width, box.size.height / picture.size.height)
          full(Image(uiImage: picture).resizable())
            .frame(width: picture.size.width * scale, height: picture.size.height * scale)
            .offset(x: (box.size.width - picture.size.width * scale) / 2, y: (box.size.height - picture.size.height * scale) / 4)
        }
      }
      LinearGradient(stops: [.init(color: .black.opacity(0.35), location: 0), .init(color: .clear, location: 0.3), .init(color: .black.opacity(0.85), location: 1)], startPoint: .top, endPoint: .bottom)
    }
    .clipped()
  }
  // In its own colours when the person gave one colour to the whole screen.
  @ViewBuilder private func full(_ image: Image) -> some View {
    if #available(iOS 18, *) { image.widgetAccentedRenderingMode(.fullColor) } else { image }
  }
}
