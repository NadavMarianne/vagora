// A market's settings, in foldable categories. Used when creating a market and in its settings.
// New categories (like the shop or earning rules) go here as more Foldables.
import { getCalendars } from "expo-localization";
import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { Chips, Foldable, Toggle } from "@/components/controls";
import { DurationPicker } from "@/components/duration-picker";
import { Tappable } from "@/components/tappable";
import { TimeZonePicker } from "@/components/time-zone-picker";
import { Body, Button, Field, useRevealFocused } from "@/components/ui";
import type {
  Allowance,
  AllowanceSchedule,
  MarketSettings,
  Member,
  Weekday,
} from "@/lib/types";
import { useStyles, useTheme } from "@/lib/theme";
import type { Theme } from "@/lib/themes";

export function phoneTimeZone(): string {
  return getCalendars()[0]?.timeZone ?? "UTC";
}

export function defaultSettings(): MarketSettings {
  return {
    starting_amount: 0,
    time_zone: phoneTimeZone(),
    transfers_enabled: false,
    contest_window_seconds: 86400,
    limits_edit_price: 0,
    allowances: [],
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A date and time as typed: the date as "DD-MM-YYYY" and the time as "HH:MM". */
type When = { date: string; time: string };

/** "2026-12-11T09:00" from the backend as { date: "11-12-2026", time: "09:00" }. */
function toWhen(moment: string | null): When {
  if (!moment) return { date: "", time: "" };
  const [day, time] = moment.split("T");
  const [year, month, date] = day.split("-");
  return { date: `${date}-${month}-${year}`, time };
}

/** The typed date as [year, month, date], or null if it isn't a real day. */
function readDate(text: string): [number, number, number] | null {
  const found = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/.exec(text.trim());
  if (!found) return null;
  const [date, month, year] = found.slice(1).map(Number);
  const d = new Date(Date.UTC(year, month - 1, date));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === date ? [year, month, date] : null;
}

/** The typed time as "HH:MM", or null if it isn't one. */
function readTime(text: string): string | null {
  const found = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!found) return null;
  const [hours, minutes] = found.slice(1).map(Number);
  return hours < 24 && minutes < 60 ? `${pad(hours)}:${pad(minutes)}` : null;
}

/** What the backend expects, "YYYY-MM-DDTHH:MM". An empty date means no limit (null). Anything
 * that doesn't read as a date and time is sent as typed, and the backend says it's wrong. */
function fromWhen(when: When): string | null {
  if (when.date.trim() === "") return null;
  const day = readDate(when.date);
  const time = readTime(when.time);
  if (!day || !time) return `${when.date} ${when.time}`;
  const [year, month, date] = day;
  return `${year}-${pad(month)}-${pad(date)}T${time}`;
}

function today(): string {
  const now = new Date();
  return `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}`;
}

function timeNow(): string {
  const now = new Date();
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

// Allowances being edited carry a key, so each keeps its place on screen while others are
// added or removed. Their dates and times are kept as typed. Neither goes to the backend as is.
type DraftRange = { key: string; start: When; end: When };
type DraftSchedule = Omit<AllowanceSchedule, "moments"> & { moments: When[] };
type DraftAllowance = Omit<Allowance, "schedule" | "periods"> & {
  key: string;
  schedule: DraftSchedule;
  periods: DraftRange[];
};
export type SettingsDraft = Omit<MarketSettings, "allowances"> & { allowances: DraftAllowance[] };

let nextKey = 0;
const newKey = () => `new-${nextKey++}`;

const defaultSchedule: DraftSchedule = {
  frequency: "weekly",
  times: ["09:00"],
  weekdays: ["sunday"],
  days: [1],
  moments: [],
};

/** Turns settings from the backend into a draft for the form. */
export function toDraft(settings: MarketSettings): SettingsDraft {
  return {
    ...settings,
    allowances: settings.allowances.map((a) => ({
      ...a,
      key: String(a.id ?? newKey()),
      schedule: { ...a.schedule, moments: (a.schedule.moments ?? []).map(toWhen) },
      periods: (a.periods ?? []).map((p) => ({
        key: newKey(),
        start: toWhen(p.start),
        end: toWhen(p.end),
      })),
    })),
  };
}

/** What to send to the backend. */
export function settingsToSend(draft: SettingsDraft): MarketSettings {
  return {
    ...draft,
    allowances: draft.allowances.map(({ key: _key, ...a }) => ({
      ...a,
      schedule: {
        ...a.schedule,
        moments: a.schedule.moments.map((m) => fromWhen(m) ?? ""),
      },
      periods: a.periods.map((p) => ({ start: fromWhen(p.start), end: fromWhen(p.end) })),
    })),
  };
}

const WEEKDAYS: { value: Weekday; label: string }[] = [
  { value: "sunday", label: "Sun" },
  { value: "monday", label: "Mon" },
  { value: "tuesday", label: "Tue" },
  { value: "wednesday", label: "Wed" },
  { value: "thursday", label: "Thu" },
  { value: "friday", label: "Fri" },
  { value: "saturday", label: "Sat" },
];

const DAYS = Array.from({ length: 31 }, (_, i) => ({ value: i + 1, label: String(i + 1) }));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_CHIPS = MONTHS.map((label, i) => ({ value: i + 1, label }));

function CoinsField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <Field
      label={label}
      value={String(value)}
      onChangeText={(text) => onChange(Number(text.replace(/\D/g, "")) || 0)}
      keyboardType="number-pad"
    />
  );
}

function RemoveX({ label, onPress }: { label: string; onPress: () => void }) {
  const styles = useStyles(makeStyles);
  return (
    <Tappable
      onPress={onPress}
      style={styles.remove}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={styles.removeText}>✕</Text>
    </Tappable>
  );
}

function TimeInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const styles = useStyles(makeStyles);
  const t = useTheme();
  const reveal = useRevealFocused();
  return (
    <TextInput
      style={styles.timeInput}
      value={value}
      onChangeText={onChange}
      placeholder="HH:MM"
      placeholderTextColor={t.colors.muted}
      keyboardType="numbers-and-punctuation"
      maxLength={5}
      onFocus={reveal}
    />
  );
}

function TimesEditor({
  times,
  onChange,
}: {
  times: string[];
  onChange: (times: string[]) => void;
}) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.times}>
      <Text style={styles.label}>Times (24-hour, like 09:00)</Text>
      {times.map((time, index) => (
        <View key={index} style={styles.timeRow}>
          <TimeInput
            value={time}
            onChange={(text) => onChange(times.map((t, i) => (i === index ? text : t)))}
          />
          {times.length > 1 && (
            <RemoveX
              label="Remove this time"
              onPress={() => onChange(times.filter((_, i) => i !== index))}
            />
          )}
        </View>
      ))}
      <Button title="+ Add a time" kind="secondary" onPress={() => onChange([...times, "21:00"])} />
    </View>
  );
}

/** A date (DD-MM-YYYY) and a time (HH:MM) side by side, with a hint below when they're wrong. */
function WhenRow({
  value,
  onChange,
  onRemove,
  optional = false,
}: {
  value: When;
  onChange: (value: When) => void;
  onRemove?: () => void;
  /** An empty date is allowed and means no limit. */
  optional?: boolean;
}) {
  const styles = useStyles(makeStyles);
  const t = useTheme();
  const reveal = useRevealFocused();
  const empty = value.date.trim() === "";
  const day = readDate(value.date);
  const problem =
    empty && !optional
      ? "Write a date, like 11-12-2026."
      : !empty && !day
        ? "Write the date like 11-12-2026 (day-month-year)."
        : !empty && !readTime(value.time)
          ? "Write the time like 09:00."
          : null;
  return (
    <View style={styles.times}>
      <View style={styles.timeRow}>
        <TextInput
          style={[styles.timeInput, styles.dateInput]}
          value={value.date}
          onChangeText={(date) => onChange({ ...value, date })}
          placeholder="DD-MM-YYYY"
          placeholderTextColor={t.colors.muted}
          keyboardType="numbers-and-punctuation"
          maxLength={10}
          onFocus={reveal}
        />
        <TimeInput value={value.time} onChange={(time) => onChange({ ...value, time })} />
        {onRemove && <RemoveX label="Remove this date and time" onPress={onRemove} />}
      </View>
      {problem ? (
        <Text style={styles.problem}>{problem}</Text>
      ) : day ? (
        <Text style={styles.hint}>{`${MONTHS[day[1] - 1]} ${day[2]}, ${day[0]}`}</Text>
      ) : (
        optional && <Text style={styles.hint}>No date: no limit.</Text>
      )}
    </View>
  );
}

const showWhen = (when: When) => (when.date.trim() === "" ? null : `${when.date} ${when.time}`);

const FREQUENCIES: { value: AllowanceSchedule["frequency"]; label: string }[] = [
  { value: "hourly", label: "Hourly" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
  { value: "specific", label: "Specific" },
];

/** Just the kind, like "Weekly", or "Specific (3)" with how many dates and times. */
function howOften(schedule: DraftSchedule): string {
  const label = FREQUENCIES.find((f) => f.value === schedule.frequency)?.label ?? "";
  return schedule.frequency === "specific" ? `${label} (${schedule.moments.length})` : label;
}

const MINUTE_CHIPS = Array.from({ length: 12 }, (_, i) => ({ value: i * 5, label: `:${pad(i * 5)}` }));

/** Whether it pays right now: switched on and not ended. */
const active = (allowance: DraftAllowance) => allowance.enabled && !allowance.ended;

const EVERYONE = "\u0000everyone"; // can't be a username

/** Everyone, or the chosen people. Choosing everyone one by one is the same as Everyone. */
function WhoGetsIt({
  recipients,
  members,
  onChange,
}: {
  recipients: string[] | null | undefined;
  members: Member[];
  onChange: (recipients: string[] | null) => void;
}) {
  const styles = useStyles(makeStyles);
  const everyone = recipients == null;
  const chosen = everyone ? members.map((m) => m.username) : recipients;
  const count = members.filter((m) => chosen.includes(m.username)).length;
  const percent = Math.round((count / members.length) * 100);

  function change(selected: string[]) {
    const pressedEveryone = selected.includes(EVERYONE) !== everyone;
    if (pressedEveryone) return onChange(everyone ? [] : null);
    const people = selected.filter((s) => s !== EVERYONE);
    onChange(members.every((m) => people.includes(m.username)) ? null : people);
  }

  return (
    <Foldable
      title={`Who gets it: ${percent}% (${count})`}
    >
      <Chips
        multiple
        options={[
          { value: EVERYONE, label: "Everyone", bold: true },
          ...members.map((m) => ({ value: m.username, label: m.display_name })),
        ]}
        selected={everyone ? [EVERYONE, ...chosen] : chosen}
        onChange={change}
      />
      {everyone ? (
        <Body>Everyone, including people who join later.</Body>
      ) : chosen.length === 0 ? (
        <Text style={styles.problem}>Pick at least one person.</Text>
      ) : (
        <Body>Only them. People who join later don’t get it.</Body>
      )}
    </Foldable>
  );
}

function HowOften({
  schedule,
  onChange,
}: {
  schedule: DraftSchedule;
  onChange: (changes: Partial<DraftSchedule>) => void;
}) {
  // Yearly: one day of the year, picked as a month and a date.
  const yearly = schedule.dates?.[0] ?? "12-11";
  const setYearly = (month: number, date: number) =>
    onChange({ dates: [`${pad(month)}-${pad(date)}`] });
  const { moments } = schedule;
  const setMoments = (changed: When[]) => onChange({ moments: changed });

  return (
    <Foldable title={`How often: ${howOften(schedule)}`}>
      <Chips
        options={FREQUENCIES}
        selected={[schedule.frequency]}
        onChange={([frequency]) =>
          onChange(
            frequency === "specific" && moments.length === 0
              ? { frequency, moments: [{ date: today(), time: "09:00" }] }
              : frequency === "hourly" && !schedule.minutes?.length
                ? { frequency, minutes: [0] }
                : { frequency },
          )
        }
      />
      {schedule.frequency === "hourly" && (
        <>
          <Chips
            label="Minutes past each hour"
            multiple
            options={MINUTE_CHIPS}
            selected={schedule.minutes ?? []}
            onChange={(minutes) => onChange({ minutes })}
          />
          <Body>Every hour, day and night, at these minutes.</Body>
        </>
      )}
      {schedule.frequency === "weekly" && (
        <Chips
          label="Which days"
          multiple
          options={WEEKDAYS}
          selected={schedule.weekdays}
          onChange={(weekdays) => onChange({ weekdays })}
        />
      )}
      {schedule.frequency === "monthly" && (
        <>
          <Chips
            label="Which dates"
            multiple
            options={DAYS}
            selected={schedule.days}
            onChange={(days) => onChange({ days })}
          />
          <Body>A date a month doesn’t have, like the 31st, means its last day.</Body>
        </>
      )}
      {schedule.frequency === "yearly" && (
        <>
          <Chips
            label="Which month"
            options={MONTH_CHIPS}
            selected={[Number(yearly.slice(0, 2))]}
            onChange={([month]) => setYearly(month, Number(yearly.slice(3)))}
          />
          <Chips
            label="Which date"
            options={DAYS}
            selected={[Number(yearly.slice(3))]}
            onChange={([date]) => setYearly(Number(yearly.slice(0, 2)), date)}
          />
        </>
      )}
      {schedule.frequency === "specific" ? (
        <SpecificEditor moments={moments} onChange={setMoments} />
      ) : (
        schedule.frequency !== "hourly" && (
          <TimesEditor times={schedule.times} onChange={(times) => onChange({ times })} />
        )
      )}
      <Body>Times and dates are in the market’s time zone.</Body>
    </Foldable>
  );
}

function SpecificEditor({
  moments,
  onChange,
}: {
  moments: When[];
  onChange: (moments: When[]) => void;
}) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.times}>
      <Text style={styles.label}>On date:</Text>
      {moments.map((moment, index) => (
        <WhenRow
          key={index}
          value={moment}
          onChange={(changed) => onChange(moments.map((m, i) => (i === index ? changed : m)))}
          onRemove={
            moments.length > 1 ? () => onChange(moments.filter((_, i) => i !== index)) : undefined
          }
        />
      ))}
      <Button
        title="+ Add a date and time"
        kind="secondary"
        onPress={() => onChange([...moments, { date: moments.at(-1)?.date ?? today(), time: "21:00" }])}
      />
    </View>
  );
}

function rangeTitle(range: DraftRange): string {
  return `From ${showWhen(range.start) ?? "always"} until ${showWhen(range.end) ?? "no end"}`;
}

function ValidityRanges({
  periods,
  ended,
  onChange,
}: {
  periods: DraftRange[];
  ended: boolean;
  onChange: (periods: DraftRange[]) => void;
}) {
  const styles = useStyles(makeStyles);
  const change = (key: string, changes: Partial<DraftRange>) =>
    onChange(periods.map((p) => (p.key === key ? { ...p, ...changes } : p)));
  return (
    <Foldable title={`Validity ranges (${periods.length})`}>
      <Body>
        {periods.length === 0
          ? "None: it’s always valid. Add a range to pay only from or until an exact time."
          : "It pays only inside these ranges. When the last one ends, it stops but stays here."}
      </Body>
      {ended && (
        <Text style={styles.problem}>
          It has ended, so it’s off. Add or change a range to start it again.
        </Text>
      )}
      {periods.map((range) => (
        <Foldable key={range.key} title={rangeTitle(range)} startOpen={range.key.startsWith("new-r")}>
          <Text style={styles.label}>From:</Text>
          <WhenRow value={range.start} onChange={(start) => change(range.key, { start })} optional />
          <Text style={styles.label}>Until:</Text>
          <WhenRow value={range.end} onChange={(end) => change(range.key, { end })} optional />
          <Button
            title="Remove this range"
            kind="secondary"
            onPress={() => onChange(periods.filter((p) => p.key !== range.key))}
          />
        </Foldable>
      ))}
      <Button
        title="+ Add a range"
        kind="secondary"
        onPress={() =>
          onChange([
            ...periods,
            {
              key: `new-r${nextKey++}`,
              // Starts now: nothing before an allowance is saved is ever paid anyway.
              start: { date: today(), time: timeNow() },
              end: { date: "", time: "23:59" },
            },
          ])
        }
      />
    </Foldable>
  );
}

/** A button that asks for a second tap before it does anything. */
function ConfirmButton({ title, onConfirm }: { title: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
  return armed ? (
    <Button title="Tap again to remove" kind="bad" onPress={onConfirm} />
  ) : (
    <Button title={title} kind="secondary" onPress={() => setArmed(true)} />
  );
}

function AllowanceEditor({
  value,
  members,
  currency,
  onChange,
  onRemove,
}: {
  value: DraftAllowance;
  currency: string;
  /** The market's members, to choose who gets it (none yet when creating a market). */
  members: Member[];
  onChange: (value: DraftAllowance) => void;
  onRemove: () => void;
}) {
  const set = (changes: Partial<DraftAllowance>) => onChange({ ...value, ...changes });

  return (
    <Foldable
      title={`${value.name || "New allowance"} · ${value.amount} ${currency}`.trim()}
      startOpen={!value.id}
    >
      <Field
        label="Name (shown on each payment)"
        value={value.name}
        onChangeText={(name) => set({ name })}
        placeholder="e.g. Pocket money"
      />
      <Toggle label="On" value={value.enabled} onChange={(enabled) => set({ enabled })} />
      <CoinsField
        label="Amount each time"
        value={value.amount}
        onChange={(amount) => set({ amount })}
      />
      <HowOften
        schedule={value.schedule}
        onChange={(changes) => set({ schedule: { ...value.schedule, ...changes } })}
      />
      {members.length > 0 && (
        <WhoGetsIt
          recipients={value.recipients}
          members={members}
          onChange={(recipients) => set({ recipients })}
        />
      )}
      <ValidityRanges
        periods={value.periods}
        ended={value.ended ?? false}
        onChange={(periods) => set({ periods })}
      />
      <ConfirmButton title="Remove this allowance" onConfirm={onRemove} />
    </Foldable>
  );
}

export function MarketSettingsForm({
  value,
  onChange,
  currency,
  members = [],
}: {
  value: SettingsDraft;
  onChange: (value: SettingsDraft) => void;
  /** The market's currency name, shown with amounts. */
  currency: string;
  /** The market's members, for choosing who gets an allowance. */
  members?: Member[];
}) {
  const set = (changes: Partial<SettingsDraft>) => onChange({ ...value, ...changes });
  const setAllowances = (allowances: DraftAllowance[]) => set({ allowances });

  const inactive = value.allowances.filter((a) => !active(a)).length;
  const allowancesTitle =
    `Allowances (${value.allowances.length})` + (inactive > 0 ? ` (${inactive} inactive)` : "");

  function addAllowance() {
    setAllowances([
      ...value.allowances,
      {
        key: newKey(),
        name: "",
        amount: 0,
        enabled: true,
        schedule: defaultSchedule,
        periods: [],
      },
    ]);
  }

  return (
    <Foldable title="Settings">
      <Foldable title="General">
        <CoinsField
          label="Starting amount (coins each new member gets)"
          value={value.starting_amount}
          onChange={(starting_amount) => set({ starting_amount })}
        />
        <TimeZonePicker value={value.time_zone} onChange={(time_zone) => set({ time_zone })} />
        <Toggle
          label="Members can send coins to each other"
          value={value.transfers_enabled}
          onChange={(transfers_enabled) => set({ transfers_enabled })}
        />
      </Foldable>

      <Foldable title={allowancesTitle}>
        <Body>
          Coins members get on a schedule: hourly, daily, weekly, monthly, yearly, or on specific
          dates.
          Add as many as you like.
        </Body>
        {value.allowances.map((allowance) => (
          <AllowanceEditor
            key={allowance.key}
            value={allowance}
            members={members}
            currency={currency}
            onChange={(changed) =>
              setAllowances(value.allowances.map((a) => (a.key === allowance.key ? changed : a)))
            }
            onRemove={() => setAllowances(value.allowances.filter((a) => a.key !== allowance.key))}
          />
        ))}
        <Button title="+ Add an allowance" kind="secondary" onPress={addAllowance} />
      </Foldable>

      <Foldable title="Store">
        <DurationPicker
          label="Time to contest a cancellation"
          seconds={value.contest_window_seconds}
          onChange={(contest_window_seconds) => set({ contest_window_seconds })}
          min={10}
          max={30 * 86400}
        />
        <Body>
          When a buyer cancels after a missed deadline, the seller has this long to say it was done.
          Then it goes to court. If they don’t, the buyer gets a full refund.
        </Body>
      </Foldable>

      <Foldable title="Limits">
        <CoinsField
          label="Price to edit limits"
          value={value.limits_edit_price}
          onChange={(limits_edit_price) => set({ limits_edit_price })}
        />
        <Body>
          Each member lists what’s never allowed for them. Setting it the first time and the first
          edit after that are free. After that, each edit that adds or changes something costs this
          much, and the coins vanish. Removing lines is always free.
        </Body>
      </Foldable>
    </Foldable>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    label: { fontSize: 14, fontFamily: t.fonts.bold, color: t.colors.text },
    hint: { fontSize: 13, fontFamily: t.fonts.regular, color: t.colors.muted },
    problem: { fontSize: 13, fontFamily: t.fonts.regular, color: t.colors.bad },
    times: { gap: 8 },
    timeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    timeInput: {
      fontFamily: t.fonts.regular,
      borderWidth: 1,
      borderColor: t.colors.border,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
      fontSize: 16,
      width: 90,
      color: t.colors.text,
    },
    dateInput: { width: 130 },
    remove: { padding: 8 },
    removeText: { fontFamily: t.fonts.regular, fontSize: 18, color: t.colors.muted },
  });
