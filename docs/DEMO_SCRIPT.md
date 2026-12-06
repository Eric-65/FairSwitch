# Demo video script (≤ 3:00)

Record one continuous screen take on a laptop, or a phone in portrait. Use the live site at https://fairswitch-pi.vercel.app. Only the "Verify against X Layer" part needs a wallet; everything else works without one.

Before recording:
- Open `/device/demo` and press **Reset simulation**.
- Have `/d/fairswitch-demo-001` open in a second tab.
- Make sure the mainnet deployment is live: the device page shows real terms, not "demo".

| Time | On screen | Say |
|---|---|---|
| **0:00–0:20** · Problem | Landing page hero, then scroll slowly to the machines collage (solar kit, freezer, e-bike battery, laundry). | "Millions of machines are sold pay-as-you-go: solar kits, freezers, e-bike batteries. If you miss a payment, the machine locks remotely. The rules for that lockout live on a private server and can change without you knowing. Even after you've paid it off, you have to trust the company not to lock it again." |
| **0:20–0:35** · Idea | Landing section explaining the rule (scroll). | "FairSwitch puts the lockout rule in public. It's a small circuit, 19 NAND gates, taped out on TapeOut on X Layer. Customers pay in USDT, and the machine runs that exact public rule." |
| **0:35–0:50** · Start the device | `/device/demo`: under **Download & pin circuit**, tap **Download & pin**. The circuit line in the status panel shows "pinned 0xd0b1…". | "This is a virtual machine in the browser. It downloads the circuit once and pins its fingerprint, its keccak256 hash. From now on it runs the gates locally." |
| **0:50–1:10** · Pay → on | Tap **Pay 1 day**. The room lights up and the status reads **On**. Tap **Pay 7 days**. Credit increases. | "Every 0.10 USDT adds a day. Pay, and the relay switches on." |
| **1:10–1:30** · Fast-forward → grace → locked | Drag the **Time** slider past the credit: the status shows the grace warning and the room pulses blue. Keep dragging: **Locked**, the room goes dark. | "When credit runs out there's no surprise. You get three grace days with a warning, then the machine pauses. Nothing you've paid is lost." |
| **1:30–1:45** · Offline | Toggle **Run offline**. The status panel reads "offline — evaluating locally". Drag time again: the state still changes. | "It doesn't need the internet. The device evaluates the circuit itself." |
| **1:45–2:00** · Pay off → owned forever | Tap **Pay it off**. Status **Owned**, room stays lit. Drag the time slider all the way right: still on. | "At the full price the OWNED bit is set, and the circuit guarantees the relay stays on. We tested all 64 input combinations: it never relocks." |
| **2:00–2:15** · Tamper → refuses | Tap **Swap in modified netlist**. The red "Hash mismatch — netlist refused" alert appears. Tap **Restore original**. | "What if someone quietly changes the rule? A modified circuit has a different fingerprint, so the device refuses it." |
| **2:15–2:35** · Verify against X Layer | Switch to the `/d/fairswitch-demo-001` tab: real terms and status from X Layer. Tap **Verify the rule**: four ✓ lines appear (fetched from the processor → hash matches → local eval → on-chain `eval()` match). | "This is a real device registered on X Layer mainnet. Verify the rule fetches the circuit from the TapeOut processor, checks the hash, runs it here, and compares it with the processor's own eval() on chain. They match." |
| **2:35–2:50** · Users and business | `/operator` page, then back to the landing stats (devices registered, USDT paid: live). | "Operators register devices and get USDT straight to their wallet; the contract never holds funds. We charge operators a per-device monthly fee, plus paid firmware setup for hardware partners. A small payment fee comes in a later contract version; today the contract takes nothing." |
| **2:50–3:00** · How TapeOut is used | `/circuit` page showing the gate diagram and the processor and circuit ID. | "TapeOut is the core: the rule is a circuit on a TapeOut processor, the device pins its netlist hash, and our registry calls eval() to compute every device's status. FairSwitch: fair rules you can check." |

Notes:
- Don't say "immutable" or "can't be tampered with". The words are "public", "pinned" and "verifiable".
- If anything is slow on chain, cut while waiting; total runtime must stay under 3:00.
