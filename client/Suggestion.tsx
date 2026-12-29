import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Platform, Pressable, Text, useWindowDimensions, View } from "react-native";
import { useAgent, useTranslation, useComposers, useRpc, useSubscription, type PluginComposerPillItemProps } from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import { action, watch, type ViewState } from "../shared/protocol";
import { preview } from "./web";
import { LampBadge, lit } from "./Lamp";
import { messages } from "./messages";
import { status } from "./status";

export function Suggestion({ agentId, layout, theme }: PluginComposerPillItemProps) {
  const { locale } = useTranslation(messages);
  const [viewer] = useState(() => Date.now() + "-" + Math.random());
  const [state, set] = useState<ViewState>();
  const [failed, fail] = useState(false);
  const [fallback, useFallback] = useState(false);
  const anchor = useRef<View>(null);
  const shown = useRef("");
  const [left, setLeft] = useState(0);
  const { width } = useWindowDimensions();
  const rpc = useRpc(action);
  const [composer] = useComposers({ agentId });
  const running = useAgent(agentId, a => a.status === "running");
  const sub = useSubscription(watch, { agentId, viewer }, set);
  const send = useCallback((kind: Parameters<typeof rpc>[0]["kind"]) => {
    void rpc({ agentId, viewer, kind }).then(ok => fail(!ok), () => fail(true));
  }, [agentId, viewer, rpc]);
  const typing = !composer || !!composer.prompt;
  const live = sub.status === "live";
  useEffect(() => {
    if (live) send(typing ? "typing" : "empty");
  }, [typing, live, send]);

  const text = live && !running && !typing && state?.enabled ? state.text : "";
  const inline = Platform.OS === "web" && !layout.compact;
  const clear = useCallback(() => {
    set(s => s && { ...s, text: "" });
    send("dismiss");
  }, [send]);
  const fill = useCallback((next: string) => {
    composer?.setPrompt(next);
    clear();
    void composer?.focus({ selection: { start: next.length, end: next.length } }).catch(() => {});
  }, [composer, clear]);
  const accept = useCallback(() => {
    if (text && !composer?.prompt) fill(text);
  }, [text, composer, fill]);
  // Touch keyboards report no reliable key event, so watch an empty draft become a single space.
  useEffect(() => {
    const last = shown.current;
    shown.current = layout.compact ? text : "";
    if (last && live && !running && state?.enabled && state.text === last && composer?.prompt === " ") fill(last);
  }, [text, composer, layout.compact, fill, live, running, state]);
  useLayoutEffect(() => {
    if (!text || !inline) return;
    // On tab restore the pill can mount one frame before the editor.
    let dispose: (() => void) | undefined;
    const frame = requestAnimationFrame(() => {
      dispose = preview(anchor.current, text, accept, clear);
      useFallback(!dispose);
    });
    return () => { cancelAnimationFrame(frame); dispose?.(); };
  }, [text, inline, accept, clear]);

  const { on, badge, title } = status(state, failed || sub.status === "error", !!running, locale);
  const bubble = !!text && layout.compact;
  return <View ref={anchor} onLayout={e => setLeft(e.nativeEvent.layout.x)} style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 }}>
    <View style={{ flexDirection: "row" }}>
      <ComposerPill icon={on ? lit : "LightbulbOff"} disabled={!live || !state}
        title={title} label="" onPress={() => send(on ? "off" : "on")} />
      {badge && <LampBadge badge={badge} background={theme.colors.surface1} />}
    </View>
    {bubble ? <Pressable onPress={accept} accessibilityRole="button" accessibilityLabel={text} style={{
      // Fill what is left of the one-line rail: 16px margins, the lamp pill and the gap.
      maxWidth: Math.max(180, width - 32 - left - 46), paddingHorizontal: 12, paddingVertical: 5,
      borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface1,
    }}>
      <Text numberOfLines={3} style={{ fontSize: theme.fontSize?.base ?? 14, lineHeight: (theme.fontSize?.base ?? 14) + 4, color: theme.colors.foregroundMuted }}>{text}</Text>
    </Pressable> : text && (!inline || fallback) ? <ComposerPill icon="CornerDownLeft" label={text}
      title={text} onPress={accept} /> : null}
  </View>;
}
