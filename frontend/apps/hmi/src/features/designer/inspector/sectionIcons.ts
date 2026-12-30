import {
  Activity,
  Bell,
  Hand,
  LayoutTemplate,
  Move,
  MousePointerClick,
  Palette,
  Ruler,
  ScanEye,
  SlidersHorizontal,
  StickyNote,
  Tag,
  Thermometer,
  Type,
  Wrench,
  type LucideIcon,
} from "lucide-react";

/** The picture before the title of each group in the properties panel. */
const icons = {
  Name: Tag,
  "Name and type": Tag,
  "Tag and options": SlidersHorizontal,
  Parameters: SlidersHorizontal,
  "Live data": Activity,
  Look: Palette,
  "Project theme": Palette,
  "Project fonts": Type,
  "Colour limits": Thermometer,
  "Position and size": Move,
  Arrange: Move,
  "Show or hide": ScanEye,
  "Click action": MousePointerClick,
  Access: Hand,
  Alarms: Bell,
  Notes: StickyNote,
  Size: Ruler,
  "Screen size": Ruler,
  "Template size": Ruler,
  Template: LayoutTemplate,
  "Page actions": Wrench,
  "Component actions": Wrench,
  "Template actions": Wrench,
} satisfies Record<string, LucideIcon>;

export type SectionTitle = keyof typeof icons;
export const sectionIcon = (title: SectionTitle): LucideIcon => icons[title];
