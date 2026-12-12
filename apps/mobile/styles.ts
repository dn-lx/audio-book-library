// All styles of the phone app, built from the chosen colours and look.

import { lookType, type Type } from "./theme";
import { type Colors, type LookId } from "./look";
import { shellStyles } from "./styles/shell-styles";
import { bookCardStyles } from "./styles/book-card-styles";
import { readerStyles } from "./styles/reader-styles";
import { playerStyles } from "./styles/player-styles";
import { sheetStyles } from "./styles/sheet-styles";

export function makeStyles(c: Colors, look: LookId) {
  const f: Type = lookType[look],
    shelf = look === "shelf",
    studio = look === "studio",
    room = look === "room";
  return {
    colors: c,
    ...shellStyles({ c, f, shelf, room }),
    ...bookCardStyles({ shelf, f, room, c, studio }),
    ...readerStyles({ f, c }),
    ...playerStyles({ c, f, studio, room, shelf }),
    ...sheetStyles({ c, f }),
  };
}

/** The stylesheet the screens receive as `s`. */
export type Styles = ReturnType<typeof makeStyles>;
