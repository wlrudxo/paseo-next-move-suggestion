import { useEffect, useState } from "react";
import { View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { Badge } from "./status";

export const lit = {
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 14 14" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.3">' +
    '<path d="M4.9 9.1C4.9 7.6 3.1 7.2 3.1 4.9a3.9 3.9 0 1 1 7.8 0c0 2.3-1.8 2.7-1.8 4.2Z" fill="#ffe183" stroke="#a4680b"/>' +
    '<path d="M5.2 11h3.6M6.1 13h1.8" stroke="currentColor"/></svg>',
};

function mark(fill: string, path: string) {
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="${fill}"/><path d="${path}" stroke="#fff" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>` };
}
const marks = {
  suggested: mark("#0d815b", "M2.5 5.1 4.3 7 7.6 3.3"),
  none: mark("#696972", "M2.7 5h4.6"),
  error: mark("#bd394c", "M5 2.5v2.9 M5 7.6v.1"),
  busy: { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M5 1a4 4 0 1 1-4 4" fill="none" stroke="#4480e9" stroke-linecap="round" stroke-width="1.8"/></svg>' },
};

function Spinner() {
  const [angle, rotate] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => rotate(a => (a + 30) % 360), 80);
    return () => clearInterval(timer);
  }, []);
  return <View style={{ transform: [{ rotate: angle + "deg" }] }}><Icon icon={marks.busy} size={10} /></View>;
}

// The host clips the 14px icon inside a 16px slot. Overlay the edge from the pill wrapper.
export function LampBadge({ badge, background }: { badge: Badge; background: string }) {
  return <View pointerEvents="none" accessible={false} style={{
    position: "absolute", left: 20, top: "50%", marginTop: -3, width: 12, height: 12,
    borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: background,
  }}>
    {badge === "busy" ? <Spinner /> : <Icon icon={marks[badge]} size={10} />}
  </View>;
}
