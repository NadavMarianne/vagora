// The demo market the tour shows (decision 0033): the real market screens, answered with sample
// data instead of the server, so everyone sees the same full market, with or without their own.
// Its pages live at /markets/demo; anything they try to change does nothing.
import type {
  InviteCode,
  LedgerEntry,
  Market,
  Member,
  Order,
  PokerTable,
  ProductSummary,
} from "@/lib/types";

export const DEMO = "demo";

const HOUR = 3600 * 1000;
const at = (hoursFromNow: number) => new Date(Date.now() + hoursFromNow * HOUR).toISOString();

const market: Market = {
  id: 0,
  name: "Demo market",
  currency_name: "stars",
  my_balance: 1250,
  my_limits_set: true,
  starting_amount: 1000,
  time_zone: "UTC",
  transfers_enabled: true,
  contest_window_seconds: 86400,
  limits_edit_price: 0,
  allowances: [
    {
      id: 1,
      name: "Weekly stars",
      amount: 200,
      enabled: true,
      schedule: { frequency: "weekly", times: ["10:00"], weekdays: ["sunday"], days: [] },
      recipients: null,
      periods: [],
    },
  ],
};

const ledger: LedgerEntry[] = [
  { amount: 200, kind: "allowance", note: "Weekly stars", created_at: at(-5) },
  { amount: -300, kind: "purchase", note: "Bought Homemade pizza from Maya", created_at: at(-20) },
  { amount: 150, kind: "sale", note: "Sold Car wash to Lior", created_at: at(-50) },
  { amount: 200, kind: "code_gift", note: "Gift from Dan's code", created_at: at(-70) },
  { amount: 1000, kind: "starting", note: "Starting amount", created_at: at(-170) },
];

function product(
  id: number,
  name: string,
  description: string,
  by: string,
  offers: number,
  lowest: number | null,
): ProductSummary {
  return {
    id,
    name,
    description,
    coin_mode: "to_seller",
    status: offers > 0 ? "live" : "no_sellers",
    creator_username: by.toLowerCase(),
    creator_display_name: by,
    is_mine: false,
    offer_count: offers,
    lowest_price: lowest,
  };
}

const products: ProductSummary[] = [
  product(1, "Homemade pizza", "A fresh pizza, your toppings.", "Maya", 2, 300),
  product(2, "Car wash", "Inside and out.", "Lior", 1, 150),
  product(3, "Movie night pick", "You choose the movie.", "Dan", 1, 80),
  product(4, "Breakfast in bed", "Pancakes and coffee.", "Maya", 0, null),
];

function order(
  id: number,
  name: string,
  role: Order["role"],
  other: string,
  price: number,
  status: Order["status"],
  createdHours: number,
  dueHours: number,
): Order {
  return {
    id,
    product_id: id,
    product_name: name,
    role,
    other_display_name: other,
    price,
    coin_mode: "to_seller",
    delivery: "deadline",
    refundable: true,
    refund_percent: 100,
    status,
    created_at: at(createdHours),
    due_at: at(dueHours),
    missed_at: null,
    missed_count: 0,
    new_deadline_seconds: null,
    new_deadline_asked_at: null,
    new_deadline_answer_by: null,
    contest_from: null,
    contest_until: null,
    done_claimed_at: null,
    auto_complete_at: null,
    refund_requested: false,
    ended_at: status === "completed" ? at(createdHours + 10) : null,
  };
}

const orders: Order[] = [
  order(1, "Homemade pizza", "buyer", "Maya", 300, "open", -20, 28),
  order(2, "Car wash", "seller", "Lior", 150, "completed", -60, -12),
];

const tables: PokerTable[] = [
  {
    id: 1,
    name: "Friday night poker",
    creator_username: "dan",
    max_players: 6,
    small_blind: 5,
    big_blind: 10,
    min_buy_in: 200,
    max_buy_in: 1000,
    turn_seconds: 30,
    seats: [
      { number: 0, username: "dan", display_name: "Dan", stack: 640 },
      { number: 2, username: "maya", display_name: "Maya", stack: 410 },
    ],
    my_seat: null,
    hand: null,
  },
];

const members: Member[] = [
  { username: "maya", display_name: "Maya", joined_at: at(-170) },
  { username: "dan", display_name: "Dan", joined_at: at(-160) },
  { username: "lior", display_name: "Lior", joined_at: at(-90) },
];

const codes: InviteCode[] = [
  {
    id: 1,
    code: "K7Q4-M2XP",
    message: "Welcome to the market! Have fun.",
    gift: 100,
    uses: 3,
    uses_left: 2,
    status: "active",
    show_gift: true,
    style: "celebration",
    created_at: at(-30),
    expires_at: at(24 * 20),
  },
];

/** What the server would answer for a demo market page; changes do nothing. */
export function demoAnswer(path: string, method: string): unknown {
  if (method !== "GET") return undefined;
  const rest = path.split("?")[0].slice(`/markets/${DEMO}`.length);
  const answers: Record<string, unknown> = {
    "": market,
    "/ledger": ledger,
    "/proposals": [],
    "/orders": orders,
    "/products": products,
    "/product-requests": [],
    "/tables": tables,
    "/members": members,
    "/invites": [],
    "/codes": codes,
  };
  return rest in answers ? answers[rest] : [];
}
