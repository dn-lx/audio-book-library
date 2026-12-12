// The small round icon button the reading screen draws (label for screen readers, icon, action).
import type { ComponentProps, ReactElement } from "react";
import type Feather from "@expo/vector-icons/Feather";

export type IconButton = (
  label: string,
  icon: ComponentProps<typeof Feather>["name"],
  action: () => void,
  disabled?: boolean,
) => ReactElement;
