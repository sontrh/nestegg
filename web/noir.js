// The visitor's Zcash wallet: NoirWallet, through its own adapter.
import { NoirZcashWalletAdapter } from "@rhea-finance/zcash-wallet-adapter/noir-wallet";
import { el, link } from "./ui.js";

const noir = new NoirZcashWalletAdapter({ network: "mainnet" });
export const NOIR = "https://zknoir.com";

/** Its shielded address, after asking for it. */
export async function shieldedAddress() {
  if (!await noir.detect()) throw new Error("NoirWallet is not in this browser. Install it, or paste a shielded address of any other wallet.");
  return (await noir.connect()).shielded;
}

/** What it can spend, and what has arrived but is too new for that. */
export async function balance() {
  const { shielded, spendable, available } = await noir.getBalance(), free = Number(spendable ?? available ?? shielded);
  return { free, fresh: Math.max(0, Number(shielded) - free) };
}

/** Send ZEC out of the shielded pool. The wallet shows it to its owner first. */
export async function pay(to, amount) {
  if (!noir.isConnected) await shieldedAddress();
  return noir.signAndSendTransaction({ to, amount, fundingSource: "shielded" });
}

export const about = () => el("p.small", "Any wallet with a shielded address will do, such as ", link(NOIR, "NoirWallet"), " in the browser or ", link("https://zodl.com", "Zodl"), " on a phone.");
