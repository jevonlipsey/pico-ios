import { useRouter } from "vue-router";

/** Back to the previous screen, or one up when the app started here. */
export function useGoBack() {
  const router = useRouter();
  return () => {
    if (window.history.state?.back) router.back();
    else {
      const parent = router.currentRoute.value.path.split("/").slice(0, -1).join("/");
      router.replace(parent || "/");
    }
  };
}
