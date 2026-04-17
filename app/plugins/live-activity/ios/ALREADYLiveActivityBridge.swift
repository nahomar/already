//
//  ALREADYLiveActivityBridge.swift
//
//  RCT bridge so JS code can start / update / end the Live Activity.
//  This file belongs in the main app target (not the widget extension).
//

import ActivityKit
import Foundation
import React

@objc(ALREADYLiveActivityBridge)
class ALREADYLiveActivityBridge: NSObject {
    private var currentActivity: Activity<ALREADYAttributes>?

    @objc(start:resolver:rejecter:)
    func start(state: NSDictionary,
               resolver resolve: @escaping RCTPromiseResolveBlock,
               rejecter reject: @escaping RCTPromiseRejectBlock) {

        guard #available(iOS 16.2, *) else {
            reject("UNSUPPORTED", "Live Activities require iOS 16.2+", nil)
            return
        }

        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            reject("NOT_AUTHORIZED", "Live Activities disabled in Settings", nil)
            return
        }

        let contentState = ALREADYAttributes.ContentState(
            nextActionIcon: state["nextActionIcon"] as? String ?? "✨",
            nextActionTitle: state["nextActionTitle"] as? String ?? "Watching",
            nextActionTimeRemaining: state["nextActionTimeRemaining"] as? String,
            pendingApprovals: state["pendingApprovals"] as? Int ?? 0,
            currentMode: state["currentMode"] as? String ?? "idle",
            isListening: state["isListening"] as? Bool ?? false,
            screenTimeSavedMinutes: state["screenTimeSavedMinutes"] as? Int ?? 0
        )

        do {
            let activity = try Activity<ALREADYAttributes>.request(
                attributes: ALREADYAttributes(),
                contentState: contentState,
                pushType: nil
            )
            self.currentActivity = activity
            resolve(["activityId": activity.id])
        } catch {
            reject("START_FAILED", error.localizedDescription, error)
        }
    }

    @objc(update:resolver:rejecter:)
    func update(state: NSDictionary,
                resolver resolve: @escaping RCTPromiseResolveBlock,
                rejecter reject: @escaping RCTPromiseRejectBlock) {
        Task {
            guard let activity = self.currentActivity else {
                reject("NO_ACTIVITY", "No active Live Activity", nil)
                return
            }
            let newState = ALREADYAttributes.ContentState(
                nextActionIcon: state["nextActionIcon"] as? String ?? activity.contentState.nextActionIcon,
                nextActionTitle: state["nextActionTitle"] as? String ?? activity.contentState.nextActionTitle,
                nextActionTimeRemaining: state["nextActionTimeRemaining"] as? String,
                pendingApprovals: state["pendingApprovals"] as? Int ?? activity.contentState.pendingApprovals,
                currentMode: state["currentMode"] as? String ?? activity.contentState.currentMode,
                isListening: state["isListening"] as? Bool ?? activity.contentState.isListening,
                screenTimeSavedMinutes: state["screenTimeSavedMinutes"] as? Int ?? activity.contentState.screenTimeSavedMinutes
            )
            await activity.update(using: newState)
            resolve(nil)
        }
    }

    @objc(end:rejecter:)
    func end(resolver resolve: @escaping RCTPromiseResolveBlock,
             rejecter reject: @escaping RCTPromiseRejectBlock) {
        Task {
            guard let activity = self.currentActivity else {
                resolve(nil)
                return
            }
            await activity.end(dismissalPolicy: .immediate)
            self.currentActivity = nil
            resolve(nil)
        }
    }

    @objc
    static func requiresMainQueueSetup() -> Bool { true }
}
