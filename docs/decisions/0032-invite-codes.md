# 0032: Invite codes and links, with a message and a gift

**Date:** 2026-12-07 **Status:** Accepted

## Decision
- **Any member can create an invite code** in a market, like `K7Q4-M2XP`. Each code has:
  - a **welcome message**, shown when it's used;
  - an optional **gift**: coins for each person who uses it;
  - a **number of uses**: 1 for one person (a card, a lottery prize) or more (a group);
  - an **expiry**, chosen by its creator.
- **Anyone signed in can use a code.** Someone not in the market joins it (with the starting amount, like an invite), gets the gift and sees the message. Someone already in it just gets the gift and the message. Each person can use a code once.
- **The gift comes from the creator's balance**, never from nothing. The whole amount (gift × uses) is **held when the code is created**, so a code can't fail when someone uses it. When the creator cancels the code, or it expires, whatever wasn't used comes back.
- **A link for each code**, to send in WhatsApp and the like. It opens the app on the code. Without the app, a small web page says how to get it. (Links are built in a second step, before the same APK.)
- A code is random, 8 characters, without look-alike letters (no I, O, 0 or 1), and only its creator sees their codes in the app.

## Why
People who don't have an account yet can't be invited by username, and a code can be prepared in advance and handed over in person, on a card, or in a giveaway. One code type covers joining, gifts to existing members, lotteries and groups. Taking gifts from the creator's balance keeps the rule that nobody can print money, since markets don't have owners yet (decision 0008). Holding the coins up front means the gift is always there when the code is used.

## Alternatives considered
- **Invites by email, before the person has an account:** a second way of identifying people, and a way to probe which emails have accounts.
- **Gifts as new coins:** any member could print money, because all members are equal.
- **Taking the gift only when the code is used:** the creator keeps the coins longer, but the code fails if they've spent them meanwhile.
- **Separate "welcome gifts" and promotions per market:** the starting amount already gives newcomers coins, and a code with several uses covers the rest.

## Later
- **Owners and co-owners** of markets. Some actions, like creating coins, could need every owner's approval, like store products (decision 0021).
- **"Inflating gifts"** that create new coins, for owners only.
