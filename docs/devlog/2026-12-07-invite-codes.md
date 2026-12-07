# 2026-12-07: Codes & links

- The birthday welcome needed a way in for someone without an account yet. Invites are by username, so they can't be prepared in advance.
- Considered: invites by email (a second way to identify people, and a way to probe which emails have accounts) and a hard-coded welcome for one person (private data in the code). Chose invite codes (decision 0032).
- A code has a welcome message, an optional gift, a number of uses and an expiry. Anyone with it joins the market, or just gets the gift if they're already in, so it also works for lotteries and gifts.
- Markets have no owners yet, so a gift can't create coins: it's held from the creator's balance when the code is made, and what isn't used comes back. Owners, co-owners and "inflating gifts" are in ideas.md.
- After testing, the owner asked for:
  - one code per tap (the form turns into the new code);
  - a details pop-up;
  - cancelled codes disappearing, and a Dismiss button for used-up and expired ones;
  - a choice to hide the gift's amount until it's opened ("+???");
  - a copy button;
  - expiry from 1 minute;
  - and the name "Codes & links".
- **Links:** sharing sends a link, like `https://vagora-api-prod.vercel.app/join/K7Q4M2XP`. With the app installed, Android opens it straight on the code; the person still taps to use it. Without it, the link opens a small page with "Open it in the app" and "Get the app" (the APK).
  - Android only opens the app for links it trusts. The backend serves `/.well-known/assetlinks.json` with the app's signing fingerprint, read from the last APK.
- Someone who opens a link while logged out gets to the code after they sign up.
- New library: `expo-clipboard`, for the copy button. It goes into the next APK, which is planned anyway.
