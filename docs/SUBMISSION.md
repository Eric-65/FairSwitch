# FairSwitch: hackathon submission text

Paste-ready answers for the OKX X Layer TapeOut Accelerate form. Every factual claim here has a row in [CLAIMS.md](CLAIMS.md).

**State at submission (2026-12-07):** the circuit, contract and app are finished and the full mainnet flow has been rehearsed on a fork of X Layer mainnet. The mainnet tape-out, registry deploy and demo device are **not yet signed**. This text says so and links nothing that does not exist yet. Once they are live, the addresses go into [`docs/deployments/xlayer-196.json`](deployments/xlayer-196.json) and this file.

---

## 1. One-liner and links

**FairSwitch: pay-as-you-go machines that follow a public rule you can check, and the rule never relocks them once they're paid off.**

- Live app: https://fairswitch-pi.vercel.app
- Try it without a wallet (virtual device): https://fairswitch-pi.vercel.app/device/demo
- GitHub: https://github.com/Eric-65/FairSwitch (the README has a 3-minute walkthrough)

## 2. Product / service

FairSwitch makes the lockout rule of a pay-as-you-go (PAYG) machine public and checkable. The rule is a 19-gate NAND circuit in TapeOut's TAP-02 format, built to run on the public OrderGuard processor on X Layer. It decides:
- when a machine turns on;
- when a grace warning starts;
- when it locks;
- that it never locks again after payoff.

Customers pay in USDT0 on X Layer through the FairSwitchRegistry contract. It sends each payment straight to the operator's wallet and never holds funds. The registry computes each device's status by calling the processor's on-chain `eval()`.

The device downloads the circuit once and pins its keccak256 hash. It then evaluates the same gates locally, so it keeps working offline and refuses a netlist that doesn't match.

"Verify the rule" fetches the circuit from X Layer, checks its hash, runs it in the browser and compares the result with the processor's own `eval()`.

**Status:** the whole flow (mint transistors → tape out → deploy registry → register device → pay in USDT0) has been run against a fork of X Layer mainnet using the real TapeOut contracts. Our circuit returned the correct output for all 64 inputs through the real `eval()`. The mainnet transactions are prepared in the app and waiting for the maintainer's signature. Today the app runs in demo mode: the virtual device uses the real circuit bytes with simulated payments, labelled "demo".

## 3. Target users and how we reach them

**Users**
- **Operators** of PAYG and shared machines: solar home kits, shared freezers and cold storage, e-bike battery swaps, laundry machines, water dispensers. They register devices, set terms once, and receive USDT directly.
- **Their customers**, who pay in small top-ups and want to know the machine won't be cut off unfairly or relocked after they've paid it off.

**Channels**
- The open-source PAYG community, especially teams already using OpenPAYGO, who are used to open tooling.
- PAYG distributors and installers, who sell the hardware and need customers to trust the terms.
- Operators of shared assets (laundry, cold storage, battery swap) who already run per-use billing.
- Crypto-native users who already hold and pay in USDT and want a direct, non-custodial payment.

This is not tied to one country: it works anywhere machines are sold on credit and customers can pay in USDT.

## 4. Revenue model

- **Per-device monthly fee for operators** for the dashboard, device registration and verification tools.
- **A small fee on USDT payments** in a future contract version. The current contract takes no fee: 100% of each payment goes to the operator.
- **Paid setup and firmware integration** for hardware partners who want FairSwitch on their controllers.

## 5. Why users pay and keep using it

- **Customers:** the rule is public and anyone can verify it. After payoff the circuit keeps the relay on: our tests found no relock in any of the 64 input combinations, nor in fuzz tests of the contract.
- **Operators:** trust sells PAYG. Customers are more willing to buy on credit when the lockout terms are fixed and checkable. Payments arrive in USDT straight to the operator's wallet. Disputes are easier to settle because both sides can check the same rule and the same on-chain payment history.
- **Retention:** PAYG runs on a daily or weekly top-up cycle, so customers come back every time they pay, and operators use the dashboard continuously.

## 6. Which TapeOut features we use

- **Processor + circuit:** our lockout rule is a TAP-02 circuit (19 NAND gates, 6 inputs, 3 outputs, 133 bytes) built for the public OrderGuard processor on X Layer. The tape-out is rehearsed on a mainnet fork (`mint` + `tapeout`), and the app's `/golive` page runs it on mainnet.
- **`netlist()` and on-chain `eval()`:**
  - Our decoder matches the live X Layer `eval()` on three existing mainnet circuits (16/16 cases).
  - On the fork, our own circuit matched the real `eval()` for all 64 inputs.
  - The app fetches the netlist from the processor and compares local evaluation with `eval()`.
- **Hash pinning:** the device and the registry pin the netlist's keccak256 hash (`0xd0b1c483…b9b1eb`). `ruleIntact()` checks on chain that the stored netlist still matches.
- **The registry calls `eval()`:** `FairSwitchRegistry.status()` computes a device's state by calling the processor's `eval()` with the device's payment-derived inputs.
- **TAP-02 evaluator:** our own zero-dependency JavaScript implementation. It passes all official TAP-02 test vectors and runs the circuit in the browser. It is written so it can be ported to a microcontroller.

## 7. Addresses (X Layer mainnet, chain 196)

| What | Value |
|---|---|
| TapeOut processor (OrderGuard) | [`0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355`](https://www.oklink.com/x-layer/address/0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355) |
| Netlist hash (keccak256) | `0xd0b1c483d80c233f7b4988ae5cc8029d5b6708610e2b829cbcfbf31248b9b1eb` |
| USDT0 | [`0x779Ded0c9e1022225f8E0630b35a9b54bE713736`](https://www.oklink.com/x-layer/address/0x779Ded0c9e1022225f8E0630b35a9b54bE713736) |
| Demo device ID | `keccak256("fairswitch-demo-001")` = `0x7095d6c81015111a984a851b369166f31693a5d793080f858dec2ef194936d27` |
| Circuit ID, FairSwitchRegistry, transactions | Not on mainnet yet. They will be recorded in [`docs/deployments/xlayer-196.json`](https://github.com/Eric-65/FairSwitch/blob/main/docs/deployments/xlayer-196.json) once signed |

## 8. Honest limits

- **Not yet deployed on mainnet.** Everything above has been run on a fork of X Layer mainnet, against the real TapeOut contracts. The mainnet transactions still need the maintainer's signature.
- **Pinned, not immutable.** TapeOut processors are upgradeable proxies, and the factory isn't sealed. So we don't call the rule immutable. Instead:
  - the device pins the netlist hash and runs its own evaluator;
  - `ruleIntact()` shows on chain whether the stored netlist still matches.
- **A circuit can't stop physical rewiring.** Someone with a screwdriver can bypass any relay. FairSwitch makes the rule fair and verifiable; it doesn't make hardware tamper-proof.
- **Firmware:** today the device is the browser "virtual device", which runs the same evaluator on the real netlist bytes. ESP32 firmware has not been run on hardware.
- **USDT only.** Payments are in USDT0 on X Layer. OKB payments are on the roadmap.
- **Payment-switched relays aren't new** (LNbits switches, OpenPAYGO). What's new here is a public, hash-pinned rule that both the device and the chain evaluate.

## 9. Roadmap

1. Mainnet tape-out, registry and demo device on X Layer: prepared in the app, awaiting signature.
2. ESP32 firmware running the evaluator on real hardware:
   - fetch and pin the netlist;
   - drive the relay;
   - keep OWNED set-only in flash;
   - run offline.
3. OKB payments via a swap into USDT0.
4. OpenPAYGO token compatibility, so existing PAYG devices can adopt the public rule.
5. Payment receipts sent to the operator over TapeOut messaging (TapeSend), if and when it is available on X Layer.
