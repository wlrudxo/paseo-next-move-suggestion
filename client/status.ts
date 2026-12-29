import type { ViewState } from "../shared/protocol.ts";

import { name } from "../shared/identity.ts";
const en = { suggested: "Draft ready", none: "No suggestion", error: "Check Codex and settings" };
const ko = { suggested: "제안 있음", none: "제안 없음", error: "Codex와 설정을 확인해 주세요" };
export type Badge = keyof typeof en | "busy";

function stamp(at: number) {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function status(state: ViewState | undefined, failed: boolean, responding = false, locale = "en") {
  const korean = locale.split("-")[0] === "ko";
  const names = korean ? ko : en;
  const on = !!state?.enabled;
  const last = on ? state?.last : undefined;
  const badge: Badge | undefined = responding && on ? undefined : failed ? "error" :
    !on ? undefined : state?.busy ? "busy" : state?.current;
  const title = [name + " " + (korean ? (on ? "켜짐" : "꺼짐") : (on ? "on" : "off"))];
  if (failed) title.push(korean ? "상태 연결 오류" : "Connection error");
  else if (badge === "busy") title.push(korean ? "고민 중" : "Thinking");
  else if (on && !badge) title.push(korean ? "대기 중" : "Waiting");
  if (on && state?.settingsError) title.push(state.settingsError);
  if (last) {
    title.push(`${korean ? "마지막 실행" : "Last run"} ${stamp(last.at)} · ${names[last.result]} · ${(last.ms / 1000).toFixed(1)}${korean ? "초" : "s"}`);
  }
  title.push(korean ? (on ? "이 대화에서 끄기" : "이 대화에서 켜기")
    : (on ? "Turn off in this chat" : "Turn on in this chat"));
  return { title: title.join("\n"), badge, on };
}
