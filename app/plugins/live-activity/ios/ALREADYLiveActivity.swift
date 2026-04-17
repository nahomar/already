//
//  ALREADYLiveActivity.swift
//
//  iOS 16.2+ ActivityKit widget for ALREADY.
//  Renders the Dynamic Island + lock-screen Live Activity with:
//    - Compact: gradient "A" logo + pending-action count
//    - Expanded: next action title + approve/dismiss buttons
//    - Minimal: indigo dot showing ALREADY is active
//
//  This file lives in the Live Activity widget target (not the main app).
//  The Expo config plugin copies it into the generated Xcode project.
//

import ActivityKit
import WidgetKit
import SwiftUI

struct ALREADYAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var nextActionIcon: String
        var nextActionTitle: String
        var nextActionTimeRemaining: String?
        var pendingApprovals: Int
        var currentMode: String              // "focus" | "wind_down" | "at_work" | "at_home" | "traveling" | "idle"
        var isListening: Bool
        var screenTimeSavedMinutes: Int
    }
}

@available(iOS 16.2, *)
struct ALREADYLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: ALREADYAttributes.self) { context in
            // Lock-screen banner view
            HStack(spacing: 12) {
                ALogoView()
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Text(context.state.nextActionIcon).font(.title3)
                        Text(context.state.nextActionTitle)
                            .font(.subheadline).fontWeight(.semibold)
                            .foregroundColor(.white)
                            .lineLimit(1)
                    }
                    if let t = context.state.nextActionTimeRemaining {
                        Text(t).font(.caption).foregroundColor(.white.opacity(0.5))
                    }
                }
                Spacer()
                if context.state.pendingApprovals > 0 {
                    Badge(count: context.state.pendingApprovals)
                }
            }
            .padding()
            .background(Color.black)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    ALogoView()
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if context.state.pendingApprovals > 0 {
                        Badge(count: context.state.pendingApprovals)
                    } else {
                        Text("\(context.state.screenTimeSavedMinutes)m")
                            .font(.caption.bold())
                            .foregroundColor(.white.opacity(0.6))
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 6) {
                            Text(context.state.nextActionIcon)
                            Text(context.state.nextActionTitle)
                                .font(.subheadline.weight(.medium))
                                .foregroundColor(.white)
                        }
                        if let t = context.state.nextActionTimeRemaining {
                            Text(t).font(.caption2).foregroundColor(.white.opacity(0.4))
                        }
                    }
                    .padding(.top, 4)
                }
            } compactLeading: {
                ALogoView(size: 18)
            } compactTrailing: {
                if context.state.pendingApprovals > 0 {
                    Text("\(context.state.pendingApprovals)")
                        .font(.caption.bold())
                        .foregroundColor(.orange)
                } else if context.state.isListening {
                    Circle().fill(Color.green).frame(width: 6, height: 6)
                } else {
                    Text(context.state.nextActionIcon).font(.caption)
                }
            } minimal: {
                Circle()
                    .fill(LinearGradient(
                        colors: [Color(red: 0.39, green: 0.40, blue: 0.95),
                                 Color(red: 0.66, green: 0.33, blue: 0.97)],
                        startPoint: .topLeading, endPoint: .bottomTrailing
                    ))
                    .frame(width: 14, height: 14)
            }
        }
    }
}

private struct ALogoView: View {
    var size: CGFloat = 24
    var body: some View {
        Text("A")
            .font(.system(size: size * 0.55, weight: .heavy))
            .foregroundColor(.white)
            .frame(width: size, height: size)
            .background(
                LinearGradient(
                    colors: [Color(red: 0.39, green: 0.40, blue: 0.95),
                             Color(red: 0.66, green: 0.33, blue: 0.97)],
                    startPoint: .topLeading, endPoint: .bottomTrailing
                )
            )
            .clipShape(RoundedRectangle(cornerRadius: size * 0.28))
    }
}

private struct Badge: View {
    let count: Int
    var body: some View {
        Text("\(count)")
            .font(.caption.bold())
            .foregroundColor(.orange)
            .padding(.horizontal, 8).padding(.vertical, 4)
            .background(Color.orange.opacity(0.18))
            .clipShape(Capsule())
    }
}
