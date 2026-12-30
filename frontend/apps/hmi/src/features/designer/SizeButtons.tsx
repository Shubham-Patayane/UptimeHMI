import { Monitor, Smartphone, Tablet, Tv, type LucideIcon } from "lucide-react";
import { previewWidths, type PreviewDevice } from "./previewDevices.ts";

type Choice = {
  key: string;
  title: string;
  label: string;
  icon: LucideIcon;
  pressed: boolean;
  choose: () => void;
};

function IconChoices({ label, choices }: { label: string; choices: Choice[] }) {
  return (
    <div className="sb-seg" role="group" aria-label={label}>
      {choices.map(({ key, title, label: name, icon: Icon, pressed, choose }) => (
        <button
          key={key}
          type="button"
          title={title}
          aria-label={name}
          aria-pressed={pressed}
          onClick={choose}
        >
          <Icon size={15} />
        </button>
      ))}
    </div>
  );
}

const previewDevices = [
  { device: "desktop", name: "Desktop", icon: Monitor },
  { device: "tablet", name: `Tablet · ${previewWidths.tablet} px wide`, icon: Tablet },
  { device: "phone", name: `Phone · ${previewWidths.phone} px wide`, icon: Smartphone },
] as const;

type PreviewProps = { device: PreviewDevice; onChange: (device: PreviewDevice) => void };

/** Shows the page read-only as a tablet or phone does. It never changes the page. */
export function DevicePreview({ device, onChange }: PreviewProps) {
  return (
    <IconChoices
      label="Preview width"
      choices={previewDevices.map(({ device: key, name, icon }) => ({
        key,
        title: `Preview: ${name}`,
        label: `Preview ${name}`,
        icon,
        pressed: key === device,
        choose: () => onChange(key),
      }))}
    />
  );
}

const screenPresets = [
  { name: "Desktop", width: 1280, height: 800, icon: Monitor },
  { name: "Wide", width: 1920, height: 1080, icon: Tv },
  { name: "Tablet", width: 1024, height: 768, icon: Tablet },
  { name: "Mobile", width: 390, height: 844, icon: Smartphone },
] as const;

type Size = { width: number; height: number };

export function ScreenPresets({
  width,
  height,
  onChange,
}: Size & { onChange: (size: Size) => void }) {
  return (
    <IconChoices
      label="Screen size presets"
      choices={screenPresets.map(({ name, width: w, height: h, icon }) => ({
        key: name,
        title: `${name} · ${w} × ${h}`,
        label: `${name} ${w} × ${h}`,
        icon,
        pressed: w === width && h === height,
        choose: () => onChange({ width: w, height: h }),
      }))}
    />
  );
}
