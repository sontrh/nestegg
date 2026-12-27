// The visitor's BNB wallet, through the interface every browser wallet offers.
import { createWalletClient, custom, numberToHex } from "viem";
import { chains, connect } from "../js/nest.js";
import { chainId, network, testnet } from "./network.js";
import { $, short } from "./ui.js";

export { network };
export const client = connect(chainId);
let provider = window.ethereum, account;
window.addEventListener("eip6963:announceProvider", ({ detail }) => { provider ??= detail.provider; });
window.dispatchEvent(new Event("eip6963:requestProvider"));

const changed = (accounts) => {
  account = accounts[0];
  $("#wallet").textContent = account ? short(account) : "Connect wallet";
};

/** The address in use, after asking for one if there is none yet. */
export async function connectWallet() {
  if (!provider) throw new Error("No BNB Chain wallet found in this browser. The practice needs none.");
  if (!account) provider.on?.("accountsChanged", changed);
  changed(await provider.request({ method: "eth_requestAccounts" }));
  const wanted = numberToHex(chainId);
  if (await provider.request({ method: "eth_chainId" }) !== wanted) {
    try {
      await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: wanted }] });
    } catch (error) {
      if (error.code === 4001) throw error;
      await provider.request({ method: "wallet_addEthereumChain", params: [{
        chainId: wanted, chainName: network.name, nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
        rpcUrls: [network.rpc[0]], blockExplorerUrls: [network.explorer],
      }] });
    }
  }
  return account;
}

/** Without this, a wallet that is out of gas says so in words that nobody understands. */
async function canPay(gas = 0n) {
  const [has, price] = await Promise.all([client.getBalance({ address: account }), client.getGasPrice()]);
  if (has <= gas * price) throw new Error(testnet ? "This wallet has too little test BNB for that. Get some at www.bnbchain.org/en/testnet-faucet" : "This wallet has too little BNB for that.");
}

/** Send a call if a dry run says it works, and wait until it is in a block. The chain moves on in between, so it takes
 *  some more gas along. */
export async function send(address, abi, functionName, args = []) {
  await connectWallet();
  await canPay();
  const what = { account, address, abi, functionName, args }, { request } = await client.simulateContract(what), gas = (await client.estimateContractGas(what) * 13n) / 10n;
  await canPay(gas);
  const hash = await createWalletClient({ account, chain: chains[chainId], transport: custom(provider) }).writeContract({ ...request, gas });
  const receipt = await client.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (receipt.status !== "success") throw new Error("The transaction failed.");
  return receipt;
}
