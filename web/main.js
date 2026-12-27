// Which part of the page to show. Each part loads its code when it is first needed.
import { both, testnet } from "./network.js";
import { $, el, link, reason, show, toast } from "./ui.js";

const views = [...document.querySelectorAll("[data-view]")];
let leave;

/** If the site was updated while this page was open, the parts that it has not loaded yet have other names by now. */
function renewed({ message }) {
  if (!/dynamically imported module|Importing a module script failed/i.test(message) || Date.now() - sessionStorage.getItem("renewed") < 60_000) return false;
  sessionStorage.setItem("renewed", Date.now());
  location.reload();
  return true;
}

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
    if (!renewed(error)) toast(reason(error));
  }
}

$("#wallet").addEventListener("click", async () => {
  try {
    const { address, chooseWallet, connectWallet } = await import("./wallet.js");
    await (address() ? chooseWallet : connectWallet)();
  } catch (error) {
    toast(reason(error));
  }
});
if (testnet || both) {
  $("#where").hidden = false;
  show($("#where"), testnet
    ? ["This is BNB Testnet: the dollars are play money, and no ZEC arrives. For gas you need a little ", link("https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/", "test BNB"), ". ", both && el("a", { href: "./" }, "Go to BNB Chain")]
    : ["This is BNB Chain, and the money is real. ", el("a", { href: "?testnet#/make" }, "Try it with play money first")]);
}
window.addEventListener("hashchange", route);
route();
