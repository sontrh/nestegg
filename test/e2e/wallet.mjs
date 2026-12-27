// A wallet in the browser, for the tests. It treats a page the way MetaMask does. An account is shown only after somebody
// agreed to that, in small letters, and the page is told when that changes. Another account that is chosen in the wallet
// is nothing the page hears of. It starts on another network, and does not know ours. Beside it, the browser has a second
// wallet, which has taken window.ethereum and knows no network but its own.
import { numberToHex } from "viem";

/**
 * @param people {account, wallet} each, as the stage makes them. The first one is in use.
 * @param options.chainId the network of the page
 * @param options.client  reads it
 * @param options.sign    if the wallet has a way of its own to sign: (account, message) => signature
 * @returns the wallet. `using` is the account in use, `no` the transactions that its owner refuses, counted from 1. `asked`
 *          is what it was asked for, and `sent` what it sent. `pick` answers the page's question which wallet to take, and
 *          `pickWrong` takes the other one first: `again` is the click that the page needs after that. `forgets` puts it
 *          where a page leaves MetaMask that adds a network while it is connected: it names the account, and refuses to
 *          use it there (MetaMask's issue 47773).
 */
export async function giveWallet(page, people, { chainId, client, sign = (account, raw) => account.signMessage({ message: { raw } }) }) {
  const wallet = { using: 0, no: new Set(), asked: [], sent: [], chain: 1, added: undefined };
  let shown = [], usable = new Set(), count = 0;
  const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
  const visible = () => shown.map((i) => people[i].account.address.toLowerCase());
  const grant = () => { shown = [wallet.using]; usable = new Set([1, wallet.chain]); };
  const who = (from) => (usable.has(wallet.chain) && people[shown[visible().indexOf(from.toLowerCase())]]) || fail(4100, "The requested account and/or method has not been authorized by the user.");
  wallet.forgets = () => usable.delete(chainId);

  async function answer(method, params) {
    wallet.asked.push(method);
    switch (method) {
      case "eth_accounts": return visible();
      case "eth_requestAccounts": if (!shown.length) grant(); return visible();
      case "wallet_requestPermissions": grant(); return [];
      case "eth_chainId": return numberToHex(wallet.chain);
      case "wallet_switchEthereumChain": if (!wallet.added) fail(4902, "Unrecognized chain ID. Try adding the chain using wallet_addEthereumChain first."); // falls through
      case "wallet_addEthereumChain": wallet.added ??= params[0]; wallet.chain = Number(params[0].chainId); return null;
      case "personal_sign": return sign(who(params[1]).account, params[0]);
      case "eth_sendTransaction": {
        const [{ from, to, data, value, gas, gasPrice }] = params, sender = who(from);
        if (wallet.chain !== chainId) fail(-32602, `The wallet is on network ${wallet.chain}.`);
        if (wallet.no.has(++count)) fail(4001, "MetaMask Tx Signature: User denied transaction signature.");
        wallet.sent.push({ from, to, data });
        return sender.wallet.sendTransaction({ to, data, value: value && BigInt(value), gas: gas && BigInt(gas), gasPrice: gasPrice && BigInt(gasPrice) });
      }
      default: return client.request({ method, params });
    }
  }
  const answers = (name) => page.getByRole("dialog", { name: "Which wallet?" }).getByRole("button", { name });
  wallet.pick = () => answers("Test Wallet").click();
  wallet.pickWrong = async (again) => {
    await answers("Lonely Wallet").click();
    await page.getByText(/^This wallet does not come over to .+: It knows only Ethereum\.$/).waitFor();
    await again();
    await wallet.pick();
  };
  await page.exposeFunction("askWallet", async (method, params = []) => {
    try { return { result: await answer(method, params) }; } catch (error) { return { error: { code: error.code, message: error.details ?? error.message } }; }
  });
  await page.addInitScript(() => {
    const listeners = new Set();
    let last = "";
    const ours = {
      async request({ method, params }) {
        const { error, result } = await window.askWallet(method, params);
        if (error) throw Object.assign(new Error(error.message), error);
        if (/^eth_(a|requestA)ccounts$/.test(method) && result.join() !== last) {
          last = result.join();
          listeners.forEach((tell) => tell(result));
        }
        return result;
      },
      on(event, listener) { if (event === "accountsChanged") listeners.add(listener); },
    };
    const lonely = window.ethereum = {
      async request({ method }) {
        if (method === "eth_accounts") return [];
        if (method === "eth_requestAccounts") return [`0x${"5a".repeat(20)}`];
        if (method === "eth_chainId") return "0x1";
        throw Object.assign(new Error("It knows only Ethereum."), { code: 4200 });
      },
      on() {},
    };
    const announce = () => [["Lonely Wallet", lonely, "test.lonely"], ["Test Wallet", ours, "io.metamask"]].forEach(([name, provider, rdns], i) => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", {
      detail: Object.freeze({ info: { uuid: `${i}`, name, rdns, icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'><circle cx='.5' cy='.5' r='.5' fill='gray'/></svg>" }, provider }),
    })));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  });
  return wallet;
}
