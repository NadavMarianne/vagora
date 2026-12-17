# Future ideas

Good ideas that aren't being built yet. When one is picked up, it gets a decision record.

## Accounts
- Changing your username, limited to about once every 30 days.
- Logging in with your username, through the backend so emails stay private (see decision 0013).
- Disabling an account instantly, not only when its login expires (needs a Firebase secret key; see decision 0014).
- Locking down the Firebase app keys in Google Cloud: each key only for the Firebase services it needs, and the Android keys only for our app. They're public by design (they ship inside the app, and GitHub's scanner flags them), so this only stops misuse of free quotas. Try it on the test app first, since a wrong limit breaks login or pushes. Needed before switching a project to a paid plan.

- Login emails (verification, password reset) sent from our own domain instead of Firebase's default address, so they don't land in spam. Needs a domain we own, set up with SPF and DKIM. Before going live.

## Markets and members
- Blocking a market or a person, so they can't send you invites.
- Owner or admin roles, including removing members. Co-owners, where some actions (like creating coins) need every owner's approval, as for store products (decision 0021).
- "Inflating gifts": invite codes whose gift creates new coins, for owners only (decision 0032).
- A limit on how fast someone can try codes, so they can't be guessed (decision 0032). Before going public.
- A market chat, with automatic messages like "Noa joined from Dana's invite". Who invited each member is already saved for this.

## Coins
- Optional debt (balances below zero), with limits.
- Different allowance amounts per person, for example as a penalty.
- Rules that give or take coins automatically, like "+1000 on your birthday" or "−500 for a broken promise".
- Earning coins through tasks.

## Store
- Counter proposals: a seller answers a proposal with a different price.
- Availability windows on offers ("only during this week").
- Reviews of sellers, and sorting offers by them.

## Court
- A member acting as judge, chosen when a market is created, instead of the AI (decision 0024).
- Appeals, and a human judge from outside the market.

## Time
- A clock in each market showing the market's time.
- Showing every time in each person's own time zone.

## Notifications and jobs
- A push when your allowance arrives. Allowances are paid when someone opens the market, so this needs a scheduled job (decision 0035).
- A Games topic for push notifications, once games send notifications (decision 0035).
- Richer push notifications: expanding one on the phone shows nothing more today. Give it a title (like the market's name) and more in the expanded view (decision 0035). Next up.
- Push choices per market: the topic choices (Everything, Important, Urgent only, Off) set separately for each market, not only once for all of them (decision 0035).
- In production on paid hosting, scheduled jobs take over timed work, such as deleting old empty markets.

## Games
- Virtual cards: the app deals the cards too, each player's hand hidden on their own phone. A mode chosen when opening a table: real cards (the app is only the chips, as now) or virtual cards.
- Table skins: decorative looks for the table (felt colors, rims, patterns) to choose from. Started 2026-11-15 with skins picked when opening a table (decision 0030). It can be changed in the table's settings. Later: more skins.
