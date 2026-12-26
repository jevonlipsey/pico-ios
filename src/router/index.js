import { createRouter, createWebHashHistory } from "vue-router";
import Join from "../views/Join.vue";
import Library from "../views/Library.vue";
import Player from "../views/Player.vue";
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
    {
      path: "/settings/:page(controls|screen|players|games|sync|about|input|saves)?",
      name: "settings",
      component: Settings,
      props: ({ params }) => ({ page: params.page || "main" }),
    },
    { path: "/join", name: "join", component: Join },
    { path: "/:other(.*)*", redirect: "/" },
  ],
});
