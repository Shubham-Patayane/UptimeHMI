import type { CustomProp } from "@uptimehmi/model/screens.ts";

type Common<T> = {
  /** What the engineer reads in the inspector. */
  title: string;
  fallback: T;
  /** Lets the engineer drive this setting from a tag or expression. */
  bindable?: boolean;
};

export type TextField = Common<string> & { hold: "text" };
export type NumberField = Common<number> & { hold: "number"; min?: number; max?: number };
export type FlagField = Common<boolean> & { hold: "flag" };
export type ChoiceField<V extends string = string> = Common<V> & {
  hold: "choice";
  choices: readonly V[];
};
export type Field = TextField | NumberField | FlagField | ChoiceField;
export type Fields = Record<string, Field>;
export type PropsOf<F extends Fields> = { [K in keyof F]: F[K]["fallback"] };

/** Settings an engineer can edit. The designer builds its form from these. */
export const field = {
  text: (options: Omit<TextField, "hold">): TextField => ({ hold: "text", ...options }),
  number: (options: Omit<NumberField, "hold">): NumberField => ({ hold: "number", ...options }),
  flag: (options: Omit<FlagField, "hold">): FlagField => ({ hold: "flag", ...options }),
  choice: <const V extends string>(
    options: Omit<ChoiceField<V>, "hold" | "fallback"> & { fallback: NoInfer<V> },
  ): ChoiceField<V> => ({ hold: "choice", ...options }),
};

function readProp(definition: Field, stored: CustomProp | undefined): CustomProp {
  switch (definition.hold) {
    case "number": {
      // A bound setting arrives as text once it has been formatted for the screen.
      const value = typeof stored === "string" && stored.trim() ? Number(stored) : stored;
      if (typeof value !== "number" || !Number.isFinite(value)) return definition.fallback;
      return Math.min(definition.max ?? Infinity, Math.max(definition.min ?? -Infinity, value));
    }
    case "flag":
      return typeof stored === "boolean" ? stored : definition.fallback;
    case "choice":
      return definition.choices.includes(String(stored)) ? String(stored) : definition.fallback;
    case "text":
      return stored === undefined ? definition.fallback : String(stored);
  }
}

/** Saved settings with every missing or unusable one replaced by its fallback. */
export function readProps<F extends Fields>(
  fields: F,
  stored: Record<string, CustomProp>,
): PropsOf<F> {
  return Object.fromEntries(
    Object.entries(fields).map(([key, definition]) => [key, readProp(definition, stored[key])]),
  ) as PropsOf<F>;
}
