import { createRouter, createWebHashHistory } from "vue-router";
import Input from "../views/Input.vue";
import Join from "../views/Join.vue";
import Library from "../views/Library.vue";
import Player from "../views/Player.vue";
import Players from "../views/Players.vue";
import SavesManager from "../views/SavesManager.vue";
import Settings from "../views/Settings.vue";

export default createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    { path: "/", name: "library", component: Library },
    {
      path: "/play",
      name: "player",
      component: Player,
      props: ({ query }) => ({ cart: query.cart, state: query.state }),
    },
    { path: "/settings", name: "settings", component: Settings },
    { path: "/settings/saves", name: "saves", component: SavesManager },
    { path: "/settings/input", name: "input", component: Input },
    { path: "/settings/players", name: "players", component: Players },
    { path: "/join", name: "join", component: Join },
    { path: "/:other(.*)*", redirect: "/" },
  ],
});
