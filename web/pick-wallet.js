// Which of the wallets in this browser the page talks to. Somebody may have several, and each of them wants to be
// window.ethereum. So wallets also announce themselves by name (EIP-6963), and their owner picks one.
import { toast } from "./ui.js";

const KEY = "wallet", announced = new Map();
let greet = () => {}, alone;

/** MetaMask, since 13.55, loses the account on a network that a page adds while it is connected. It goes on naming the
 *  account, and refuses everything with it (its issue 47773). Asking for the account once more puts that right. */
const mended = (id, provider) => ({
  /** So with MetaMask, the network had better come first, and the account after it. */
  networkFirst: id === "io.metamask",
  on: (...what) => provider.on?.(...what),
  request: (question) => provider.request(question).catch(async (error) => {
    if (error.code !== 4100 || !["personal_sign", "eth_sendTransaction"].includes(question.method)) throw error;
    toast("Your wallet asks once more whether this page may use it here. Say yes, and it goes on.");
    await provider.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] }).catch((second) => { throw second.code === 4001 ? second : error; });
    return provider.request(question);
  }),
});

window.addEventListener("eip6963:announceProvider", ({ detail: { info, provider } }) => {
  if (!announced.has(info.rdns)) announced.set(info.rdns, { id: info.rdns, name: info.name, icon: info.icon, provider: mended(info.rdns, provider) });
  greet();
});
window.dispatchEvent(new Event("eip6963:requestProvider"));

/** One that does not announce itself counts if it is alone, as inside a wallet's app on a phone. */
const wallets = () => (announced.size ? [...announced.values()] : window.ethereum ? [alone ??= { id: "ethereum", provider: mended("ethereum", window.ethereum) }] : []);
export const several = () => wallets().length > 1;

/** Hands over the wallet that was picked on an earlier visit, as soon as it is there. */
export function fromLastTime(use) {
  let id;
  try { id = localStorage.getItem(KEY); } catch { return; } // this browser keeps nothing
  greet = () => {
    const wallet = wallets().find((each) => each.id === id);
    if (!wallet) return;
    greet = () => {};
    use(wallet.provider);
  };
  greet();
}

/** @returns the wallet that the visitor picks. If there is only one, nobody is asked. If there is none, undefined. */
export async function pickWallet() {
  const all = wallets(), wallet = all.length > 1 ? await choice(all) : all[0];
  try { if (wallet) localStorage.setItem(KEY, wallet.id); } catch { /* then we ask again next time */ }
  return wallet?.provider;
}

const make = (tag, props, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
const choice = (all) => new Promise((resolve, reject) => {
  const dialog = make("dialog", { className: "wallets" }, make("h2", { id: "which-wallet", textContent: "Which wallet?" }), ...all.map((wallet) => {
    const icon = make("img", { alt: "" });
    if (/^data:image\//.test(wallet.icon)) icon.src = wallet.icon;
    return make("button", { type: "button", onclick: () => { resolve(wallet); dialog.close(); } }, icon, wallet.name);
  }));
  dialog.setAttribute("aria-labelledby", "which-wallet");
  dialog.addEventListener("click", ({ target }) => target === dialog && dialog.close()); // beside it
  dialog.addEventListener("close", () => { dialog.remove(); reject(new Error("No wallet was picked.")); });
  document.body.append(dialog);
  dialog.showModal();
});
