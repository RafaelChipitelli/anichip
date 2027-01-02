// The widget: the shows to continue, one at a time, as on top of the app. iOS draws all of them ahead and
// changes them at their times, so nothing runs in between. Apple asks for five minutes at least for each.
import SwiftUI
import WidgetKit

struct Turn: TimelineEntry {
  let date: Date, show: Show?, index: Int, count: Int
}
struct Turns: TimelineProvider {
  private static let each = 5.0 * 60, hour = 12
  func placeholder(in context: Context) -> Turn { Turn(date: .now, show: nil, index: 0, count: 0) }
  func getSnapshot(in context: Context, completion: @escaping (Turn) -> Void) {
    let shows = Shared.shows
    completion(Turn(date: .now, show: shows.first, index: 0, count: shows.count))
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<Turn>) -> Void) {
    let shows = Shared.shows
    guard !shows.isEmpty else { return completion(Timeline(entries: [Turn(date: .now, show: nil, index: 0, count: 0)], policy: .after(.now + 3600))) }
    // After something was watched it starts again from it, and goes on from hour to hour.
    let start = (Shared.read("since").flatMap { Double(String(decoding: $0, as: UTF8.self)) }).map(Date.init(timeIntervalSince1970:)) ?? .now
    let gone = max(0, Int(Date.now.timeIntervalSince(start) / Self.each))
    completion(Timeline(entries: (0..<(shows.count == 1 ? 1 : Self.hour)).map { i in
      let index = (gone + i) % shows.count
      return Turn(date: i == 0 ? .now : start + Double(gone + i) * Self.each, show: shows[index], index: index, count: shows.count)
    }, policy: shows.count == 1 ? .never : .atEnd))
  }
}
struct TurnView: View {
  @Environment(\.widgetFamily) private var family
  let turn: Turn
  var body: some View {
    let wide = family != .systemSmall
    Group {
      if let show = turn.show {
        ShowText(show: show, wide: wide, index: turn.index, count: turn.count).id(show.id).transition(.opacity)
          .widgetURL(URL(string: "anichip://show/\(show.id)"))
      } else {
        VStack(spacing: 4) {
          Text("Nothing to continue").font(.system(size: 14, weight: .semibold)).foregroundStyle(.white)
          Text("Open anichip to fill this in").font(.system(size: 12)).foregroundStyle(.white.opacity(0.7))
        }
        .multilineTextAlignment(.center).padding(12)
      }
    }
    .containerBackground(for: .widget) {
      if let show = turn.show { ShowPicture(show: show, wide: wide).id(show.id).transition(.opacity) } else { Color(red: 0.08, green: 0.08, blue: 0.086) }
    }
  }
}
@main
struct ContinueWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "continue", provider: Turns()) { TurnView(turn: $0) }
      .configurationDisplayName("Continue watching")
      .description("Your shows, one after the other.")
      .supportedFamilies([.systemSmall, .systemMedium])
      .contentMarginsDisabled()
  }
}
