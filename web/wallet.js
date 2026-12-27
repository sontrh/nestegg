// The visitor's BNB wallet, through the interface every browser wallet offers.
import { createWalletClient, custom, numberToHex } from "viem";
import { chains, connect } from "../js/nest.js";
import { chainId, network, testnet } from "./network.js";
import { $, short } from "./ui.js";

export { network };
export const client = connect(chainId);
let provider, account, shown = "";

export const address = () => account;
/** The accounts that the wallet shows us, the one in use first. It says the same more than once. */
function changed(accounts) {
  if (accounts.join() === shown) return;
  shown = accounts.join();
  account = accounts[0];
  $("#wallet").textContent = account ? short(account) : "Connect wallet";
}

/** Take the first wallet that shows up. If it knows this page from an earlier visit, nobody has to be asked again. */
function meet(found) {
  if (provider || !found) return;
  provider = found;
  provider.on?.("accountsChanged", changed);
  provider.request({ method: "eth_accounts" }).then(changed, () => {});
}
meet(window.ethereum);
window.addEventListener("eip6963:announceProvider", ({ detail }) => meet(detail.provider));
window.dispatchEvent(new Event("eip6963:requestProvider"));

/** A question to the wallet. */
const ask = (method, params) => provider.request({ method, params }).catch((error) => {
  throw error.code === -32002 ? new Error("Your wallet still waits for an answer to an earlier question. Open it.") : error;
});

/** The address in use, after asking for one if there is none yet. */
export async function connectWallet() {
  if (!provider) throw new Error("No BNB Chain wallet found in this browser. On a phone, open this page inside your wallet's app. The practice needs none.");
  changed(await ask("eth_requestAccounts"));
  const wanted = numberToHex(chainId);
  if (await ask("eth_chainId") !== wanted) {
    try {
      await ask("wallet_switchEthereumChain", [{ chainId: wanted }]);
    } catch (error) {
      if (error.code === 4001) throw error;
      // The words of the public list at chainid.network. About any others, wallets warn their owner.
      const [chainName, symbol] = testnet ? ["BNB Smart Chain Testnet", "tBNB"] : ["BNB Smart Chain Mainnet", "BNB"];
      await ask("wallet_addEthereumChain", [{
        chainId: wanted, chainName, nativeCurrency: { name: symbol, symbol, decimals: 18 },
        rpcUrls: [network.rpc[0]], blockExplorerUrls: [network.explorer],
      }]);
    }
  }
  return account;
}
/** Lets the visitor pick another account. A wallet shows a page only the accounts that were picked for it, so switching
 *  over in the wallet is not enough. */
export async function chooseWallet() {
  await ask("wallet_requestPermissions", [{ eth_accounts: {} }]);
  changed(await ask("eth_accounts"));
  return account;
}

/** Without this, a wallet that is out of gas says so in words that nobody understands. */
async function canPay(price, gas = 0n) {
  if (await client.getBalance({ address: account }) <= gas * price) throw new Error(testnet ? "This wallet has too little test BNB for that. Get some at www.bnbchain.org/en/testnet-faucet" : "This wallet has too little BNB for that.");
}

/** Send a call if a dry run says it works, and wait until it is in a block. The chain moves on in between, so it takes
 *  some more gas along. On BNB Chain the wallet sets the price of gas. On the test network MetaMask would offer ten times
 *  what it costs, so there we say the network's own price and a fifth more. */
export async function send(address, abi, functionName, args = []) {
  await connectWallet();
  const price = (await client.getGasPrice() * 6n) / 5n;
  await canPay(price);
  const what = { account, address, abi, functionName, args }, { request } = await client.simulateContract(what), gas = (await client.estimateContractGas(what) * 13n) / 10n;
  await canPay(price, gas);
  const hash = await createWalletClient({ account, chain: chains[chainId], transport: custom(provider) }).writeContract({ ...request, gas, ...(testnet && { gasPrice: price }) });
  const receipt = await client.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (receipt.status !== "success") throw new Error("The transaction failed.");
  return receipt;
}
