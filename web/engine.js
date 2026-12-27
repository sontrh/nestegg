// The practice page's chain: the contracts of src/, the very same bytecode, run by an EVM inside the page. Only the USDT
// is play money. It sits at the address of the real one.
import { Common, Hardfork, Mainnet } from "@ethereumjs/common";
import { createEVM } from "@ethereumjs/evm";
import { bytesToHex, decodeErrorResult, decodeFunctionResult, encodeAbiParameters, encodeFunctionData, parseAbi } from "viem";
import { nestAbi, nestsAbi, readerAbi, tokenAbi, USDT } from "../js/nest.js";
import { KEY } from "../js/oneclick.js";
import { createAccount, createAddressFromString, createBlock, hexToBytes } from "./ethereumjs.js";

const abi = [...nestAbi, ...nestsAbi, ...readerAbi, ...tokenAbi, ...parseAbi(["function mint(address to, uint256 amount)"])];

export class Garden {
  /** @param code  as hex: the creation code of OneClick and Nests, and the play money as it runs */
  static async open(code, time) {
    const garden = new Garden();
    garden.evm = await createEVM({ common: new Common({ chain: { ...Mainnet, chainId: 56 }, hardfork: Hardfork.Prague }) });
    garden.time = time;
    await garden.evm.stateManager.putCode(createAddressFromString(USDT), hexToBytes(code.playMoney));
    const deploy = async (data, types, values) => (await garden.run({ data: data + encodeAbiParameters(types.map((type) => ({ type })), values).slice(2) })).created;
    garden.reader = await deploy(code.reader, ["bytes32"], [KEY]);
    garden.nests = await deploy(code.nests, ["address", "address"], [garden.reader, USDT]);
    return garden;
  }

  async run({ from = "0x" + "e0".repeat(20), to, data }) {
    const caller = createAddressFromString(from);
    if (!await this.evm.stateManager.getAccount(caller)) await this.evm.stateManager.putAccount(caller, createAccount({ balance: 0n, nonce: 0n }));
    const result = await this.evm.runCall({
      caller, to: to && createAddressFromString(to), data: hexToBytes(data), gasLimit: 40_000_000n, block: createBlock(this.time),
    });
    const { exceptionError, returnValue, executionGasUsed } = result.execResult;
    if (exceptionError) throw Object.assign(new Error(exceptionError.error), { data: bytesToHex(returnValue) });
    return { data: bytesToHex(returnValue), gas: Number(executionGasUsed), created: result.createdAddress?.toString() };
  }

  /** Call a contract. A refusal throws an error whose message is the contract's own word for it. */
  async call(to, functionName, args = [], from) {
    try {
      const { data, gas } = await this.run({ from, to, data: encodeFunctionData({ abi, functionName, args }) });
      return { result: decodeFunctionResult({ abi, functionName, data }), gas };
    } catch (error) {
      if (!error.data || error.data === "0x") throw error;
      const { errorName, args } = decodeErrorResult({ abi, data: error.data });
      throw Object.assign(new Error(errorName), { args });
    }
  }

  read = async (to, functionName, ...args) => (await this.call(to, functionName, args)).result;
  balanceOf = (who) => this.read(USDT, "balanceOf", who);
}
