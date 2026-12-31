# TRACE design

**The idea:** every request leaves a trace. One line runs through nodes, from the message to the result. It is the logo, the hero scene and the "how it works" page of the site. In the panel the line does a different real job on every page. Use it where something really travels, never as decoration.

The site is built on the [cloudflare-design-landing](https://github.com/mathofdynamic/cloudflare-design-landing) skill. The panel has its own design, described here.

## Constants

- **Colour:** white or near-black ground, one blue (`#1a56f0`, `#2a66ff` in dark). Orange means "waiting for a person" or "at risk", green "good" or "live", red "stuck" or "didn't work". Nothing else of ours is coloured; the logos of the products bring the rest.
- **Type:** site headings Archivo, text Geist; panel Inter; Persian always IRANSansX D4 (four-dot cut), with Vazirmatn when its files are missing. All self-hosted; IRANSansX is a paid font and its files never go in this repository. Persian gets more line height and no tight tracking.
- **Shape:** the site has pill buttons and square flush cells with corner nodes. The panel has 10px controls and 14px surfaces, never pills.
- **Light:** comes from above. The main button is lit along its top edge and the light follows the pointer. Menus, search and the phone's bar are glass with real blur; a window puts the page behind it out of focus.
- **Icons:** `ui/icon.tsx`, 1.6 stroke. Never emoji.
- **Files:** `app/(site)/site.css`, `app/(panel)/panel.css`. The two never load together.

## The panel, page by page

| Page         | Its one idea                                                                                                                  |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Overview     | One sentence you can press, an inbox that is answered in place, and the river: every project is a line through the last weeks |
| Project      | The road to the goal, a station per result; only a person can say it was reached                                              |
| Tasks        | Who is at work now, then results as cards with their pictures                                                                 |
| Conversation | The story along the trace, newest first in view, the answer box always at hand                                                |
| Projects     | A gallery of products with their own logos                                                                                    |
| Reports      | The rhythm: one block is one finished piece of work, under its product's logo                                                 |
| Groups       | Wires from topics to projects; light runs only where something was said                                                       |
| Settings     | Big, calm choices that show what they do                                                                                      |

## Rules

1. **Show it working.** A section demonstrates the product with something that moves and, where it helps, can be touched. No feature lists, no dashboard screenshots.
2. **Motion has three layers:** entrance once (`Reveal`, `.rise`), reaction to hover and press, and a loop that acts out the meaning. Slow enough to follow; leaving is faster than arriving and never snaps. With reduced motion everything rests on its finished frame.
3. **The panel starts with the person.** First what needs an answer, then what is running, then what is done. Answer where you read.
4. **Every state is designed:** loading in the shape of the page, empty with a next step, offline with the last known data, error with a way back.
5. **The phone is its own layout:** places at the thumb, windows from the bottom, targets of 40px and more, lines that turn to run downwards.
6. **Plain words.** Persian the way people speak it (تاپیک، ایجنت، سرور). Say limits openly. Never invent numbers, customers or features.
7. **Mixed languages:** lists line up with the page. A message and everything around it follow the direction of its text. Names inside sentences get `<bdi>`, and hints in empty fields stand where the page begins.

## Lessons from reviews

Each is a wrong reasoning and the rule that replaces it.

- _"Rows in a card are clear enough."_ They are the same face on every page. Give each page one idea nobody could move to another page, and look at its siblings before calling it done.
- _"The number and the chart come from the same data."_ They were filtered differently. Every number and its chart use one list, and a test or a sum by hand proves it.
- _"It fits at 1440."_ Look at 1100, 1440, 1920 and a phone before "ready"; anything drawn in columns takes its size from its column, not from the screen.
- _"A short selector is enough."_ `.wires li` also hit the menu inside a wire. Layout selectors of a list go to its direct children only.
- _"It loads a moment later."_ A letter that turns into a logo is a flicker. What identifies something comes with the page.
- _"Counting up is lively."_ A sentence that says "0 stuck" for a second is false. Only bare totals count up; statements are true in every frame.
- _"Everything may glow and travel."_ Light that runs everywhere says nothing. Motion needs a cause in the data.
