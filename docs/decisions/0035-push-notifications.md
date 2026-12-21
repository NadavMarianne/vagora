# 0035: Push notifications

**Date:** 2026-12-17 **Status:** Accepted

## Context
Notifications only showed while the app was open (live banners, decision 0020) or later in the notifications list (decision 0026). Push notifications reach the phone while the app is closed. They need a new APK, so the waiting library updates come with it (decision 0031).

## Options
- **How to send:** Firebase Cloud Messaging directly, from the backend that already has the Firebase key; or Expo's push service, which passes them on to Firebase.
- **Which ones push:** all of them; only important ones; or a choice in settings.
- **"Your allowance arrived":** not now; once a day; or every few minutes. Allowances are paid when someone opens the market, so this needs a scheduled job.

## Decision
- **Firebase directly.** No new service, and no new place holding a secret.
  - The backend's key (`vagora-signals`, decision 0020) gets one more role in both projects: **Firebase Cloud Messaging API Admin**, which only allows sending pushes. Without it, Firebase refuses with `cloudmessaging.messages.create` denied.
  - A **Send a test notification** button helped find that while testing, and was removed before release.
- **A choice per topic, in Settings → Notifications**, saved on the server (the same on every phone):
  - Topics: **Orders**, **Store**, **Coins**, **Members & invites**. Games has none yet (it only refreshes screens), so it gets a topic when it has notifications.
  - Choices: **Everything** (the default), **Important** (orange and red), **Urgent only** (red), and **Off**. Green and blue count the same.
  - **Off** asks first: a warning that even urgent ones won't push, with **Back** and **I understand**.
  - A muted push still shows in the notifications list.
- **No allowance push for now.** It comes later with a scheduled job.
- Every notification with a message has a topic; the tests check it.
- While the app is open, news still comes as the in-app banner, and the push stays quiet, so nothing shows twice.
- Tapping a push opens the page it's about and marks it read.
- **How a push looks:** its title is the market's name ("Vagora" for news outside a market), expanding it shows the whole text, and pushes from the same market stack together in one group.
  - Expanding a push also shows a line of **details**: the price, times (in the market's time zone, like "Friday at 18:00"), and what you can do next. News that's already the whole story, like "Dana joined Home", has none. The in-app list and banner keep only the short line.
  - To get the groups, pushes are sent as data that the app's notifications library turns into a notification itself (Firebase's ready-made notifications have no group). This works while the app is closed, with no app code.
  - The library never shows those while the app is open, which fits: the banner shows the news then.
  - Each push also carries its message's color. Some phones (like Samsung) ignore it and show the app's icon, and that's fine.
  - Some phone makers (like Xiaomi or Huawei) may hold data pushes back after the app is swiped away. Worth watching for.
- Each phone's address is saved on the server. A phone belongs to whoever logged in on it last. Logging out forgets it, and addresses Firebase says are gone are removed.
- **A test app** ("Vagora test", package `com.vagora.app.test`) can be built next to the real one, with the `test` profile in `eas.json`. It uses the development Firebase project and backend, and gets updates on its own `test` channel. Pushes can't be tested in Expo Go.

## Why
It uses what's already there, keeps everyone in control of what reaches their phone without hiding anything important by accident, and keeps the step small.
