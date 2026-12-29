import { Settings2 } from "lucide-react";
import { common } from "../../copy/common";
import { useApp, usePrefs } from "../../domain/store";
import type { Quality } from "../../sim/api";
import { IconButton } from "../Button";
import { Segmented, Switch } from "../Choice";
import { Field, Select } from "../Field";
import { Popover } from "../Popover";
import { useUi } from "../settings";
import { Slider } from "../Slider";

const copy = common.settings;
const QUALITIES: Quality[] = ["auto", "low", "medium", "high", "ultra"];

export function SettingsPopover() {
  const prefs = usePrefs();
  const setPrefs = useApp((s) => s.setPrefs);
  const ui = useUi();
  return (
    <Popover
      label={copy.title}
      className="w-84 p-5"
      sheet={copy.title}
      trigger={(props) => (
        <IconButton icon={Settings2} label={copy.title} tooltip={false} {...props} />
      )}
    >
      {() => (
        <div className="flex flex-col gap-4">
          <h2 className="text-lg max-md:hidden">{copy.title}</h2>
          <Segmented
            label={copy.volume}
            showLabel
            fill
            value={prefs.volume}
            onChange={(volume) => setPrefs({ volume })}
            options={[
              { value: "L", label: copy.litres },
              { value: "gal", label: copy.gallons },
            ]}
          />
          <Segmented
            label={copy.length}
            showLabel
            fill
            value={prefs.length}
            onChange={(length) => setPrefs({ length })}
            options={[
              { value: "cm", label: copy.centimetres },
              { value: "in", label: copy.inches },
            ]}
          />
          <Segmented
            label={copy.temperature}
            showLabel
            fill
            value={prefs.temp}
            onChange={(temp) => setPrefs({ temp })}
            options={[
              { value: "C", label: copy.celsius },
              { value: "F", label: copy.fahrenheit },
            ]}
          />
          <Segmented
            label={copy.theme}
            showLabel
            fill
            value={ui.theme}
            onChange={ui.setTheme}
            options={[
              { value: "system", label: copy.themeSystem },
              { value: "light", label: copy.themeLight },
              { value: "dark", label: copy.themeDark },
            ]}
          />
          <div className="border-t border-edge pt-4">
            <Switch label={copy.sound} checked={ui.sound} onChange={ui.setSound} />
            {ui.sound && (
              <Slider
                className="mt-3"
                label={copy.soundVolume}
                min={0}
                max={100}
                step={5}
                value={Math.round(ui.volume * 100)}
                format={(v) => `${v}%`}
                onChange={(v) => ui.setVolume(v / 100)}
              />
            )}
          </div>
          <Field label={copy.quality} hint={copy.qualityHint}>
            {(control) => (
              <Select
                {...control}
                value={ui.quality}
                onChange={ui.setQuality}
                options={QUALITIES.map((value) => ({ value, label: copy.qualityOptions[value] }))}
              />
            )}
          </Field>
        </div>
      )}
    </Popover>
  );
}
