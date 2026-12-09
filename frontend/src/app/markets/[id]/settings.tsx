import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";

import {
  MarketSettingsForm,
  type SettingsDraft,
  settingsToSend,
  toDraft,
} from "@/components/market-settings-form";
import { Body, Button, ErrorText, Field, Loading, Screen } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { Tip } from "@/lib/tour";
import type { Market, Member } from "@/lib/types";

export default function MarketSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [name, setName] = useState("");
  const [currencyName, setCurrencyName] = useState("");
  const [settings, setSettings] = useState<SettingsDraft | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Member[]>(`/markets/${id}/members`)
      .then(setMembers)
      .catch(() => {});
    api<Market>(`/markets/${id}`)
      .then((market) => {
        setName(market.name);
        setCurrencyName(market.currency_name);
        setSettings(
          toDraft({
            starting_amount: market.starting_amount,
            time_zone: market.time_zone,
            transfers_enabled: market.transfers_enabled,
            contest_window_seconds: market.contest_window_seconds,
            limits_edit_price: market.limits_edit_price,
            allowances: market.allowances,
          }),
        );
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Something went wrong."));
  }, [id]);

  async function save() {
    if (!settings) return;
    setError("");
    try {
      await api<Market>(`/markets/${id}`, {
        method: "PATCH",
        body: { name, currency_name: currencyName, ...settingsToSend(settings) },
      });
      router.back();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
    }
  }

  if (!settings) {
    return (
      <Screen>
        <ErrorText>{error}</ErrorText>
        {!error && <Loading />}
      </Screen>
    );
  }

  return (
    <Screen>
      <Tip id="market-settings" title="Market settings">
        {"Change how this market works, like its currency and allowances: coins everyone gets on a schedule."}
      </Tip>
      <Field label="Market name" value={name} onChangeText={setName} />
      <Field
        label="Currency name (plural, like hearts)"
        value={currencyName}
        onChangeText={setCurrencyName}
      />
      <MarketSettingsForm
        value={settings}
        onChange={setSettings}
        currency={currencyName}
        members={members}
      />
      <Body>Any member can change these. Changing the allowance schedule starts it fresh.</Body>
      <ErrorText>{error}</ErrorText>
      <Button title="Save" onPress={save} />
    </Screen>
  );
}
