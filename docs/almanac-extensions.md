# Football Reborn's key in an almanac

An almanac in the [Open Football Almanac](https://github.com/football-reborn/open-football-almanac) format describes football. Three values that only Football Reborn uses go under the game's own key, `footballReborn`, in the `extensions` object of a person's or a club's file. The game reads no other key of `extensions`, and the standard's validator checks nothing inside it. Every one of the three is optional: the game invents what an almanac leaves out.

## The values

| File | Member | Form | What the game does with it |
|---|---|---|---|
| a person | `dnaCode` | Three capital letters, A to Z; no other person holds it. | Every clone of the person carries it in his name: `DSV` gives clones named `Kofi DSV-1`, `Ivo DSV-2`. |
| a club | `cloneName` | A string of 1 to 120 characters, not only spaces; no other club holds it. | The club's name in the Clones view. Its first word is the club's place, from which a missing short name is taken. |
| a club | `cloneShortName` | Two to four capital letters or digits; no other club holds it. | The club's short name in the Clones view, as on the scoreboard. |

A club's file holding two of them:

```json
"extensions": {
  "footballReborn": { "cloneName": "Rovers of the Marsh", "cloneShortName": "ROM" }
}
```

## In the built file

The game reads `build/almanac.json`, which leaves `extensions` out except the members the manifest's `buildExtensions` names. An almanac that gives these values names them in its manifest:

```json
"buildExtensions": { "footballReborn": ["cloneName", "cloneShortName", "dnaCode"] }
```

The build then holds them by member and id, under `extensions.footballReborn.people.dnaCode` and `extensions.footballReborn.clubs.cloneName` and `.cloneShortName`. A member the manifest leaves out does not reach the game, which invents it for every file.

An almanac written before these values left the format holds them at the top of each file. `ofa migrate` moves them under `extensions.footballReborn`, names them in `buildExtensions` and rebuilds the almanac.

## What the game does without them

The values an almanac gives are held first, so an invented value never takes one of them. The same almanac gives the same invented values in every career and on every device.

- **A club with no clone name** takes a Latin name drawn from its id: a place, a stem and an ending such as `Cervanum`, then an epithet such as `Stellarum`. When another club holds the name, the game draws again; after 200 draws it numbers the name.
- **A club with no clone short name** takes three letters of its place that no other club's short name holds: the first three letters, then the first letter with two later ones in order. `Cervanum` gives `CER`.
- **A person with no DNA code** takes three letters of the last word of his known name in the same way: `Velloway` gives `VEL`, or `VEO` when another person holds `VEL`.

## A malformed or repeated value

A value of the wrong form, or one that another file already holds, does not stop the almanac from loading. Of two files holding the same value, the first in code point order of their ids keeps it. The game sets the other value aside and invents one as above. The reader's load report lists each value set aside with its file, its member, the value, the reason (`malformed` or `repeated`) and the value the game used.
