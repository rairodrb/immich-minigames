# Guessr

**Status:** ✓ Fully playable

## Inspiration

The online game [GeoGuessr](https://www.geoguessr.com/): given a photo, guess where on a map it was
taken - and the same idea with "when" instead of "where", or with both at once.

## How to Play

Each round shows one photo, plus up to 4 related ones as extra context, and the player guesses
something about it as closely as possible. It repeats 5 times with different photos and the scores of
the 5 rounds are summed.

## Modes

| Mode | What to guess | Photos shown together | Priority |
|---|---|---|---|
| `geoguessr` | The point on a map where the photo was taken | Within 500 m, same month of any year | Implemented |
| `dateguessr` | The day it was taken, on a zoomable timeline | From the exact same day | Implemented |
| `fullguessr` | Both, confirmed together | Within 500 m, on the exact same day | Implemented |

The timeline looks like a measuring tape: large lines mark years, medium lines mark months, small
lines mark days. Scrolling zooms in or out so the exact day can be located precisely.

Guessing only the country, city, year or month are lower-priority ideas for later. See
[docs/TODO/ROADMAP.md](../TODO/ROADMAP.md) for when future modes are planned.

## Scoring & Game End

- A round is worth up to 5000 points and decays exponentially with the error:
  - `geoguessr`: full score within 1 km, then decays with the distance (1500 km scale).
  - `dateguessr`: full score on the exact day, then decays with the days off (500 days scale).
  - `fullguessr`: place and date are scored as above and worth half the round each.
- `has_next_round()`: a new round is created until round 5 is reached; on the 5th round, the game ends.
  A bad guess never ends the game early.
- Rounds, maximum, extra photos and the decay parameters are admin-configurable per mode.

## Daily

Each mode has its own daily challenge. Its 5 rounds are all pre-generated once for the day and
replayed by the same game class a normal game uses, instead of querying Immich.
