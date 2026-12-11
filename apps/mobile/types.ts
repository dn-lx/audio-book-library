// A book on the shelf and the icon names used by buttons.

import React from "react";
import Feather from "@expo/vector-icons/Feather";
import { type Book } from "@audio-book-library/core";

export type Entry = {
  book: Book;
  audio: (number | string)[];
  pdf: number | string;
  cover?: number;
};

export type IconName = React.ComponentProps<typeof Feather>["name"];
