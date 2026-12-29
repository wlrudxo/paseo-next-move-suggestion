import { useState } from "react";
import { View, Text, TextInput, Pressable } from "react-native";
import { type PluginSurfaceProps, type SettingsState, useSettings, useTranslation } from "@getpaseo/plugin/client";
import { efforts, preferences, schema } from "../shared/settings";
import { defaultPrompt, fixedInstructions } from "../shared/prompt";
import { messages } from "./messages";

type Store = SettingsState<typeof schema>;
type Surface = Pick<PluginSurfaceProps, "theme" | "layout">;

export function Settings({ theme, layout }: PluginSurfaceProps) {
  const store = useSettings(preferences);
  const { t } = useTranslation(messages);
  if (store.status !== "ready") return (
    <View style={{ gap: 14 }}>
      <Text style={{ color: theme.colors.foreground, fontSize: theme.fontSize?.base ?? 14 }}>
        {store.status === "loading" ? t("loading") : t("failed")}
      </Text>
      {store.status !== "loading" && <Pressable accessibilityRole="button" disabled={store.saving}
        onPress={() => void (store.status === "invalid" ? store.reset() : store.reload())}>
        <Text style={{ color: theme.colors.foreground, fontSize: theme.fontSize?.base ?? 14 }}>
          {store.status === "invalid" ? t("reset") : t("retry")}
        </Text>
      </Pressable>}
    </View>
  );
  return <Form theme={theme} layout={layout} store={store} />;
}

function Form({ theme, layout, store }: Surface & { store: Store & { status: "ready" } }) {
  const { t } = useTranslation(messages);
  const [showFixed, setShowFixed] = useState(false);
  const [advanced, setAdvanced] = useState(!!store.values.advanced);
  const initial = { ...store.values, prompt: store.values.prompt ?? defaultPrompt, turns: String(store.values.turns) };
  const [pending, setPending] = useState<{ draft: typeof initial; revision: string }>();
  const { draft, revision } = pending ?? { draft: initial, revision: store.revision };
  const [saved, setSaved] = useState(false);
  const edit = (change: Partial<typeof draft>) => {
    setSaved(false);
    setPending(old => ({ draft: { ...(old?.draft ?? initial), ...change }, revision }));
  };
  const parsed = schema.safeParse({ ...draft, turns: Number(draft.turns) });
  const conflict = !saved && revision !== store.revision;
  const save = async () => {
    if (!parsed.success || store.saving || conflict) return;
    if (await store.save(parsed.data, revision)) { setPending(undefined); setSaved(true); }
  };
  const colors = theme.colors;
  const base = theme.fontSize?.base ?? 14;
  const label = { color: colors.foreground, fontSize: base, fontWeight: "600" as const };
  const hint = { color: colors.foregroundMuted, fontSize: theme.fontSize?.sm ?? 13, lineHeight: base + 5 };
  const box = { borderWidth: 1, borderRadius: 8, borderColor: colors.border,
    backgroundColor: colors.surface1, paddingVertical: 10, paddingHorizontal: 12 };
  function toggle(title: string, open: boolean, set: (value: boolean) => void) {
    return <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
      onPress={() => set(!open)} style={{ alignSelf: "flex-start", paddingVertical: 5 }}>
      <Text style={{ ...label, fontSize: base - 1 }}>{open ? "− " : "+ "}{title}</Text>
    </Pressable>;
  }
  function field(key: "prompt" | "documents" | "workspace" | "model" | "turns" | "advanced",
                 description?: string, placeholder?: string) {
    const multiline = key !== "turns" && key !== "model";
    const isPrompt = key === "prompt";
    const invalid = !parsed.success && parsed.error.issues.some(issue => issue.path[0] === key);
    return <View style={{ gap: 6, flexGrow: 1, flexShrink: 1, minWidth: 0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
        <Text style={label}>{key === "advanced" ? t("rules") : t(key)}</Text>
        {isPrompt && <Pressable accessibilityRole="button"
          disabled={store.saving || draft.prompt === defaultPrompt} onPress={() => edit({ prompt: defaultPrompt })}
          style={{ paddingVertical: 4 }}>
          <Text style={{ ...hint, color: draft.prompt === defaultPrompt ? colors.foregroundMuted : colors.accent }}>
            {t("restore")}
          </Text>
        </Pressable>}
      </View>
      {description && <Text style={hint}>{description}</Text>}
      <TextInput accessibilityLabel={t(key)} value={draft[key]} editable={!store.saving}
        autoCapitalize="none" autoCorrect={false} keyboardType={key === "turns" ? "number-pad" : "default"}
        multiline={multiline} placeholder={placeholder} placeholderTextColor={colors.foregroundMuted}
        onChangeText={value => edit({ [key]: value })}
        style={{ ...box, color: colors.foreground, fontSize: base, lineHeight: base + 5,
          borderColor: invalid ? colors.statusDanger : colors.border,
          height: isPrompt ? (layout.compact ? 10 : 12) * (base + 5) + 24 :
            key === "advanced" ? 150 : multiline ? 68 : 44,
          textAlignVertical: multiline ? "top" : "center" }} />
    </View>;
  }
  return <View style={{ gap: layout.compact ? 16 : 20, backgroundColor: colors.surface0 }}>
    <View style={{ gap: 4 }}>
      {field("prompt")}
      {toggle(t("fixed"), showFixed, setShowFixed)}
      {showFixed && <View style={{ gap: 6 }}>
        <Text style={hint}>{t("fixedHint")}</Text>
        <Text selectable style={{ ...box, color: colors.foreground, fontSize: base, lineHeight: base + 5 }}>
          {fixedInstructions}
        </Text>
      </View>}
    </View>
    {field("documents", t("hint"))}
    {field("workspace", t("workspaceHint"), "brief.md\ndocs/brief.md")}
    <View style={{ flexDirection: layout.compact ? "column" : "row", gap: 14 }}>
      {field("model", undefined, t("modelHint"))}
      {field("turns")}
    </View>
    <View style={{ gap: 8 }}>
      <Text style={label}>{t("effort")}</Text>
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
        {efforts.map(e => {
          const active = draft.effort === e;
          return <Pressable key={e} accessibilityRole="radio" accessibilityState={{ checked: active }}
            disabled={store.saving} onPress={() => edit({ effort: e })}
            style={{ ...box, flexGrow: 1, alignItems: "center", backgroundColor: active ? colors.foreground : colors.surface0 }}>
            <Text style={{ color: active ? colors.surface0 : colors.foreground, fontSize: base }}>{t(e)}</Text>
          </Pressable>;
        })}
      </View>
    </View>
    <View style={{ gap: 8 }}>
      {toggle(t("advanced"), advanced, setAdvanced)}
      {advanced && field("advanced", t("advancedHint"))}
    </View>
    <Text style={hint}>{t("privacy")}</Text>
    {(!parsed.success || conflict || store.saveError) &&
      <Text accessibilityRole="alert" style={label}>{parsed.success ? t("conflict") : t("invalid")}</Text>}
    <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
      <Pressable accessibilityRole="button" disabled={!parsed.success || conflict || store.saving}
        onPress={() => void save()} style={{ ...box, paddingHorizontal: 26, backgroundColor: colors.foreground,
          opacity: parsed.success && !conflict ? 1 : 0.5 }}>
        <Text style={{ ...label, color: colors.surface0 }}>{store.saving ? t("saving") : t("save")}</Text>
      </Pressable>
      {saved && <Text style={hint}>{t("saved")}</Text>}
      {(conflict || store.saveError) && <Pressable accessibilityRole="button" onPress={() => {
        setPending(undefined);
        void store.reload();
        setSaved(false);
      }}><Text style={label}>{t("retry")}</Text></Pressable>}
    </View>
  </View>;
}
