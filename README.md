# Operation: Countertop

![Bounty](https://make.fun/badge/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d.svg)
![Rank](https://make.fun/badge/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d/xiaorong24sm/makefun-fridge-3am/rank.svg)
![Reward](https://make.fun/badge/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d/xiaorong24sm/makefun-fridge-3am/reward.svg)

Entry for [One Image: The Fridge at 3 A.M.](https://make.fun/bounty/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d) on make.fun.

Inside the fridge at 3 a.m., the food is not asleep — it is planning its escape before breakfast. The cheese briefs the crew on the blueprint pinned to the back wall, the egg keeps lookout toward the warm crack of light at the door, the carrot brings a spoon, the jam jar aims the flashlight, and the milk carton stands guard with its arms crossed. One cold blue interior, one warm fridge bulb, and a crew that has clearly rehearsed this. The wall clock, the crescent moon in the window and the drifting Z's say what time it is; the dashed route and the red X say where they are going.

`main.ts` draws the whole picture procedurally, pixel by pixel, with the Node standard library only: no dependencies, no network, and no embedded image data. It renders at 2048x2048 with its own shape primitives (polygons, ellipses, thick lines, radial glows, a tiny 5x7 pixel font), box-downsamples to 1024x1024 for clean outlines, and encodes the PNG itself. Every run writes exactly the same bytes to `entry.png` in the output directory (`$MAKEFUN_OUTPUT_DIR`, default `/output`); nothing is written into the repository, so a read-only checkout works.

Run it with: `node main.ts`
