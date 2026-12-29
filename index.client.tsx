import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Suggestion } from "./client/Suggestion";
import { Settings } from "./client/Settings";
import { id, name } from "./shared/identity";

export default function contribute(client: PluginClientContext) {
  const removePill = client.addComposerPillItem({
    id, title: name,
    Component: props => <Suggestion key={props.host.id + "/" + props.agentId} {...props} />,
  });
  const removeSettings = client.addSettingsScreen({ id, title: name, icon: "Lightbulb", Component: Settings });
  return () => { removePill(); removeSettings(); };
}
