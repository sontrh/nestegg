// The few helpers the practice page needs from ethereumjs.
import { createZeroAddress } from "@ethereumjs/util";

export { createAccount, createAddressFromString, hexToBytes } from "@ethereumjs/util";

/** Just enough of a block for the EVM: the contracts only look at the time. */
export const createBlock = (time) => ({
  header: {
    number: 1n, coinbase: createZeroAddress(), timestamp: BigInt(time), difficulty: 0n, prevRandao: new Uint8Array(32),
    gasLimit: 100_000_000n, baseFeePerGas: 0n, getBlobGasPrice: () => 1n,
  },
});
