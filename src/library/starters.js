const covers = import.meta.glob("../assets/starters/*.png", { eager: true, query: "?url", import: "default" });

/*
 * Games for people who have none yet, downloaded from the BBS when they are
 * chosen. Only carts whose page on the BBS says CC BY-NC-SA 4.0, which allows
 * free apps to share them if the author is named. The covers are theirs too.
 * The revision is part of the id, so what was checked here does not change.
 */
export const STARTERS = [
  { id: "celeste_classic_2-5", name: "Celeste Classic 2", author: "ExOK Games" },
  { id: "crimson_night-7", name: "Crimson Night", author: "Fictionity" },
  { id: "driftmania-5", name: "Driftmania", author: "Max Bize" },
  { id: "birdswithguns-5", name: "Birds With Guns", author: "Yolwoocle & Gouspourd" },
  { id: "cherrybomb-0", name: "Cherry Bomb", author: "Lazy Devs" },
  { id: "uppercasserole_slimeclimb-2", name: "Slimeclimb", author: "uppercasserole" },
  { id: "combopool-0", name: "Combo Pool", author: "NuSan" },
  { id: "air_delivery_1-3", name: "Air Delivery", author: "pianoman373" },
  { id: "terra_nova_pinball-2", name: "Terra Nova Pinball", author: "Matt Sutton" },
].map((game) => ({ ...game, cover: covers[`../assets/starters/${game.id}.png`] }));

export const LICENSE = "https://creativecommons.org/licenses/by-nc-sa/4.0/";
