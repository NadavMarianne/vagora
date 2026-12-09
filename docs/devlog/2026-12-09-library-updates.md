# 2026-12-09: Library updates before the new APK

- Following decision 0031: before the planned new APK, `npx expo install --check` listed 15 app libraries with small updates, all inside Expo SDK 58 (like expo 58.0.23 to 58.1.2, react-native 0.88.1 to 0.88.2, expo-router 58.0.30 to 58.0.35).
- Updated them all with `npx expo install --fix`. It also added three config plugins to app.json (expo-image, expo-status-bar, expo-web-browser), which these versions now ship.
- Checks: `tsc` and `expo lint` pass, and `expo-doctor` passes all 20 checks.
- Native changes can't be tested in Expo Go, so the real test is the new APK, with a full test on both phones.
