# Fold-and-reveal present: Wrap the Last Present

This table puzzle supports **two to four teams**. Each team gets two things: a **parcel wrapper** (a card net with windows, cut and scored on a Cricut) and an **insert card**. One side of the insert card shows four symbols, the same for every team. The other side, the **letter side**, is different for each team and hidden while they play. Each team's clue names its symbol (in the Christmas hunt, Team Elves has the holly and Team Reindeers the bell). Players line that symbol up with a tick on the wrapper, fold the wrapper round the card and turn it over: the four windows then spell **ENVELOPE**, the answer the app accepts. Any other symbol spells a different Christmas word.

![The parcel wrapper, and the two sides of an insert card](img/parcel-1-pieces.svg)

The Christmas hunt now makes the parcel as a **Folded parcel** puzzle (Builder → Puzzles), so it shows on the checkpoint like any other puzzle, and its files are in each team's pack under Print → Downloads. Any hunt can add one, with its own answers and decoy words. **That puzzle has changed from the kit described below:** its insert is a **97 × 97 mm square** (W 9.7 cm in Design Space), not 60 × 100 mm, and players turn it so their symbol is in the wrapper's marked corner (or at the tick, for wrappers already cut) instead of sliding it. Its symbol side doesn't name or mark any symbol: each team's clue says which is theirs. Follow the steps on the puzzle's card in the Builder (Make it) for those files; two inserts fit on a sheet of A4, one above the other.

The rest of this guide is for the bundled kit files linked here, from older copies of the Christmas hunt.

Design Space measures in centimetres: type **15 × 22.5 cm** for the wrapper, not 150.

## Make one per team

1. **The wrapper.** Upload [the parcel wrapper](../public/printables/christmas-present/christmas-present-net.svg) to Cricut Design Space. Keep it at **150 × 225 mm**. Ungroup its `CUT` and `SCORE` layers. Set `CUT` to **Basic Cut** and `SCORE` to **Score**, then **Attach** them so the four fold lines and the short alignment tick stay in place. Cut opaque A4 cardstock. The four square windows and the round window must be open. For a parcel that looks wrapped, cut it from Christmas card patterned on one side (about 216–250 gsm), **pattern side down** on the mat: the Cricut scores the plain side, which goes inside, and the pattern ends up on the outside of the folded parcel. No patterned card? A Folded parcel puzzle's files under Print → Downloads include six wrapping patterns (candy stripe, polka dot, kraft snowflakes, gold stars, tartan, holly). Print one per team at 100% straight onto A4 plain matte 216–250 gsm card (not vinyl: it cracks on the folds), then cut it printed side down with the wrapper dragged to the middle of the sheet in the mat preview.
2. **The two sides of the insert card.** Print one [symbol side](../public/printables/christmas-present/christmas-present-insert-back.svg) per team, and each team's own letter side: [A · holly](../public/printables/christmas-present/christmas-present-insert-holly.svg), [B · bell](../public/printables/christmas-present/christmas-present-insert-bell.svg), [C · mitten](../public/printables/christmas-present/christmas-present-insert-mitten.svg), [D · snowflake](../public/printables/christmas-present/christmas-present-insert-snowflake.svg). Use A and B for two teams; add C and D as needed. Print all at **100% size**; each is **60 × 100 mm**.
3. **Glue them into the insert card.** Glue each team's letter side to a symbol side, plain backs together, top edges level, so both printed sides face out. Trim to the outside border. Keep the letter sides away from players during setup. Give each team its wrapper and insert card with the **symbol side up**.

   ![Glue a team's letter side behind a symbol side to make its insert card](img/parcel-2-insert.svg)

4. Make one sample and check the matching symbol before preparing the full set. Use the current wrapper and insert cards together. Wrappers cut before 11 December 2026 had their windows mirrored left to right and will not line up: cut them again. Older straight-window wrappers will not line up either. If the windows do not show the expected word, check the print scaling, that the top edges are level, and which two sides were glued together.

## Player action

Lay the wrapper flat with the tick facing up. Put the insert card on the central square, **symbol side up** (letters down). Keep its top edge against the upper fold line and slide it sideways until the symbol your team's clue names sits right under the tick.

![Line the team's symbol up with the tick](img/parcel-3-line-up.svg)

Fold the left and right flaps in, then the bottom flap, then the top flap. Close with a sticker. Turn the parcel over and read the four windows from top to bottom. Enter the word after completing the in-app wrapping mini-game.

![Fold the parcel, turn it over and read ENVELOPE](img/parcel-4-fold-read.svg)

## Host check

The symbol side has four symbols from left to right: holly, bell, mitten, snowflake. Because the two sides are glued back to back, their order is reversed behind them on the letter side.

| Team | Matching symbol → accepted word | Other symbols reveal |
| --- | --- | --- |
| A | Holly → ENVELOPE | Bell → STOCKING, Mitten → SNOWBALL, Snowflake → REINDEER |
| B | Bell → ENVELOPE | Holly → STOCKING, Mitten → SNOWBALL, Snowflake → REINDEER |
| C | Mitten → ENVELOPE | Holly → STOCKING, Bell → SNOWBALL, Snowflake → REINDEER |
| D | Snowflake → ENVELOPE | Holly → STOCKING, Bell → SNOWBALL, Mitten → REINDEER |

The wrapper is a vector cut-and-score template. This repository checks its dimensions and the answer revealed by each symbol in code; make one paper sample before cutting the full set.

The pictures are drawn from the print files by `scripts/parcel-pictures.py`; run `python3 scripts/parcel-pictures.py .` after changing them.
