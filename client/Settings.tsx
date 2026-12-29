import { useEffect, useState } from "react";
import { View, Text, TextInput, Pressable } from "react-native";
import { type PluginSurfaceProps, useRpc, useTranslation } from "@getpaseo/plugin/client";
import { efforts, schema, type Preferences } from "../shared/settings";
import { settings } from "../shared/protocol";
import { defaultPrompt, fixedInstructions } from "../shared/prompt";
import { messages } from "./messages";

export function Settings({ theme, layout }: PluginSurfaceProps) {
  const rpc = useRpc(settings);
  const { t } = useTranslation(messages);
  const [values, setValues] = useState<Preferences>();
  const [error, setError] = useState("");
  const [attempt, reload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [showFixed, setShowFixed] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [pending, setPending] = useState<Omit<Preferences, "turns" | "prompt"> & { turns: string; prompt: string }>();
  useEffect(() => {
    let active = true;
    setError("");
    setValues(undefined);
    setPending(undefined);
    setSaved(false);
    void rpc({}).then(result => {
      if (!active) return;
      if ("error" in result) setError(result.error);
      else { setValues(result.values); setAdvanced(!!result.values.advanced); }
    }, () => { if (active) setError(t("failed")); });
    return () => { active = false; };
  }, [rpc, attempt]);

  const colors = theme.colors;
  const base = theme.fontSize?.base ?? 14;
  const label = { color: colors.foreground, fontSize: base, fontWeight: "600" as const };
  const retry = <Pressable accessibilityRole="button" onPress={() => reload(n => n + 1)}>
    <Text style={label}>{t("retry")}</Text>
  </Pressable>;
  if (!values) return <View style={{ gap: 14 }}>
    <Text style={label}>{error || t("loading")}</Text>
    {error ? retry : null}
  </View>;

  const draft = pending ?? { ...values, prompt: values.prompt ?? defaultPrompt, turns: String(values.turns) };
  const edit = (change: Partial<typeof draft>) => {
    setSaved(false);
    setPending(old => ({ ...(old ?? draft), ...change }));
  };
  const parsed = schema.safeParse({ ...draft, turns: Number(draft.turns) });
  const save = async () => {
    if (!parsed.success || saving || error) return;
    setSaving(true);
    try {
      const result = await rpc({ base: values, values: parsed.data });
      if ("error" in result) setError(result.error);
      else { setValues(result.values); setPending(undefined); setSaved(true); }
    } catch { setError(t("failed")); }
    finally { setSaving(false); }
  };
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
          disabled={saving || draft.prompt === defaultPrompt} onPress={() => edit({ prompt: defaultPrompt })}
          style={{ paddingVertical: 4 }}>
          <Text style={{ ...hint, color: draft.prompt === defaultPrompt ? colors.foregroundMuted : colors.accent }}>
            {t("restore")}
          </Text>
        </Pressable>}
      </View>
      {description && <Text style={hint}>{description}</Text>}
      <TextInput accessibilityLabel={t(key)} value={draft[key]} editable={!saving}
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
            disabled={saving} onPress={() => edit({ effort: e })}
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
    {(!parsed.success || !!error) &&
      <Text accessibilityRole="alert" style={label}>{error ? t("conflict") + " " + error : t("invalid")}</Text>}
    <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
      <Pressable accessibilityRole="button" disabled={!parsed.success || !!error || saving}
        onPress={() => void save()} style={{ ...box, paddingHorizontal: 26, backgroundColor: colors.foreground,
          opacity: parsed.success && !error ? 1 : 0.5 }}>
        <Text style={{ ...label, color: colors.surface0 }}>{saving ? t("saving") : t("save")}</Text>
      </Pressable>
      {saved && <Text style={hint}>{t("saved")}</Text>}
      {error ? retry : null}
    </View>
  </View>;
}
