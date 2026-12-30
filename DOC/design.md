# TRACE design

**The idea:** every request leaves a trace. One line runs through nodes, from the message to the result. It is the logo, the hero scene, the "how it works" page and the story of every task in the panel. Use it where something really travels, never as decoration.

Built on the [cloudflare-design-landing](https://github.com/mathofdynamic/cloudflare-design-landing) skill (marketing mode for the site, dashboard mode for the panel). What TRACE adds: dark and light as equals, right to left, Persian type, and motion.

## Constants

- **Colour:** white or near-black ground, one blue (`#1a56f0`, `#2a66ff` in dark). Orange means "waiting for a person", green "shipped", red "didn't work". Nothing else is coloured.
- **Type:** site headings Archivo, text Geist; panel Inter; Persian always IRANSansX D4 (four-dot cut), with Vazirmatn when its files are missing. All self-hosted; IRANSansX is a paid font and its files never go in this repository. Persian gets more line height and no tight tracking.
- **Shape:** the site has pill buttons and square flush cells with corner nodes. The panel has 8px controls and 12px cards.
- **Icons:** `ui/icon.tsx`, 1.6 stroke. Never emoji.
- **Files:** `app/(site)/site.css`, `app/(panel)/panel.css`. The two never load together.

## Rules

1. **Show it working.** A section demonstrates the product with something that moves and, where it helps, can be touched. No feature lists, no dashboard screenshots.
2. **Motion has three layers:** entrance once (`Reveal`, `.rise`), reaction to hover and press, and a loop that acts out the meaning (`useBeats`). Slow enough to follow. Loops pause off screen. With reduced motion, `useBeats` rests on a frame that explains itself.
3. **The panel starts with the person.** First what needs an answer, then what is running, then what is done. Answer where you read.
4. **Every state is designed:** loading (bones), empty with a next step, offline with the last known data, error with a way back.
5. **The phone is its own layout:** places at the thumb, dialogs from the bottom, targets of 44px.
6. **Plain words.** Persian the way people speak it (تاپیک، ایجنت، سرور). Say limits openly. Never invent numbers, customers or features.
7. **Mixed languages:** lists line up with the page, long texts follow their own direction (`dir="auto"`), names inside sentences get `<bdi>`.
