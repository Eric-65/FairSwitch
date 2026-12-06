# FairSwitch: hackathon submission text

Paste-ready answers for the OKX X Layer TapeOut Accelerate form. Every factual claim here has a row in [CLAIMS.md](CLAIMS.md). Values marked **(pending)** are filled in from `docs/deployments/xlayer-196.json` once the mainnet steps are signed. Do not submit while any remain.

---

## 1. One-liner and links

**FairSwitch: pay-as-you-go machines that follow a public rule you can check, and can never relock once paid off.**

- Live app: https://fairswitch-pi.vercel.app
- GitHub: https://github.com/Eric-65/FairSwitch

## 2. Product / service

FairSwitch makes the lockout rule of a pay-as-you-go (PAYG) machine public and checkable. The rule (when a machine turns on, when a grace warning starts, when it locks, and that it never locks again after payoff) is a 19-gate NAND circuit taped out on a TapeOut processor on X Layer. Customers pay in USDT0 on X Layer through the FairSwitchRegistry contract, which sends each payment straight to the operator's wallet and never holds funds. The device controller downloads the circuit once, pins its keccak256 hash, and evaluates the same gates locally, so it keeps working offline and refuses a netlist that doesn't match. Anyone can press "Verify the rule" to fetch the circuit from X Layer, check its hash, run it in the browser and compare the result with the processor's own on-chain `eval()`.

## 3. Target users and how we reach them

**Users**
- **Operators** of PAYG and shared machines: solar home kits, shared freezers and cold storage, e-bike battery swaps, laundry machines, water dispensers. They register devices, set terms once, and receive USDT directly.
- **Their customers**, who pay in small top-ups and want to know the machine won't be cut off unfairly or relocked after they've paid it off.

**Channels**
- The open-source PAYG community, especially teams already using OpenPAYGO, who are used to open tooling.
- PAYG distributors and installers, who sell the hardware and need customers to trust the terms.
- Operators of shared assets (laundry, cold storage, battery swap) who already run per-use billing.
- Crypto-native users who already hold and pay in USDT and want a direct, non-custodial payment.

This is not tied to one country: anywhere machines are sold on credit and customers can pay in USDT.

## 4. Revenue model

- **Per-device monthly fee for operators** for the dashboard, device registration and verification tools.
- **A small fee on USDT payments** in a future contract version. The current contract takes no fee: 100% of each payment goes to the operator.
- **Paid setup and firmware integration** for hardware partners who want FairSwitch on their controllers.

## 5. Why users pay and keep using it

- **Customers:** the rule is public and anyone can verify it. After payoff the circuit guarantees the relay stays on. In our tests it never relocks in any of the 64 input combinations, plus fuzzing of the contract.
- **Operators:** trust sells PAYG. Customers are more willing to buy on credit when the lockout terms are fixed and checkable. Payments arrive in USDT straight to the operator's wallet, and disputes are easier to settle because both sides can check the same rule and the same on-chain payment history.
- **Retention:** PAYG runs on a daily or weekly top-up cycle, so customers return every time they pay, and operators use the dashboard continuously.

## 6. Which TapeOut features we use

- **Processor + circuit:** our lockout rule is a circuit (19 NAND gates, 6 inputs, 3 outputs, 133 bytes, TAP-02 format) taped out on the public OrderGuard processor on X Layer.
- **`netlist()` and on-chain `eval()`:** the app fetches the netlist from the processor and compares local evaluation with the processor's `eval()`. All 64 input combinations were checked against the live processor after tape-out: **(pending: 64/64)**.
- **Hash pinning:** the device and the registry pin the netlist's keccak256 hash (`0xd0b1c483…b9b1eb`). `ruleIntact()` checks on chain that the stored netlist still matches.
- **The registry calls `eval()`:** `FairSwitchRegistry.status()` computes a device's state by calling the processor's `eval()` with the device's payment-derived inputs.
- **TAP-02 evaluator:** our own JavaScript implementation, tested against the TAP-02 vectors and recorded X Layer outputs. It runs the circuit in the browser and is designed to port to a microcontroller.

## 7. Addresses (X Layer mainnet, chain 196)

| What | Value |
|---|---|
| TapeOut processor (OrderGuard) | [`0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355`](https://www.oklink.com/x-layer/address/0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355) |
| Circuit ID | **(pending)** |
| Netlist hash (keccak256) | `0xd0b1c483d80c233f7b4988ae5cc8029d5b6708610e2b829cbcfbf31248b9b1eb` |
| FairSwitchRegistry | **(pending)** |
| USDT0 | [`0x779Ded0c9e1022225f8E0630b35a9b54bE713736`](https://www.oklink.com/x-layer/address/0x779Ded0c9e1022225f8E0630b35a9b54bE713736) |
| Demo device | `fairswitch-demo-001` = `0x7095d6c81015111a984a851b369166f31693a5d793080f858dec2ef194936d27` · https://fairswitch-pi.vercel.app/d/fairswitch-demo-001 |
| Tape-out tx | **(pending)** |
| Registry deploy tx | **(pending)** |
| Device registration tx | **(pending)** |
| First payment tx | **(pending)** |

## 8. Honest limits

- **Pinned, not immutable.** TapeOut processors are upgradeable proxies and the factory isn't sealed. So we don't call the rule immutable: the device pins the netlist hash and runs its own evaluator, and `ruleIntact()` shows on chain whether the stored netlist still matches.
- **A circuit can't stop physical rewiring.** Someone with a screwdriver can bypass any relay. FairSwitch makes the rule fair and verifiable; it doesn't make hardware tamper-proof.
- **Firmware:** the device today is the browser "virtual device", which runs the same evaluator on the real netlist bytes. ESP32 firmware has not been run on hardware.
- **USDT only.** Payments are in USDT0 on X Layer. OKB payments are on the roadmap.
- **Payment-switched relays aren't new** (LNbits switches, OpenPAYGO). What's new here is a public, hash-pinned rule that the device and the chain both evaluate.

## 9. Roadmap

1. ESP32 firmware running the evaluator on real hardware: fetch and pin the netlist, drive the relay, keep OWNED set-only in flash, run offline.
2. OKB payments via a swap into USDT0.
3. OpenPAYGO token compatibility, so existing PAYG devices can adopt the public rule.
4. Payment receipts sent to the operator over TapeOut messaging (TapeSend), if and when it is available on X Layer.
