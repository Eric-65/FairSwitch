# FairSwitch

> Pay-as-you-go machines that run a public rule you can check, even offline. Once you've paid one off, the rule never relocks it.

**Live app:** https://fairswitch-pi.vercel.app · **Try it now:** [virtual device](https://fairswitch-pi.vercel.app/device/demo) (no wallet needed)

Built for the OKX **X Layer TapeOut Accelerate** hackathon. The lockout rule is a 19-gate NAND circuit on TapeOut on X Layer (chain 196). Devices pin its hash and evaluate the same gates locally. Customers pay in USDT0 straight to the operator.

![FairSwitch landing page](docs/img/landing.jpg)

---

## The problem

Millions of machines are sold pay-as-you-go: solar home kits, freezers, e-bike batteries, laundry machines. Customers pay in small top-ups. When credit runs out, the machine locks remotely.

The rule that decides when it locks lives on the company's private server:
- Customers can't see it.
- The company can change it without telling anyone.
- Even after paying the full price, customers have to trust the company never to lock the machine again.

## What FairSwitch does

FairSwitch makes the lockout rule **public, pinned and verifiable**:

1. **The rule is a public circuit.** When the machine is on, when a grace warning starts, when it locks, and that it stays on forever once paid off are all 19 NAND gates (6 inputs, 3 outputs, 133 bytes). They are taped out on the public TapeOut OrderGuard processor on X Layer.
2. **The device pins the rule.** It downloads the netlist once and stores its keccak256 hash (`0xd0b1c483…b9b1eb`). It then evaluates the gates itself, so it keeps working offline and refuses any netlist that doesn't match.
3. **Payments are non-custodial USDT0.** `FairSwitchRegistry` on X Layer sends each payment straight to the operator's wallet and never holds funds. It computes each device's status by calling the processor's on-chain `eval()`.
4. **Anyone can verify.** "Verify the rule" fetches the circuit from X Layer, checks the hash, runs it in your browser and compares the result with the processor's own `eval()`.

```
owned = owned_prev OR (paid_off AND valid)
relay = owned OR (valid AND NOT tamper AND (credit OR grace))
warn  = NOT owned AND valid AND NOT credit AND grace
```

All 64 input combinations are tested. Once `owned` is set, `relay` stays on in every one of them.

## Try it (for judges)

You need about 3 minutes. Steps 1–5 need no wallet.

1. **Open the virtual device:** https://fairswitch-pi.vercel.app/device/demo
2. **Pin the circuit.** Tap **Download & pin**. The status panel shows `pinned 0xd0b1c483…b9b1eb`.
3. **Pay and fast-forward.** Tap **Pay 1 day**, and the room lights up (**On**). Drag the **Time** slider past your credit: first the grace warning, then **Locked**.
4. **Go offline.** Under **Run offline**, flip the **Online** switch off and drag time again. The device still changes state, because it runs the gates itself.
5. **Pay it off, then tamper.** Tap **Pay it off** to reach **Owned**, then drag time to the end: it stays on. Tap **Swap in modified netlist**. The hash doesn't match, so the device refuses it, and OWNED still keeps the relay on.
6. **Look at the rule.** At https://fairswitch-pi.vercel.app/circuit, toggle the inputs and watch the signals move through the 19 gates.
7. **Check it against X Layer** (available once the mainnet device is registered; until then the page runs in labelled demo mode). Open https://fairswitch-pi.vercel.app/d/fairswitch-demo-001 and tap **Verify the rule**. Four checks appear: fetched from the processor → hash matches → local eval → on-chain `eval()` matches. Paying needs OKX Wallet or MetaMask on X Layer (0.10 USDT0 per day); verifying needs no wallet.

On a phone, open the link inside the OKX Wallet app's browser, or tap **Connect wallet → OKX Wallet**.

### Screenshots

| Virtual device: paid and running | Paid off, and a tampered netlist refused |
|---|---|
| ![Virtual device switched on after paying](docs/img/device-on.png) | ![Owned device refusing a modified netlist](docs/img/device-tamper.png) |

| The rule, gate by gate | Customer status page |
|---|---|
| ![Interactive 19-gate NAND circuit](docs/img/circuit.png) | ![Device status page](docs/img/device-status.png) |

The screenshots are from the current build of the app. The status page shows the **DEMO** label until the mainnet device is registered. Every number on the site is either read live from X Layer or labelled demo.

## Pages

| Route | What it is |
|---|---|
| `/` | Landing page with live stats (devices registered, USDT paid) |
| `/device/demo` | Virtual device, the main demo. Simulated payments, real circuit bytes. The **Live** switch follows the real device on X Layer. |
| `/d/:deviceId` | Customer page: status, terms, **Verify the rule**, pay in USDT0 |
| `/operator` | Operator dashboard: register devices, set terms, see payments |
| `/circuit` | Interactive gate diagram of the rule |

## On X Layer (chain 196)

| What | Value |
|---|---|
| TapeOut processor (OrderGuard) | [`0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355`](https://www.oklink.com/x-layer/address/0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355) |
| Circuit ID | pending mainnet tape-out |
| Netlist hash (keccak256) | `0xd0b1c483d80c233f7b4988ae5cc8029d5b6708610e2b829cbcfbf31248b9b1eb` |
| FairSwitchRegistry | pending mainnet deploy |
| USDT0 | [`0x779Ded0c9e1022225f8E0630b35a9b54bE713736`](https://www.oklink.com/x-layer/address/0x779Ded0c9e1022225f8E0630b35a9b54bE713736) |
| Demo device | `fairswitch-demo-001` → `0x7095d6c8…94936d27` |

Deployed addresses and transactions are recorded in [`docs/deployments/xlayer-196.json`](docs/deployments/xlayer-196.json) and [`docs/VERIFICATION.md`](docs/VERIFICATION.md).

## Run it locally

Requirements: Node 20+, and [Foundry](https://book.getfoundry.sh) for the contracts.

```bash
git clone https://github.com/Eric-65/FairSwitch && cd FairSwitch
npm install
npm run dev            # web app on http://localhost:5173
```

The app needs no config. It reads the deployed addresses from `docs/deployments/xlayer-196.json`, and you can override them in `web/.env.local` (see `.env.example`): `VITE_CIRCUIT_ID`, `VITE_REGISTRY`, `VITE_REGISTRY_BLOCK`, plus the optional `VITE_WC_PROJECT_ID` for WalletConnect.

Tests and tools:

```bash
npm test                         # evaluator (TAP-02 vectors) + circuit (64 cases, never-relock)
npm run build:circuit            # regenerate circuit/build/lockout.json
npm run build:web                # production build in web/dist
cd contracts && forge test       # registry unit + fuzz tests
NODE_USE_ENV_PROXY=1 node circuit/scripts/verify-live.js   # decoder vs live X Layer eval(); env var only needed behind a proxy
node circuit/scripts/plan-tapeout.js --processor 0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355   # prints calldata + cost, never broadcasts
```

## Repo layout

| Path | Contents |
|---|---|
| `packages/evaluator` | TAP-02 netlist decoder, evaluator and keccak256, zero dependencies |
| `circuit` | The 19-NAND lockout netlist, its tests and the tape-out and live-verify scripts |
| `contracts` | `FairSwitchRegistry.sol` with unit, fuzz and mainnet-fork tests (Foundry) |
| `web` | React + Vite app |
| `firmware` | ESP32 port (planned; not yet run on hardware) |
| `docs` | Spec, verification log, claims ledger, submission text, demo script |

## Status

| Part | State |
|---|---|
| Evaluator | ✅ passes all official TAP-02 vectors |
| Circuit | ✅ exhaustive 64-case and never-relock tests; decoder matches live X Layer `eval()` on 3 existing circuits (16/16) |
| Contracts | ✅ unit and fuzz tests; full tape-out → deploy → register → pay rehearsed on a mainnet fork (64/64 against the real `eval()`) |
| Web app | ✅ all pages; Lighthouse mobile: perf 92–95, a11y 100, best practices 100 |
| Mainnet tape-out, registry and demo device | ⏳ being signed by the maintainer |
| Firmware | not started on hardware |

## Honest limits

- **Pinned, not immutable.** TapeOut processors are upgradeable proxies. So the device pins the netlist hash and runs its own evaluator, and `ruleIntact()` shows on chain whether the stored netlist still matches.
- **A circuit can't stop physical rewiring.** FairSwitch makes the rule fair and checkable; it doesn't make hardware tamper-proof.
- **Payment-switched relays aren't new** (OpenPAYGO, LNbits switches). What's new is a public, hash-pinned rule that both the device and the chain evaluate.
- **USDT0 only** for now.

## Docs

[SUBMISSION](docs/SUBMISSION.md) · [SPEC](docs/SPEC.md) · [VERIFICATION](docs/VERIFICATION.md) · [CLAIMS](docs/CLAIMS.md) · [DEMO SCRIPT](docs/DEMO_SCRIPT.md) · [IMAGES](docs/IMAGES.md)

## Credits

- **TAP-02** (TapeOutProtocol/TAPs, CC0): netlist format and semantics. The test vectors are vendored unchanged in `packages/evaluator/test/fixtures/tap02-vectors.json`, and the evaluator mirrors the reference implementation `reference.py` (MIT).
- **Tajudeeen/netlist**: recorded X Layer netlists used as a structural fixture (`xlayer-recorded.json`).
- **xm1319/tapemkt**: X Layer factory/transistor ABIs and fee measurements used in `plan-tapeout.js` (marked unverified).
- **Tolex081/circuitwill**: the idea of pinning `keccak256(processor.netlist(id))`, plus the offline-simulation and fork-test approach.
- **Gemmahadi/gerbang-tapeout**, **lichao01111-dot/rulechip**: read-only RPC and flat-netlist approaches studied.

## Safety

There are no private keys in this repo, and no script broadcasts. The maintainer reviews and signs every mainnet transaction.
