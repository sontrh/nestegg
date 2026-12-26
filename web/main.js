// Which part of the page to show. Each part loads its code when it is first needed.
import { $, reason, toast } from "./ui.js";

const views = [...document.querySelectorAll("[data-view]")];
let leave;

async function route() {
  leave?.();
  leave = undefined;
  const [, name = "", ...more] = location.hash.split("/"), view = name || "home";
  if (!views.some(({ id }) => id === view)) return location.replace("#/");
  views.forEach((node) => { node.hidden = node.id !== view; });
  document.querySelectorAll("nav a").forEach((link) => link.toggleAttribute("aria-current", link.hash === `#/${name}`));
  scrollTo(0, 0);
  try {
    if (view === "practice") leave = (await import("./practice.js")).startPractice($("#play"));
    if (view === "make") leave = await (await import("./make.js")).makePage($("#make-page"));
    if (view === "nest") leave = await (await import("./nest.js")).nestPage($("#nest-page"), ...more);
    if (view === "spend") leave = await (await import("./spend.js")).spendPage($("#spend-page"));
  } catch (error) {
    toast(reason(error));
  }
}

$("#wallet").addEventListener("click", async () => {
  try {
    await (await import("./wallet.js")).connectWallet();
  } catch (error) {
    toast(reason(error));
  }
});
window.addEventListener("hashchange", route);
route();
