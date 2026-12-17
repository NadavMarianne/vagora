# 2026-12-17: Push notifications, and library updates for the new APK

## Library updates
- Push notifications need a new APK, so following decision 0031 the waiting library updates come with it: 5 small updates inside Expo SDK 58 (expo 58.1.4, expo-router 58.1.1, expo-updates 58.0.24, @expo/ui 58.2.0, react-native-worklets 0.13.3), with `npx expo install --fix`.
- Checks: `tsc` and `expo lint` pass, `expo-doctor` passes all 20 checks.
- The app version goes to 1.2.0 at the same time, so nothing new reaches the 1.1.0 APK as an update by mistake. Everything waits for the new APK.
