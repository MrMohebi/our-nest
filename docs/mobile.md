# Android and iPhone apps

The apps wrap the same web app with [Capacitor](https://capacitorjs.com) 9. Each ships its own copy of the web app (it opens without internet), talks to your server by its address, and signs in with a bearer token. Native projects live in `android/` and `ios/`.

## Getting the apps

Push a version tag and GitHub Actions builds both apps and publishes them as a GitHub Release:

```sh
git tag v1.2.0 && git push origin v1.2.0
```

You can also run **Actions → Mobile apps → Run workflow**, which publishes a pre-release named `build-<n>`. The release has three files:

| File | What it is |
|---|---|
| `our-nest-<version>.apk` | Android app, signed, ready to install |
| `our-nest-<version>.aab` | Android App Bundle for Google Play |
| `our-nest-<version>-unsigned.ipa` | iPhone app, unsigned (see below) |

The first launch asks for the server address (e.g. `nest.example.com`). To build the address in, set a repository variable `SERVER_URL` (Settings → Secrets and variables → Actions → Variables), or enter it when running the workflow by hand. The address can be changed later in the app's Settings.

### Installing on Android

Open the release on the phone (signed in to GitHub, since the repository is private), download the `.apk`, and open it. Android asks once to allow installing apps from the browser or file manager. Later versions install over it and keep your data.

### Installing on iPhone

Apple only runs apps signed by an Apple ID. Without an Apple Developer account, sideload the unsigned `.ipa` with [Sideloadly](https://sideloadly.io) or [AltStore](https://altstore.io), which sign it with a free Apple ID:

- A free Apple ID signature lasts 7 days; AltStore can refresh it automatically.
- Push notifications need an Apple Developer account, so a sideloaded app syncs live while open but gets no notifications when closed. Until then, the installed web app (Safari → Add to Home Screen) is the better choice on iPhone, because it does get notifications.

## Notifications

The server sends to the apps through Firebase Cloud Messaging (Android) and Apple Push Notification service (iPhone). Each is optional and switches on when its credentials are set.

### Android (Firebase)

1. Create a project at <https://console.firebase.google.com> and add an Android app with package name `com.mrmohebi.ournest`.
2. Download `google-services.json` and save its contents as the repository secret `GOOGLE_SERVICES_JSON`. The next build enables notifications in the app.
3. In Firebase → Project settings → Service accounts, generate a private key (a JSON file). Give it to the server as `FCM_SERVICE_ACCOUNT` (the JSON text, or a path to the file mounted into the container).

### iPhone (APNs)

Requires an Apple Developer account.

1. In Xcode, open `ios/App/App.xcodeproj`, select the App target → Signing & Capabilities, choose your team, and add **Push Notifications**.
2. In the Apple Developer site → Keys, create a key with Apple Push Notifications service enabled. Download the `.p8` file.
3. Give the server `APNS_KEY` (the `.p8` text or a path), `APNS_KEY_ID`, `APNS_TEAM_ID`, and, for builds run from Xcode, `APNS_SANDBOX=true`.

## Publishing

### Google Play

1. Create a developer account at <https://play.google.com/console> (one-time fee) and create the app.
2. Upload `our-nest-<version>.aab` from a release. Keep **Play App Signing** on: Google holds the app signing key and the `.aab` is signed with your upload key.
3. Fill in the store listing, the content rating and the data-safety form (the app stores data only on your own server).

The upload key was generated for this project and is stored as the repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`. **Keep a copy of the keystore file and its password somewhere safe**: every update must be signed with the same upload key (Google can reset a lost upload key, but only through support).

### App Store

1. Join the Apple Developer Program and create the app in App Store Connect with bundle id `com.mrmohebi.ournest`.
2. Sign and upload: in Xcode, set the team, then Product → Archive → Distribute App. To do this in CI instead, add the signing certificate and provisioning profile as secrets and switch the iOS job from `CODE_SIGNING_ALLOWED=NO` to a signed archive and `xcodebuild -exportArchive`.
3. App Review expects a way to try the app: give the reviewers a demo server address and a test account.

## Development

```sh
npm run build && npx cap sync      # copy the web app into both projects
npx cap open android               # Android Studio
npx cap open ios                   # Xcode (macOS)
VITE_SERVER_URL=https://nest.example.com npm run build   # build a server address in
npm run icons && npx capacitor-assets generate --android --ios   # icons and splash screens
```

The server accepts the apps' WebView origins (`https://localhost` on Android, `capacitor://localhost` on iPhone) for bearer-token requests only; the web app keeps using its cookie.
