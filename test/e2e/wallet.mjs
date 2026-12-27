// A wallet in the browser, for the tests. It treats a page the way MetaMask does. An account is shown only after somebody
// agreed to that, in small letters, and the page is told when that changes. Another account that is chosen in the wallet
// is nothing the page hears of. It starts on another network, and does not know ours.
import { numberToHex } from "viem";

/**
 * @param people {account, wallet} each, as the stage makes them. The first one is in use.
 * @param options.chainId the network of the page
 * @param options.client  reads it
 * @param options.sign    if the wallet has a way of its own to sign: (account, message) => signature
 * @returns the wallet. `using` is the account in use, `no` the transactions that its owner refuses, counted from 1. `asked`
 *          is what it was asked for, and `sent` what it sent.
 */
export async function giveWallet(page, people, { chainId, client, sign = (account, raw) => account.signMessage({ message: { raw } }) }) {
  const wallet = { using: 0, no: new Set(), asked: [], sent: [], chain: 1, added: undefined };
  let shown = [], count = 0;
  const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
  const visible = () => shown.map((i) => people[i].account.address.toLowerCase());
  const who = (from) => people[shown[visible().indexOf(from.toLowerCase())]] ?? fail(4100, "The requested account has not been authorized by the user.");

  async function answer(method, params) {
    wallet.asked.push(method);
    switch (method) {
      case "eth_accounts": return visible();
      case "eth_requestAccounts": if (!shown.length) shown = [wallet.using]; return visible();
      case "wallet_requestPermissions": shown = [wallet.using]; return [];
      case "eth_chainId": return numberToHex(wallet.chain);
      case "wallet_switchEthereumChain": if (!wallet.added) fail(4902, "Unrecognized chain ID. Try adding the chain using wallet_addEthereumChain first."); // falls through
      case "wallet_addEthereumChain": wallet.added ??= params[0]; wallet.chain = Number(params[0].chainId); return null;
      case "personal_sign": return sign(who(params[1]).account, params[0]);
      case "eth_sendTransaction": {
        const [{ from, to, data, value, gas, gasPrice }] = params;
        if (wallet.chain !== chainId) fail(-32602, `The wallet is on network ${wallet.chain}.`);
        if (wallet.no.has(++count)) fail(4001, "MetaMask Tx Signature: User denied transaction signature.");
        wallet.sent.push({ from, to, data });
        return who(from).wallet.sendTransaction({ to, data, value: value && BigInt(value), gas: gas && BigInt(gas), gasPrice: gasPrice && BigInt(gasPrice) });
      }
      default: return client.request({ method, params });
    }
  }
  await page.exposeFunction("askWallet", async (method, params = []) => {
    try { return { result: await answer(method, params) }; } catch (error) { return { error: { code: error.code, message: error.details ?? error.message } }; }
  });
  await page.addInitScript(() => {
    const listeners = new Set();
    let last = "";
    window.ethereum = {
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
  });
  return wallet;
}
