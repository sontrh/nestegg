// Which of the wallets in this browser the page talks to. Somebody may have several, and each of them wants to be
// window.ethereum. So wallets also announce themselves by name (EIP-6963), and their owner picks one.
const KEY = "wallet", announced = new Map();
let greet = () => {};

window.addEventListener("eip6963:announceProvider", ({ detail: { info, provider } }) => {
  announced.set(info.rdns, { id: info.rdns, name: info.name, icon: info.icon, provider });
  greet();
});
window.dispatchEvent(new Event("eip6963:requestProvider"));

/** One that does not announce itself counts if it is alone, as inside a wallet's app on a phone. */
const wallets = () => (announced.size ? [...announced.values()] : window.ethereum ? [{ id: "ethereum", provider: window.ethereum }] : []);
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
