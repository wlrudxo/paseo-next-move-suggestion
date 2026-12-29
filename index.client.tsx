import { saveRequest, writeSettings } from "./shared/protocol";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Suggestion } from "./client/Suggestion";
import { Settings } from "./client/Settings";
import { id, name } from "./shared/identity";

export default function contribute(client: PluginClientContext) {
  const unsubscribe = client.subscribe(saveRequest, {}, request => {
    void client.rpc(writeSettings, request).catch(() => {});
  });
  const removePill = client.addComposerPillItem({
    id, title: name,
    Component: props => <Suggestion key={props.host.id + "/" + props.agentId} {...props} />,
  });
  const removeSettings = client.addSettingsScreen({ id, title: name, icon: "Lightbulb", Component: Settings });
  return () => { unsubscribe(); removePill(); removeSettings(); };
}
