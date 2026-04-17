# ALREADY Live Activity / Widget Plugin

Expo config plugin that adds the **iOS Live Activity + Dynamic Island** and
**Android home-screen widget** native modules to the ALREADY app build.

## What this plugin provides

### iOS
- `NSSupportsLiveActivities = true` in Info.plist
- `ALREADYLiveActivity` widget extension (SwiftUI + ActivityKit)
- `ALREADYLiveActivityBridge` Swift + Objective-C RCT module
- Dynamic Island support (compact leading/trailing/minimal + expanded)

### Android
- `ALREADYWidgetProvider` registered in AndroidManifest
- Home-screen widget layout (`already_widget.xml` — to be created in `res/layout/`)
- Widget info metadata (`already_widget_info.xml` — to be created in `res/xml/`)

## Installation

In `app.json` or `app.config.js`:

```jsonc
{
  "expo": {
    "plugins": [
      ["./plugins/live-activity/app.plugin.js", {}]
    ]
  }
}
```

Then run:

```bash
npx expo prebuild --clean
npx expo run:ios  # or run:android
```

## How the JS side uses it

```ts
import { liveActivity } from './src/services/liveActivity';

await liveActivity.start({
  nextAction: { icon: '⏰', title: 'Alarm set 5:45 AM' },
  pendingApprovals: 0,
  currentMode: 'idle',
  isListening: true,
  screenTimeSavedMinutes: 47,
});

// Later...
await liveActivity.update({ pendingApprovals: 3 });

// When done:
await liveActivity.end();
```

## Current gaps (you need to create these)

1. **iOS widget target in Xcode** — Run `npx expo prebuild`, then in Xcode
   add a new target: *File → New → Target → Widget Extension*. Name it
   `ALREADYLiveActivity`. Copy `ALREADYLiveActivity.swift` into that target.
2. **Android widget layout** — Create `android/app/src/main/res/layout/already_widget.xml`
   with a TextView for icon + title + badge. Template in the parent README.
3. **Android widget info XML** — Create `android/app/src/main/res/xml/already_widget_info.xml`:

   ```xml
   <appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
     android:minWidth="180dp" android:minHeight="40dp"
     android:updatePeriodMillis="0"
     android:previewImage="@drawable/widget_preview"
     android:initialLayout="@layout/already_widget"
     android:resizeMode="horizontal"
     android:widgetCategory="home_screen" />
   ```
