// The visitor's BNB wallet, through the interface every browser wallet offers.
import { createWalletClient, custom, getAddress, numberToHex } from "viem";
import { chains, connect } from "../js/nest.js";
import { chainId, network, testnet } from "./network.js";
import { fromLastTime, pickWallet, several } from "./pick-wallet.js";
import { $, short, toast } from "./ui.js";

export { network };
export const client = connect(chainId);
let provider, account, shown = "";

export const address = () => account;
/** The accounts that the wallet shows us, the one in use first. It says the same more than once, and in small letters. */
function changed(accounts) {
  if (accounts.join() === shown) return;
  shown = accounts.join();
  account = accounts[0] && getAddress(accounts[0]);
  $("#wallet").textContent = account ? short(account) : "Connect wallet";
}

/** A question to the wallet. */
const ask = (method, params) => provider.request({ method, params }).catch((error) => {
  throw error.code === -32002 ? new Error("Your wallet still waits for an answer to an earlier question. Open it.") : error;
});
/** From now on the page talks to this wallet, and does not listen to another any more. */
function use(wallet) {
  if (wallet === provider) return;
  provider = wallet;
  provider?.on?.("accountsChanged", (accounts) => wallet === provider && changed(accounts));
}
/** Some wallets do not know every network. The next click asks which one to take again. */
function letGo(error) {
  if (!error.code || error.code === 4001) throw error;
  provider = undefined;
  changed([]);
  throw new Error(`This wallet does not come over to ${network.name}: ${error.message}`);
}
// A wallet that knows this page from an earlier visit says so without asking anybody.
fromLastTime((wallet) => {
  use(wallet);
  ask("eth_accounts").then(changed, () => {});
});

/** The address in use, after asking for one if there is none yet. */
export async function connectWallet() {
  if (!account && several() || !provider) use(await pickWallet());
  if (!provider) throw new Error("No BNB Chain wallet found in this browser. On a phone, open this page inside your wallet's app. The practice needs none.");
  if (!account && provider.networkFirst) await comeOver();
  changed(await ask("eth_requestAccounts"));
  await comeOver();
  return account;
}
/** Not every wallet has more than one account. */
const oneAccount = (error) => { if (![4200, -32601, -32004].includes(error.code)) throw error; };
/** Lets the visitor pick another account, or another wallet. A wallet shows a page only the accounts that were picked for
 *  it, so switching over in the wallet is not enough. MetaMask offers the same ones as before. */
export async function chooseWallet() {
  const before = provider, was = account;
  if (several()) use(await pickWallet());
  try {
    if (provider === before) await ask("wallet_requestPermissions", [{ eth_accounts: {} }]).catch(oneAccount);
    changed(await ask("eth_requestAccounts"));
  } catch (error) {
    use(before);
    throw error;
  }
  if (account === was) toast(`It is still ${short(account)}. In your wallet's window, press the account to pick another.`);
  return account;
}

/** Asks the wallet to come over to our network, if it is on another. */
async function comeOver() {
  const wanted = numberToHex(chainId);
  if (await ask("eth_chainId") === wanted) return;
  try {
    await ask("wallet_switchEthereumChain", [{ chainId: wanted }]);
  } catch (error) {
    if (error.code === 4001) throw error;
    // The words of the public list at chainid.network. About any others, wallets warn their owner.
    const [chainName, symbol] = testnet ? ["BNB Smart Chain Testnet", "tBNB"] : ["BNB Smart Chain Mainnet", "BNB"];
    await ask("wallet_addEthereumChain", [{
      chainId: wanted, chainName, nativeCurrency: { name: symbol, symbol, decimals: 18 },
      rpcUrls: [network.rpc[0]], blockExplorerUrls: [network.explorer],
    }]).catch(letGo);
  }
}

/** Without this, a wallet that is out of gas says so in words that nobody understands. */
async function canPay(price, gas = 0n) {
  if (await client.getBalance({ address: account }) <= gas * price) throw new Error(testnet ? "This wallet has too little test BNB for that. How to get some: docs.bnbchain.org/bnb-smart-chain/developers/faucet" : "This wallet has too little BNB for that.");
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
  // Two blocks more than needed: a public node is many machines, and the next question may go to one that is behind.
  const receipt = await client.waitForTransactionReceipt({ hash, confirmations: 3, timeout: 120_000 });
  if (receipt.status !== "success") throw new Error("The transaction failed.");
  return receipt;
}
