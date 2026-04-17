# ALREADY — Install on your iPhone

Three ways to run the app on your phone, from fastest to fullest.

## TL;DR

| Path | Time | Works right now? | Voice works? | Wake word? |
|---|---|---|---|---|
| **A. Expo Go (instant preview)** | 2 min | ✅ Yes | ❌ No STT | ❌ No |
| **B. Full native build** | 1-2 hours first time | After Xcode install | ✅ Full | With Porcupine setup |
| **C. TestFlight (eventual)** | After App Store approval | No | ✅ Full | ✅ Full |

For seeing the demo + UI on your phone tonight: **A**.
For actually talking to it like Jarvis: **B**.

---

## Path A — Expo Go (works in 2 minutes)

You'll get the full UI — onboarding, the Jarvis breathing orb, the 16-signal cascade, Settings, Actions, Focus (ADHD), Family (Caregiver). What you WON'T get: real microphone STT, because Expo Go can't load the `@react-native-voice/voice` native module.

But you can tap the orb to trigger the scripted conversation animation — perfect for demos.

### Steps

1. **On your iPhone:** App Store → install **Expo Go** (free)
2. **On your Mac terminal:**
   ```bash
   cd /Users/nahom/already/app
   npx expo start --tunnel
   ```
3. A QR code shows up in the terminal. On your iPhone, open the Camera app → point at the QR → tap the notification that appears
4. Expo Go opens and loads ALREADY over your local network (or the tunnel if you're on a different network than your Mac)
5. Takes ~60 sec to bundle on first load; subsequent reloads are instant

### What works in Expo Go

- Onboarding (3-tap flow)
- Jarvis splash + breathing orb
- Tap-to-start conversation demo (16 signals cascading)
- Dashboard tab (the signal feed)
- Actions tab (hits the live Railway server — shows real actions)
- Focus tab (ADHD mode with micro-steps)
- Family tab (caregiver dashboard)
- Settings tab (trust zones, toggles)

### What DOESN'T work in Expo Go

- Real microphone input (wake word, STT)
- Porcupine wake word
- Sensors beyond basic accelerometer
- Background fetch
- Live Activities / Dynamic Island
- Home screen widget

For those you need Path B.

---

## Path B — Full native build

This gives you the real Jarvis experience: microphone, wake word, background processing, Live Activity. Trade-off: needs Xcode (~15 GB download) + Apple ID for signing.

### Prerequisites (one time)

1. **Install Xcode** — Mac App Store → search "Xcode" → install (~15 GB, takes 30-60 min depending on connection)
2. **Accept Xcode license:**
   ```bash
   sudo xcodebuild -license accept
   sudo xcode-select --switch /Applications/Xcode.app/Contents/Developer
   ```
3. **Install CocoaPods:**
   ```bash
   brew install cocoapods
   ```
   Or if you don't have Homebrew:
   ```bash
   sudo gem install cocoapods
   ```
4. **Sign into Apple ID in Xcode:** Xcode → Settings → Accounts → + → Apple ID (use your regular one, no dev account needed for personal signing)

### Build + install

```bash
cd /Users/nahom/already/app

# Regenerate native folders if they don't exist (they're gitignored)
npx expo prebuild --platform ios --no-install

# Install iOS native dependencies
cd ios && pod install && cd ..

# Plug in your iPhone via USB (USB-C or Lightning cable)
# Unlock it + trust this computer when prompted

# Build + install
npx expo run:ios --device
```

Xcode asks you to select your iPhone from a dropdown if multiple are connected.

### First-launch gotcha — "Untrusted Developer"

iOS blocks apps signed with a personal team. After the app installs:

1. On your iPhone: **Settings → General → VPN & Device Management**
2. Find your Apple ID under "Developer App"
3. Tap → **Trust "[your name]"**
4. Launch ALREADY from your home screen

### Personal team signing limits

Free Apple ID signing has caveats:
- App expires after **7 days** (rebuild + reinstall via `npx expo run:ios --device`)
- Limited to ~3 apps signed per week per device
- Cannot submit to App Store

For permanent signing + TestFlight:
- **Apple Developer Program:** $99/year
- Sign into that developer account in Xcode Settings → Accounts
- Build once, works forever

---

## Path C — TestFlight (proper distribution)

Once you're on the Apple Developer Program and ready to let other people install it:

```bash
cd /Users/nahom/already/app
npm install -g eas-cli
eas login
eas build --profile production --platform ios
eas submit --platform ios
```

First build takes ~30 min on Apple's servers. After TestFlight review (~1 day), you get a link anyone can open on their iPhone to install.

---

## Android (simpler, no paid account needed)

```bash
# One-time: install Android Studio + create an Android Virtual Device
# Then:
cd /Users/nahom/already/app
npx expo prebuild --platform android --no-install
npx expo run:android --device    # with USB-connected phone in dev mode
```

Android allows free signing + sideloading forever. No 7-day expiry.

---

## Environment already set for production

`app/.env` already has:
```
EXPO_PUBLIC_API_BASE=https://already-server-production.up.railway.app
```

So when the app runs on your phone, it talks to the live Railway server, not localhost. Actions load from prod. Voice commands (once STT is wired) route to the live Claude.

---

## What to do right now

1. **Install Expo Go on your iPhone** (free, App Store, 10 seconds)
2. Run `cd /Users/nahom/already/app && npx expo start --tunnel`
3. Scan the QR on your phone
4. You're holding ALREADY on your phone in 2 minutes.

Then, when you have Xcode installed (downloading in the background), swap to Path B for the real Jarvis voice experience.

---

## Troubleshooting

**"Command failed with exit code 65"** during `expo run:ios`
→ Usually a signing issue. Open `ios/ALREADY.xcworkspace` in Xcode, click the project, Signing & Capabilities, pick your Apple ID team from the dropdown, retry.

**"Unable to install" on the phone**
→ Trust the developer certificate (Settings → General → VPN & Device Management)

**Expo Go shows "Something went wrong"**
→ Check the terminal running `expo start` — most likely a Metro bundler error. Common cause: a native-only module (Porcupine, Voice) being imported. These are all wrapped in `tryRequire` to return `null` in Expo Go, but if one slips through, look at the stack trace.

**App opens but crashes immediately**
→ Shake the device → Debug Remote JS → open the Chrome console → look at the error
