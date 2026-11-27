# Penguin Paths

A mobile sliding puzzle in development at **Puhing Games**.

A flag sits in the middle of the ice. Swipe straight at it and your penguin sails past. Park a second penguin just beyond the flag, though, and it can catch the first one in exactly the right spot.

**[Download the playtest ZIP](https://github.com/jhlee1020lee/penguin-paths/archive/refs/heads/main.zip)**, extract it, and open the top-level `index.html` in a desktop browser. Choose **Start** for Pip’s first puzzle or **Choose a stage** to explore all 56. The game and artwork fit in that one HTML file and work offline.

<img src="docs/media/catch-at-the-edge.gif" width="340" alt="One penguin catches another on the first flag, then slides down and right to reach the second flag.">

*Stage 04, Catch at the Edge. Two penguins, two flags, three moves.*

## How to play

- **Slide.** Swipe a penguin up, down, left or right. You can also click or tap a penguin and then one of its marked landing spots.
- **Catch.** On plain ice, penguins slide until they reach the edge, a rock or another penguin. A flag counts when a penguin stops on it. It stays there and can catch the next one.
- **Find a shorter route.** Fill every flag to clear the stage. Matching the shortest solution earns three stars. One or two extra moves earn two stars, and any other clear earns one. You can replay a stage and keep your best result.

## Inside the playtest

The current build has **56 stages in seven regions**. Early boards teach you how to stop on open ice. Later, one penguin can hold a pressure plate while another slides through a gate. Cracked ice is safe to cross in one slide, but breaks if you stop on it.

We’re testing how clearly the last region communicates direction. The same tile lets you slide along its grooves and stops you when you cross them. If you try **Stage 49**, we’d like to hear where you expected to stop on your first move and where you actually landed. [Leave playtest feedback](https://github.com/jhlee1020lee/penguin-paths/issues)

## Run or build locally

Open the repository’s `index.html` to play the checked-in build. To try it on a phone, run `python3 -m http.server 3000` from the repository root, then open `http://<computer-local-IP>:3000` on the same Wi-Fi network.

To rebuild the browser game with Node.js 18 or later, run the following from the repository root. The build also validates the campaign layouts.

```sh
cd source
npm ci
node build.cjs ../index.html
```

| Project | Where to start |
| --- | --- |
| Browser game | [Build notes](source/README.txt), [gameplay and level data](source/js), [artwork](source/art) |
| Android | [Direct APK build](source/android-direct/README.txt) or [Android Studio store-test project](mobile/android-store/README.md) |
| iPhone | [Xcode project and simulator instructions](mobile/ios/README.md) |

The native projects are development builds. Purchases and ads are configured for testing. The bundled Bricolage Grotesque and Instrument Serif fonts carry their SIL Open Font License notices in the [game template](source/game.template.html).
