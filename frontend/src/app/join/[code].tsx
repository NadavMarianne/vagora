// A code's link opened the app (decision 0032): go to the code, where it's checked and the person
// taps to use it.
import { Redirect, useLocalSearchParams } from "expo-router";

export default function Join() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <Redirect href={{ pathname: "/code", params: { c: code } }} />;
}
