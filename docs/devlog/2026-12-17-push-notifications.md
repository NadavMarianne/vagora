# 2026-12-17: Push notifications, and library updates for the new APK

## Library updates
- Push notifications need a new APK, so following decision 0031 the waiting library updates come with it: 5 small updates inside Expo SDK 58 (expo 58.1.4, expo-router 58.1.1, expo-updates 58.0.24, @expo/ui 58.2.0, react-native-worklets 0.13.3), with `npx expo install --fix`.
- Checks: `tsc` and `expo lint` pass, `expo-doctor` passes all 20 checks.
- The app version goes to 1.2.0 at the same time, so nothing new reaches the 1.1.0 APK as an update by mistake. Everything waits for the new APK.

## Push notifications (decision 0035)
- Chose Firebase Cloud Messaging directly (the backend already has the key), a choice per topic in Settings (Everything, Important, Urgent only, Off, with a warning before Off), and no allowance push for now.
- Started with topics by subject, then by color, and settled on both: each topic has its own level.
- Games has no notifications yet, so it has no topic for now.
- Backend: each phone's address in `push_tokens`, each person's choices in `users.push_levels`, and every notification with a message now has a topic. Tests cover the choices, phones moving between people, gone phones, and muted topics still landing in the list.
- App: asks to show notifications after login, registers the phone, opens the right page on tap, forgets the phone on logout. In-app banners stay as they were, so nothing shows twice.
- Pushes don't work in Expo Go, so there's a test app ("Vagora test") that installs next to the real one.
- GitHub's secret scanning flagged the Firebase files. They hold Firebase app keys, which are public by design (they ship inside every APK), like the ones already in `config.ts`. Checked the whole history for real secrets (service account, database password, tokens): none. Both Firebase projects are on the free plan, so the alerts were closed as "won't fix", and locking the keys down went to the ideas list.
- Testing with one phone: a bot account in the test project sent the invites. The first push didn't arrive, so I added a "Send a test notification" button that shows Firebase's answer. It said the backend's key wasn't allowed to send (`cloudmessaging.messages.create` denied): decision 0020 had given it Firestore only. Added the "Firebase Cloud Messaging API Admin" role in both projects.
- Also learned: an update published while its APK is still waiting in the build queue is older than the APK's own code, so the app ignores it. Publish updates after the build finishes.
- Full test on one phone, with the bot: an invite and coins both pushed, tapping opened the right page, a muted topic didn't push but stayed in the list, the Off warning showed, and a logged-out phone got nothing.
- Two follow-ups went to the ideas list: richer pushes (expanding one shows nothing more yet), and push choices per market.

## Richer pushes (2026-12-21)
- Picked: a title (the market's name), the whole text when expanded, color by importance, and pushes grouped per market.
- Firebase's ready-made notifications can't group, but the app's notifications library can build the notification itself from a data push, groups included. So the server now sends data pushes, and the app needed no change.
- Tested with the bot: 3 coin pushes stacked under "Push test", the invite stood apart as "Vagora", and expanding showed the whole note.
- The test button then showed nothing: the library never shows data pushes while the app is open (and you press it with the app open). The test push now also goes as a ready-made notification, and it works.
- Removed the test button before release: pushes are proven, and it's one thing less to keep. It's easy to bring back if a phone has trouble.
- Added details for the expanded view: each order, coins, code and store push gets a second line, like "5 stars. Due Friday at 18:00." or "Your balance: 940 stars." Pushes only; the list stays short.
- The color didn't show on the test phone (some phones ignore it). Not needed, so left as is.
