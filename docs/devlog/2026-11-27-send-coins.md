# 2026-11-27: the birthday plan, and sending coins

## The plan until the birthday (2026-12-11)
- Surprise: she gets the app on her birthday, so it's a fresh install of a new APK. New native parts (like push notifications) are fine now.
- To build, in this order: sending coins, allowances for chosen members, push notifications, a birthday welcome. Last day for new features: 2026-12-07. Then the release and a full test on her phone.
- The Expo library updates go into that final APK (decision 0031).
- Login emails from our own domain: after the birthday.

## Sending coins (issue #46)
- Decided: a "Send coins" button on a member's page (member pages are per market, like the currency), an optional note of up to 100 characters, and a confirm step, since sent coins can't be taken back.
- Only when the market's "Members can send coins to each other" switch is on. The switch is back in the market settings (it was hidden until now).
- Nobody can send more than they have. The coins leave one balance and reach the other in one step, with an entry in each history ("To Noa: Happy birthday", "From Nadav: Happy birthday"), and the other member gets a notification.
- After trying it: sending now ends with a celebration on the sender's screen (a big gold coin pops in, small coins burst out of it, the amount counts up, "sent to Noa" and the note). Tap to close, or it closes after 4 seconds.
- A member's page shows your last 2 sends to them, under "Send coins". For that, each history entry of a send now remembers the other side (a new database column, `other_membership_id`).

## Allowances for chosen members, with dates
- Decided: each allowance goes to everyone (default, including people who join later) or only to chosen members, and can be valid from a day, until a day, or both. With neither it never expires. An ended allowance stays in the list marked "ended" and can be extended.
- Also two new schedules: yearly (a day of the year, like a birthday) and once (one day).
- Changing who gets it or its valid days starts it fresh, so nobody is paid for the time before (decision 0017 updated).
- Days are typed as year-month-day (2026-12-11), with the date shown back in words. A yearly day is picked as a month and a date.

### Allowance editor, round two (2026-12-05)

- After testing, the owner reshaped it: "Once" became "Specific", a list of dates, each with its own time (so it can pay twice or more).
- Valid days became validity ranges: as many as you like, each from an exact date and time until one. When they're over, the allowance stops but isn't deleted.
- Dates are typed day-month-year (11-12-2026).
- "Who gets it" is one row: a bold Everyone chip, then the people. Everyone turns all of them on, and picking all of them turns Everyone on.
- "How often", "Who gets it" and "Validity ranges" fold, and each range folds inside "Validity ranges".
- Removing an allowance needs a second tap.
- Added an hourly schedule: every hour at chosen minutes past the hour (:00 by default).
- Fold titles kept short: an allowance shows its name and amount with the currency, How often shows just the kind (Specific shows how many), Who gets it shows a share like 50% (1), and Allowances shows how many are active, like (2 / 3 active allowances).
