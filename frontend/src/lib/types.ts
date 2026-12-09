// What the backend sends and accepts. Mirrors backend/app/markets.py and app/allowance.py.

export type Weekday =
  "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";

export type AllowanceSchedule = {
  frequency: "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "specific";
  /** Hourly: minutes past each hour, 0 to 59. */
  minutes?: number[];
  /** Daily, weekly, monthly and yearly: times of day, "HH:MM". */
  times: string[];
  weekdays: Weekday[];
  days: number[]; // 1 to 31
  /** Yearly: days of the year, "MM-DD". */
  dates?: string[];
  /** Specific: each date and time, "YYYY-MM-DDTHH:MM". */
  moments?: string[];
};

/** A range of time, both ends included ("YYYY-MM-DDTHH:MM"); null means no limit. */
export type ValidityRange = { start: string | null; end: string | null };

/** Coins members get on a schedule. A new one has no `id` yet. */
export type Allowance = {
  id?: number;
  name: string;
  amount: number;
  enabled: boolean;
  schedule: AllowanceSchedule;
  /** Who gets it, by username; null means everyone, including people who join later. */
  recipients?: string[] | null;
  /** When it's valid; empty means always. In the market's time zone. */
  periods?: ValidityRange[];
  /** From the backend: it won't pay anymore. */
  ended?: boolean;
};

/** The settings a market can change (everything except its name and currency name). */
export type MarketSettings = {
  starting_amount: number;
  time_zone: string;
  transfers_enabled: boolean;
  /** After a missed deadline, how long a seller has to contest a cancellation. */
  contest_window_seconds: number;
  /** What an edit of your limits file costs (the coins vanish). */
  limits_edit_price: number;
  allowances: Allowance[];
};

export type Market = MarketSettings & {
  id: number;
  name: string;
  currency_name: string;
  my_balance: number;
  /** Whether you've set your limits file here yet. New members do it first. */
  my_limits_set: boolean;
};

/** One of your sends to a member, on their page. */
export type SentEntry = {
  amount: number;
  note: string;
  created_at: string;
};

export type LedgerEntry = {
  amount: number;
  kind: string;
  note: string;
  created_at: string;
};

export type Member = {
  username: string;
  display_name: string;
  joined_at: string;
};

/** A member's page, with their limits file. Mirrors backend/app/limits.py. */
export type MemberPage = {
  username: string;
  display_name: string;
  joined_at: string;
  is_me: boolean;
  limits: string[];
  /** Only on your own page. */
  limits_set: boolean | null;
  next_edit_cost: number | null;
};

export type TimeZone = {
  id: string;
  city: string;
  region: string;
  offset: string;
};

/** A market you left recently. You can rejoin it yourself until `rejoin_until`. */
export type LeftMarket = {
  id: number;
  name: string;
  currency_name: string;
  my_balance: number;
  left_at: string;
  rejoin_until: string;
};

/** An open invite, as the market's members see it: who is invited. */
export type PendingInvite = {
  id: number;
  invited_username: string;
  invited_display_name: string;
  expires_at: string;
};

/** An invite waiting for your answer: which market, and who invited you. */
export type ReceivedInvite = {
  id: number;
  market_id: number;
  market_name: string;
  invited_by_username: string;
  invited_by_display_name: string;
  created_at: string;
  expires_at: string;
};

// The store. Mirrors backend/app/store.py and app/products.py.

/** Where the coins of a completed order go. */
export type CoinMode = "to_seller" | "vanish";

export type Commitment = {
  until: string | null;
  stock: number | null;
  /** With both: released when the first runs out, or only when both have. */
  release: "first" | "all";
};

/** A seller's terms for their offer. */
export type OfferTerms = {
  delivery: "deadline" | "on_request";
  duration_seconds: number;
  refundable: boolean;
  refund_percent: number;
  stock: number | null;
  commitment: Commitment | null;
  remove_at: string | null;
};

export type Offer = {
  id: number;
  seller_username: string;
  seller_display_name: string;
  is_mine: boolean;
  price: number;
  delivery: OfferTerms["delivery"];
  duration_seconds: number;
  refundable: boolean;
  refund_percent: number;
  stock: number | null;
  committed: boolean;
  committed_price: number | null;
  committed_until: string | null;
  committed_stock: number | null;
  commitment_release: "first" | "all" | null;
  remove_at: string | null;
};

export type ProductStatus = "waiting" | "live" | "no_sellers" | "closed";

export type ProductSummary = {
  id: number;
  name: string;
  description: string;
  coin_mode: CoinMode;
  status: ProductStatus;
  creator_username: string;
  creator_display_name: string;
  is_mine: boolean;
  offer_count: number;
  lowest_price: number | null;
};

/** A proposal as the product's creator sees it. */
export type Proposal = {
  id: number;
  seller_username: string;
  seller_display_name: string;
  price: number;
  status: "pending" | "accepted" | "declined" | "expired" | "cancelled";
  expires_at: string;
};

export type Person = { username: string; display_name: string };

/** A change to a product that every owner must approve. */
export type ProductRequest = {
  id: number;
  kind: "edit" | "close" | "add_owner" | "remove_owner";
  requested_by: Person;
  /** Who's being added or removed as an owner. */
  member: Person | null;
  new_name: string | null;
  new_description: string | null;
  approved: Person[];
  waiting_for: Person[];
  /** It waits for your answer. */
  mine_to_answer: boolean;
  /** You asked for it. */
  mine: boolean;
  created_at: string;
  expires_at: string;
};

export type Product = ProductSummary & {
  proposal_expiry_seconds: number;
  offers: Offer[];
  owners: Person[];
  /** Only owners get these. */
  proposals: Proposal[];
  /** Owners see these, and so does someone asked to co-own. */
  requests: ProductRequest[];
  /** A seller can claim a product that has no owners left. */
  can_claim: boolean;
};

/** A product request in the market waiting for your answer. */
export type WaitingRequest = {
  id: number;
  product_id: number;
  product_name: string;
  kind: ProductRequest["kind"];
  requested_by_display_name: string;
  member_display_name: string | null;
  /** You're the one asked to co-own it. */
  asks_you_to_own: boolean;
  expires_at: string;
};

/** A proposal waiting for your answer. */
export type MyProposal = {
  id: number;
  product_id: number;
  product_name: string;
  product_description: string;
  coin_mode: CoinMode;
  creator_display_name: string;
  price: number;
  created_at: string;
  expires_at: string;
};

export type OrderStatus =
  | "open"
  | "done_claimed"
  | "disputed"
  | "missed"
  | "new_deadline_asked"
  | "cancel_pending"
  | "completed"
  | "cancelled"
  | "discarded"
  | "expired"
  | "not_delivered"
  | "seller_ended";

/** One purchase, as its buyer or seller sees it. Mirrors backend/app/orders.py. */
export type Order = {
  id: number;
  product_id: number;
  product_name: string;
  role: "buyer" | "seller";
  other_display_name: string;
  price: number;
  coin_mode: CoinMode;
  delivery: OfferTerms["delivery"];
  refundable: boolean;
  refund_percent: number;
  status: OrderStatus;
  created_at: string;
  due_at: string;
  /** The last missed deadline, and how many were missed. */
  missed_at: string | null;
  missed_count: number;
  /** A proposed new deadline: how long, when it was asked, and until when the seller can answer. */
  new_deadline_seconds: number | null;
  new_deadline_asked_at: string | null;
  new_deadline_answer_by: string | null;
  /** A cancellation after a missed deadline: when it was made, and when it goes through
   * unless contested. */
  contest_from: string | null;
  contest_until: string | null;
  done_claimed_at: string | null;
  auto_complete_at: string | null;
  refund_requested: boolean;
  ended_at: string | null;
};

/** A message you were sent, kept in your notifications list. Mirrors backend/app/notifications.py. */
export type AppNotification = {
  id: number;
  message: string;
  /** The page it opens, like "/markets/12/orders/3". */
  path: string;
  /** How important it is, which sets its color. */
  level: "info" | "good" | "warning" | "critical";
  created_at: string;
  read: boolean;
};

/** A poker table in a market's Games section. Mirrors backend/app/tables.py (decision 0030). */
export type PokerTable = {
  id: number;
  name: string;
  creator_username: string;
  max_players: number;
  small_blind: number;
  big_blind: number;
  min_buy_in: number;
  max_buy_in: number;
  /** Seconds per turn. Empty: no timer. */
  turn_seconds: number | null;
  /** How the table looks (see poker-skins.tsx). Missing from older backends. */
  skin?: string;
  seats: PokerSeat[];
  /** Your seat number, if you're sitting here. */
  my_seat: number | null;
  /** The hand being played, or else the last one. */
  hand: PokerHand | null;
};

export type PokerSeat = {
  /** 0 to 8, clockwise. */
  number: number;
  username: string;
  display_name: string;
  stack: number;
};

export type PokerStreet = "preflop" | "flop" | "turn" | "river" | "showdown" | "done";

export type PokerPot = { amount: number; eligible: number[] };

/** A hand. Mirrors backend/app/hand_state.py. */
export type PokerHand = {
  number: number;
  street: PokerStreet;
  /** The last street bet on before the showdown. */
  reached: PokerStreet;
  button: number;
  small_blind_seat: number;
  big_blind_seat: number;
  to_act: number | null;
  turn_ends_at: string | null;
  current_bet: number;
  pots: PokerPot[];
  /** The pots the showdown has to decide. */
  contested: PokerPot[];
  players: {
    seat: number;
    stack: number;
    street_bet: number;
    total: number;
    folded: boolean;
    all_in: boolean;
    /** Whether whoever played this seat is still sitting in it (missing from older backends). */
    still_here?: boolean;
  }[];
  /** Every action. `street` is the betting round it was in (missing in the oldest hands). */
  log: {
    seat: number;
    action: string;
    amount: number;
    street?: PokerStreet;
    timed_out?: boolean;
  }[];
  /** When done: how many chips each seat got. */
  payouts: Record<string, number>;
  claim: { by: number; winners: number[][]; confirmed: number[] } | null;
  /** What you may do now, on your turn. */
  my_turn: {
    to_call: number;
    can_check: boolean;
    raise_min: number | null;
    raise_max: number | null;
  } | null;
  /** With a turn timer: this round's cards are being dealt, so nobody bets yet. */
  waiting_for_cards: boolean;
  /** The seat of whoever dealt, if they're still here. */
  dealer_seat: number | null;
  /** Whether you're the one who says the cards are out. */
  i_say_cards_out: boolean;
};

/** An invite code, as its creator sees it (backend/app/codes.py, decision 0032). */
export type InviteCode = {
  id: number;
  code: string; // like "K7Q4-M2XP"
  message: string;
  gift: number; // coins for each person who uses it
  uses: number;
  uses_left: number;
  status: "active" | "used_up" | "cancelled" | "expired";
  /** Whether the gift's amount shows before it's opened. */
  show_gift: boolean;
  style: CodeStyle;
  created_at: string;
  expires_at: string;
};

/** How the welcome moment looks to whoever uses a code. */
export type CodeStyle = "classic" | "celebration" | "hearts" | "fireworks" | "stars" | "snow";

/** What a code gives, before using it. */
export type CodePreview = {
  code: string;
  market_name: string;
  currency_name: string;
  from_name: string;
  /** null when the creator hides it until it's opened. */
  gift: number | null;
  has_gift: boolean;
  already_member: boolean;
};

/** What using a code did. */
export type CodeUsed = {
  market_id: number;
  market_name: string;
  currency_name: string;
  from_name: string;
  message: string;
  gift: number;
  joined: boolean;
  style: CodeStyle;
};
