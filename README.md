# Operation: Countertop

![Bounty](https://make.fun/badge/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d.svg)
![Rank](https://make.fun/badge/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d/xiaorong24sm/makefun-fridge-3am/rank.svg)
![Reward](https://make.fun/badge/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d/xiaorong24sm/makefun-fridge-3am/reward.svg)

Entry for [One Image: The Fridge at 3 A.M.](https://make.fun/bounty/u-nenkmaulana98-ops-one-image-the-fridge-at-3-a-m-fff7da1d) on make.fun.

Inside the fridge at 3 a.m., the food is not asleep — it is planning its escape before breakfast. The cheese briefs the crew on the blueprint, the egg keeps lookout toward the crack of light at the door, the carrot brings a spoon, and the jam jar holds the flashlight. One cold blue shelf, one warm crack of door light, and a crew that has clearly rehearsed this.

`main.ts` (Node, standard library only, no network, no dependencies) writes the single 1024x1024 PNG to `entry.png` in the output directory (`$MAKEFUN_OUTPUT_DIR`, default `/output`). The image is embedded in the program as base64 in a few long lines, so every run writes exactly the same bytes, the checkout may be read-only, and nothing is written into the repository.

Run it with: `node main.ts`
