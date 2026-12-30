# Sounding

**Play it:** https://lucasmasen.github.io/sounding/ (phone or computer, nothing to install)

![Three moments of one drop: the sunlight zone, the twilight zone, and the card at the end](screens.jpg)

A one-thumb game. A diving bell hangs on a cable. **Hold to brake, let go to drop.** Animals swim across below
you in rows; slip between them before the air runs out. Your score is how deep you got.

- Every row you pass gives some air back. A row reached without touching the brake since the last one is a
  "clean drop" and gives more, so the fast, risky way is also the way to last longest.
- Touch an animal, or run out of air, and the drop is over. One tap starts the next.
- The first row is a gift: let go straight away and you fall through it. After that you have to look.
- On a computer: hold the mouse button or `Space` to brake.

## Run it

Use the link above, or open `index.html`. That is all: three small files (about 25 KB), a plain 2D canvas, no
libraries, nothing downloaded, no build step. The best depth is kept in the browser's own storage on your device.

The tests run without a browser:

```bash
node tests/rules.test.js
```

```bash
node tests/page.test.js
```

The first checks the rules (15 tests). The second runs the page's own code against a stand-in for a browser
and checks touches, keys, the frame loop and what is saved (10 tests).

## What is real and what is not

The three zone names and their depths are the ocean's own (sunlight to 200 m, twilight to 1,000 m, midnight
below), and each animal is one that lives in the zone it appears in. Everything else is the game's: how big
and fast the animals are, that they swim in evenly spaced rows, and a bell that falls at 20 to 36 metres a
second.

## Where it stands

A small prototype, built in a day to try out one idea: a whole game on one control, in about 25 KB. It is finished as an
experiment and not being worked on. Measured on 28 December 2026:

- **Round length.** A script that never makes a mistake lasts 25 to 58 seconds (40 on average over 12 seas)
  and always ends by running out of air. One that hesitates 0.4 s at every stop lasts 22 to 39 seconds. These
  are scripts, not people; a person will also hit things.
- **Speed.** In a hidden Chrome on an M4 Pro Mac it held 60 frames a second at 390x844, 320x568, 844x390 and
  1280x720, and the game's own code took about 0.2 ms a frame. It never draws more than about 1.3 million
  pixels. It has not been run on a weak phone.
- **Fairness.** In 498 drops that ended on an animal, the frozen picture shows the bell touching it in 446.
  In the rest there is a sliver of water between them, at most 0.6 m (about 10 pixels on a phone).
- **Not known.** It has hardly been played by people, so whether it is fun is an open question. Sound has not been
  listened to.
  Only Chrome has been tried.
