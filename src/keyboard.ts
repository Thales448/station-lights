// Physical layout of the HyperX Alloy Origins Core (ANSI TKL, 87 keys), in key units.
// Index order matches the OpenRGB LED order for this keyboard.

export interface Key { index: number; name: string; x: number; y: number; w: number }

// [name, width, gapBefore] per row, left to right.
type Row = [string, number, number?][];
const ROWS: Row[] = [
  [["Escape", 1], ["F1", 1, 1], ["F2", 1], ["F3", 1], ["F4", 1], ["F5", 1, 0.5], ["F6", 1], ["F7", 1], ["F8", 1],
   ["F9", 1, 0.5], ["F10", 1], ["F11", 1], ["F12", 1], ["Print Screen", 1, 0.25], ["Scroll Lock", 1], ["Pause/Break", 1]],
  [["`", 1], ["1", 1], ["2", 1], ["3", 1], ["4", 1], ["5", 1], ["6", 1], ["7", 1], ["8", 1], ["9", 1], ["0", 1],
   ["-", 1], ["=", 1], ["Backspace", 2], ["Insert", 1, 0.25], ["Home", 1], ["Page Up", 1]],
  [["Tab", 1.5], ["Q", 1], ["W", 1], ["E", 1], ["R", 1], ["T", 1], ["Y", 1], ["U", 1], ["I", 1], ["O", 1], ["P", 1],
   ["[", 1], ["]", 1], ["\\ (ANSI)", 1.5], ["Delete", 1, 0.25], ["End", 1], ["Page Down", 1]],
  [["Caps Lock", 1.75], ["A", 1], ["S", 1], ["D", 1], ["F", 1], ["G", 1], ["H", 1], ["J", 1], ["K", 1], ["L", 1],
   [";", 1], ["'", 1], ["Enter", 2.25]],
  [["Left Shift", 2.25], ["Z", 1], ["X", 1], ["C", 1], ["V", 1], ["B", 1], ["N", 1], ["M", 1], [",", 1], [".", 1],
   ["/", 1], ["Right Shift", 2.75], ["Up Arrow", 1, 1.25]],
  [["Left Control", 1.25], ["Left Windows", 1.25], ["Left Alt", 1.25], ["Space", 6.25], ["Right Alt", 1.25],
   ["Right Fn", 1.25], ["Menu", 1.25], ["Right Control", 1.25], ["Left Arrow", 1, 0.25], ["Down Arrow", 1], ["Right Arrow", 1]],
];

const ROW_Y = [0, 1.25, 2.25, 3.25, 4.25, 5.25];

/** Build key geometry, using the device's LED names to assign indices. */
export function buildLayout(ledNames: string[]): Key[] {
  const byName = new Map(ledNames.map((n, i) => [n.replace(/^Key: /, ""), i]));
  const keys: Key[] = [];
  ROWS.forEach((row, r) => {
    let x = 0;
    for (const [name, w, gap = 0] of row) {
      x += gap;
      const index = byName.get(name);
      if (index !== undefined) keys.push({ index, name, x: x + w / 2, y: ROW_Y[r] + 0.5, w });
      x += w;
    }
  });
  return keys;
}

export const KB_WIDTH = 18.25;
export const KB_HEIGHT = 6.25;

/** Handy key groups for themes. */
export const GROUPS = {
  fRow: ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"],
  numberRow: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
  wasd: ["W", "A", "S", "D"],
  arrows: ["Up Arrow", "Left Arrow", "Down Arrow", "Right Arrow"],
  nav: ["Insert", "Home", "Page Up", "Delete", "End", "Page Down"],
  homeRow: ["A", "S", "D", "F", "G", "H", "J", "K", "L", ";"],
};

/** LED names in this keyboard's OpenRGB order (it matches the row order above), for use without a device. */
export const DEFAULT_LED_NAMES: string[] = ROWS.flat().map(([name]) => name);
