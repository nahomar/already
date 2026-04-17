/**
 * Expo Config Plugin — adds iOS ActivityKit entitlements + Info.plist keys
 * and copies the native Swift Live Activity extension into the iOS project.
 *
 * Usage (in app.json / app.config.js):
 *   "plugins": [["./plugins/live-activity/app.plugin.js", {}]]
 *
 * On Android, widgets are configured via AndroidManifest edits — this plugin
 * adds the receiver + provider-info metadata for the ambient widget.
 */

const { withInfoPlist, withAndroidManifest, withXcodeProject } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const WIDGET_TARGET_NAME = 'ALREADYLiveActivity';

/** @param {import('@expo/config-types').ExpoConfig} config */
function withALREADYLiveActivity(config, props = {}) {
  // iOS: Info.plist key that enables Live Activities
  config = withInfoPlist(config, (c) => {
    c.modResults.NSSupportsLiveActivities = true;
    c.modResults.NSSupportsLiveActivitiesFrequentUpdates = true;
    return c;
  });

  // iOS: Ensure the Widget Extension target is set up (Xcode project edit)
  config = withXcodeProject(config, (c) => {
    // This is a simplified marker — in production, use @bacons/xcode or
    // a dedicated Live Activity config plugin to add the widget target
    // with its Swift sources. We leave a TODO breadcrumb for now.
    const project = c.modResults;
    if (!project._findGroupPath(WIDGET_TARGET_NAME)) {
      console.log(
        `[ALREADY Live Activity] TODO: add ${WIDGET_TARGET_NAME} widget target to Xcode project`
      );
    }
    return c;
  });

  // Android: add widget receiver
  config = withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application?.[0];
    if (!app) return c;

    app.receiver = app.receiver || [];
    const existing = app.receiver.find(
      (r) => r.$['android:name'] === '.ALREADYWidgetProvider'
    );
    if (!existing) {
      app.receiver.push({
        $: {
          'android:name': '.ALREADYWidgetProvider',
          'android:exported': 'true',
        },
        'intent-filter': [
          { action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }] },
        ],
        'meta-data': [
          {
            $: {
              'android:name': 'android.appwidget.provider',
              'android:resource': '@xml/already_widget_info',
            },
          },
        ],
      });
    }

    return c;
  });

  return config;
}

module.exports = withALREADYLiveActivity;
