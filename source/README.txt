Penguin Paths 24

Install Node.js 18 or later. Run npm ci in this directory, then build:
  node build.cjs ../index.html
  node build.cjs --materials ../materials.html
  node build.cjs --store ../store.html

The first file is the standalone offline playtest, the second is a playable four-material comparison, and the last is the store-test web resource. The store build excludes the simulated checkout and material comparison tools. The direct Android package uses the standalone playtest. The store projects contain their own copy of the store web resource.

There are 56 stages in seven regions. Each clear earns one to three stars. The shortest solution earns three stars, up to two moves over earns two, and every other clear earns one. Replaying never lowers a layout's best score. An existing best for the same layout gets its rating when read; clears that have no move record retain their completion status.

Saved stage IDs are independent of catalogue numbers. Removed regions and retired layouts keep their records in storage; incompatible runs are directed to a playable board. The four material candidates can be tried from Pause on directional stages in the standalone test. The chosen surface lasts for the session and can be restored to the original. No production material has been selected.

The HTML embeds the images and scripts for offline use. js/ contains gameplay, level data and interface code; art/ contains the editable prop renderers and WebP sprites. check-campaign.cjs rejects overlapping starting positions, removed mechanics and missing primary mechanics during the build.
