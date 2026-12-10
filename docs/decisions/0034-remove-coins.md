# 0034: Removing coins from your own balance

**Date:** 2026-12-10 **Status:** Accepted

## Context
An allowance was set too early and paid coins that shouldn't exist. The app had no way to take them back, and fixing it by hand in the database isn't something we want to do with real people's coins.

## Options
- **A. A "Remove coins" button:** you remove coins from your own balance, with an optional reason.
- **B. Undo for allowance payments:** more precise, but more complex (the coins may already be spent) and only covers allowances.
- **C. Nothing in the app:** fix mistakes by hand in the database.

## Decision
**A.**
- It works only on **your own** balance. Nobody can take anyone else's coins.
- The coins **vanish**: nobody gets them.
- It's its own page, opened from the market menu just above "Leave market". It asks before removing, since it can't be undone.
- Your history shows it as "Removed" or "Removed: <reason>".
- It works in every market, even when sending coins is off.
- Fixes in the database by hand are not done.

## Why
It's simple and safe, it fits "all members are equal" (only you decide about your coins), and it's honest, since the history shows it.
