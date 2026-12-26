import { isIos, Pocket8 } from "./native";

const SEEN = "pico_copied_link";

/**
 * Whether there is a newly copied link worth offering. iOS only says that it
 * is probably some web address, reading it would show the system's question.
 * Every copied link is offered once.
 */
export async function hasNewCopiedLink(read = isIos ? () => Pocket8.copiedLink() : null) {
  if (!read) return false;
  const { probable, change } = await read().catch(() => ({}));
  if (!probable || localStorage.getItem(SEEN) === String(change)) return false;
  localStorage.setItem(SEEN, String(change));
  return true;
}
