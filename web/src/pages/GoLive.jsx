// Hidden maintainer page: take FairSwitch live on X Layer mainnet, signing every step in the
// browser wallet. Nothing here holds a key or sends anything without an explicit wallet signature.
// Each step re-reads its result from chain before it is marked done.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAccount, useDeployContract, usePublicClient, useSwitchChain, useWriteContract } from 'wagmi';
import { formatEther, keccak256, toBytes, getAddress, zeroAddress } from 'viem';
import Header from '../components/Header.jsx';
import WalletButton from '../components/WalletButton.jsx';
import { ADDR, CHAIN_ID, REGISTRY_BLOCK, deployment, oklink, oklinkTx } from '../config.js';
import { artifact, PINNED_HASH, hashOf } from '../lib/circuit.js';
import { registryAbi } from '../lib/abi.js';
import { walletErrorMessage } from '../lib/wallets.js';
import { usdt } from '../lib/format.js';
import registryArtifact from '../lib/artifacts/FairSwitchRegistry.json';
import { reference, bitsOf } from '../../../circuit/src/lockout.js';
import './Operator.css';
import './GoLive.css';

const PROCESSOR = ADDR.processor;
const USDT0 = ADDR.usdt0;
const NAND_NEEDED = 19n;
export const DEMO_DEVICE_SLUG = 'fairswitch-demo-001';
const DEMO_DEVICE_ID = keccak256(toBytes(DEMO_DEVICE_SLUG));
const TERMS = { price: 5_000_000n, dailyRate: 100_000n, graceDays: 3 }; // 5 USDT, 0.10 USDT/day, 3 days
const TRANSFER_TOPIC = keccak256(toBytes('Transfer(address,address,uint256)'));
const STORE = 'fairswitch.golive.v1';

// Processor + transistor ABIs (verified on a mainnet fork, contracts/test/ForkPathB.t.sol).
const procAbi = [
  { type: 'function', name: 'transistors', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'TAPEOUT_FEE', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'tapeout', stateMutability: 'payable', inputs: [{ name: 'netlist', type: 'bytes' }, { name: 'nIn', type: 'uint32' }, { name: 'nOut', type: 'uint32' }], outputs: [{ name: 'id', type: 'uint256' }] },
  { type: 'function', name: 'netlist', stateMutability: 'view', inputs: [{ name: 'id', type: 'uint256' }], outputs: [{ type: 'bytes' }] },
  { type: 'function', name: 'eval', stateMutability: 'view', inputs: [{ name: 'id', type: 'uint256' }, { name: 'inputs', type: 'bytes' }], outputs: [{ type: 'bytes' }] },
  { type: 'function', name: 'circuitInfo', stateMutability: 'view', inputs: [{ name: 'id', type: 'uint256' }],
    outputs: [{ name: 'nIn', type: 'uint32' }, { name: 'nOut', type: 'uint32' }, { name: 'nState', type: 'uint32' }, { name: 'gateCount', type: 'uint32' }] },
];
const transistorAbi = [
  { type: 'function', name: 'mint', stateMutability: 'payable', inputs: [{ name: 'id', type: 'uint256' }, { name: 'amount', type: 'uint256' }], outputs: [] },
  { type: 'function', name: 'mintPrice', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'protocolFee', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ name: 'a', type: 'address' }, { name: 'id', type: 'uint256' }], outputs: [{ type: 'uint256' }] },
];

const okb = (wei, dp = 5) => `${Number(formatEther(wei)).toFixed(dp)} OKB`;
const shortHex = (h) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : '');

function load() {
  const base = {
    circuitId: ADDR.circuitId != null ? ADDR.circuitId.toString() : null, registry: ADDR.registry,
    registryBlock: REGISTRY_BLOCK ? REGISTRY_BLOCK.toString() : null,
    deviceId: deployment.demoDevice?.deviceId ?? null, txs: { ...(deployment.txs || {}) }, liveEval: deployment.liveEval ?? null,
  };
  try { return { ...base, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; } catch { return base; }
}

/** Plain-English error for a failed wallet request or transaction. */
function explain(e) {
  const m = walletErrorMessage(e, 'Your wallet', 'tx');
  if (/cancelled the request/.test(m)) return 'You rejected the request in your wallet. Nothing was sent.';
  if (/insufficient funds/i.test(`${e?.shortMessage} ${e?.message}`)) return 'Not enough OKB in this wallet for the fee plus gas.';
  if (e?.name === 'ContractFunctionExecutionError' || /revert/i.test(e?.shortMessage || '')) {
    return `The contract refused this (simulated before signing, nothing was sent): ${e.shortMessage?.split('\n')[0] || e.message}`;
  }
  return m;
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

export default function GoLive() {
  const { address, chainId, isConnected } = useAccount();
  const client = usePublicClient({ chainId: CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const { deployContractAsync } = useDeployContract();
  const { switchChainAsync, isPending: switching } = useSwitchChain();
  const [s, setS] = useState(load);
  const [busy, setBusy] = useState(null);
  const [log, setLog] = useState({});      // per-step progress lines
  const [err, setErr] = useState({});      // per-step error
  const [verified, setVerified] = useState({}); // per-step: true once re-read from chain this session
  const [open, setOpen] = useState(null);  // step whose confirmation is open
  const [quote, setQuote] = useState(null);

  useEffect(() => {
    const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex, nofollow';
    document.head.appendChild(m); document.title = 'Go live · FairSwitch';
    return () => m.remove();
  }, []);
  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* private mode */ } }, [s]);

  const save = (patch) => setS((x) => ({ ...x, ...patch, txs: { ...x.txs, ...(patch.txs || {}) } }));
  const say = (k, line) => setLog((l) => ({ ...l, [k]: [...(l[k] || []), line] }));
  const ready = isConnected && chainId === CHAIN_ID;

  // ── verification (reads only) ──────────────────────────────────────────
  const verifyCircuit = useCallback(async (id) => {
    const nl = await client.readContract({ address: PROCESSOR, abi: procAbi, functionName: 'netlist', args: [BigInt(id)] });
    const h = hashOf(nl);
    if (h !== PINNED_HASH) throw new Error(`netlist(${id}) hash ${shortHex(h)} does not match the pinned hash`);
    const [nIn, nOut, nState, gates] = await client.readContract({ address: PROCESSOR, abi: procAbi, functionName: 'circuitInfo', args: [BigInt(id)] });
    const cases = Array.from({ length: 64 }, (_, n) => n);
    const results = await pool(cases, 8, async (n) => {
      const out = await client.readContract({ address: PROCESSOR, abi: procAbi, functionName: 'eval', args: [BigInt(id), `0x${n.toString(16).padStart(2, '0')}`] });
      const got = parseInt(out.slice(2, 4) || '0', 16) & 7;
      const want = reference(bitsOf(n)).reduce((a, b, i) => a | (b << i), 0);
      return got === want;
    });
    const pass = results.filter(Boolean).length;
    return { hash: h, bytes: (nl.length - 2) / 2, info: { nIn, nOut, nState, gates }, pass, total: 64, at: new Date().toISOString() };
  }, [client]);

  const verifyRegistry = useCallback(async (addr) => {
    const code = await client.getCode({ address: addr });
    if (!code || code === '0x') throw new Error(`No contract code at ${addr}`);
    const u = await client.readContract({ address: addr, abi: [{ type: 'function', name: 'usdt', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] }], functionName: 'usdt' });
    if (getAddress(u) !== getAddress(USDT0)) throw new Error(`Registry points at ${u}, expected USDT0 ${USDT0}`);
    return true;
  }, [client]);

  const readDevice = useCallback(async () => client.readContract({ address: s.registry, abi: registryAbi, functionName: 'getDevice', args: [DEMO_DEVICE_ID] }), [client, s.registry]);

  // Re-check whatever is already recorded (from the committed file or this browser) on load.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        if (s.circuitId != null) { const r = await verifyCircuit(s.circuitId); if (live) { save({ liveEval: r }); setVerified((v) => ({ ...v, 1: r.pass === 64 })); } }
        if (s.registry) { await verifyRegistry(s.registry); if (live) setVerified((v) => ({ ...v, 2: true })); }
        if (s.registry) {
          const d = await readDevice();
          if (live && d.operator !== zeroAddress) setVerified((v) => ({ ...v, 3: true, 4: d.totalPaid > 0n, device: d }));
        }
      } catch (e) { if (live) setErr((x) => ({ ...x, load: e.shortMessage || e.message })); }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── step 1: tape out ───────────────────────────────────────────────────
  async function quoteTapeout() {
    const transistors = await client.readContract({ address: PROCESSOR, abi: procAbi, functionName: 'transistors' });
    const [mintPrice, protocolFee, tapeoutFee, have, gasPrice, bal] = await Promise.all([
      client.readContract({ address: transistors, abi: transistorAbi, functionName: 'mintPrice' }),
      client.readContract({ address: transistors, abi: transistorAbi, functionName: 'protocolFee' }),
      client.readContract({ address: PROCESSOR, abi: procAbi, functionName: 'TAPEOUT_FEE' }),
      client.readContract({ address: transistors, abi: transistorAbi, functionName: 'balanceOf', args: [address, 0n] }),
      client.getGasPrice(),
      client.getBalance({ address }),
    ]);
    const need = have >= NAND_NEEDED ? 0n : NAND_NEEDED - have;
    const mintValue = need > 0n ? need * mintPrice + protocolFee : 0n;
    const gas = (need > 0n ? 150_000n : 0n) + 400_000n;
    return { transistors, mintPrice, protocolFee, tapeoutFee, have, need, mintValue, total: mintValue + tapeoutFee, gasCost: gas * gasPrice * 2n, bal };
  }

  async function runTapeout() {
    const q = await quoteTapeout(); // re-read right before sending
    if (q.bal < q.total + q.gasCost) throw new Error(`This wallet has ${okb(q.bal)}; it needs about ${okb(q.total + q.gasCost)}.`);
    if (q.need > 0n) {
      say(1, `Minting ${q.need} NAND transistors for ${okb(q.mintValue)}…`);
      const { request } = await client.simulateContract({ account: address, address: q.transistors, abi: transistorAbi, functionName: 'mint', args: [0n, q.need], value: q.mintValue });
      const h = await writeContractAsync({ ...request, chainId: CHAIN_ID });
      save({ txs: { mint: h } }); say(1, { text: 'Mint sent', hash: h });
      const r = await client.waitForTransactionReceipt({ hash: h });
      if (r.status !== 'success') throw new Error('The mint transaction reverted on chain. Only gas was spent.');
      say(1, `Mint confirmed in block ${r.blockNumber}.`);
    } else say(1, `You already hold ${q.have} NAND transistors; no mint needed.`);

    say(1, `Taping out the ${artifact.bytes ?? 133}-byte netlist (fee ${okb(q.tapeoutFee)})…`);
    const { request } = await client.simulateContract({ account: address, address: PROCESSOR, abi: procAbi, functionName: 'tapeout', args: [artifact.netlist, 6, 3], value: q.tapeoutFee });
    const h = await writeContractAsync({ ...request, chainId: CHAIN_ID });
    save({ txs: { tapeout: h } }); say(1, { text: 'Tape-out sent', hash: h });
    const r = await client.waitForTransactionReceipt({ hash: h });
    if (r.status !== 'success') throw new Error('The tape-out transaction reverted on chain. Only gas was spent.');
    const mint = r.logs.find((l) => getAddress(l.address) === getAddress(PROCESSOR) && l.topics[0] === TRANSFER_TOPIC && l.topics.length === 4 && BigInt(l.topics[1]) === 0n);
    if (!mint) throw new Error('Tape-out confirmed but no circuit Transfer event was found. Send me the tx hash.');
    const id = BigInt(mint.topics[3]).toString();
    save({ circuitId: id, txs: { tapeoutBlock: r.blockNumber.toString() } });
    say(1, `Circuit ID ${id} (block ${r.blockNumber}). Reading it back from X Layer…`);
    const v = await verifyCircuit(id);
    save({ liveEval: v });
    say(1, `netlist(${id}) keccak256 matches the pinned hash. On-chain eval(): ${v.pass}/64 match the formulas.`);
    setVerified((x) => ({ ...x, 1: v.pass === 64 }));
  }

  // ── step 2: deploy registry ────────────────────────────────────────────
  async function runDeploy() {
    say(2, 'Deploying FairSwitchRegistry…');
    const h = await deployContractAsync({ abi: registryArtifact.abi, bytecode: registryArtifact.bytecode, args: [USDT0], chainId: CHAIN_ID });
    save({ txs: { deploy: h } }); say(2, { text: 'Deploy sent', hash: h });
    const r = await client.waitForTransactionReceipt({ hash: h });
    if (r.status !== 'success' || !r.contractAddress) throw new Error('The deploy transaction reverted on chain. Only gas was spent.');
    await verifyRegistry(r.contractAddress);
    save({ registry: getAddress(r.contractAddress), registryBlock: r.blockNumber.toString() });
    say(2, `Registry at ${r.contractAddress}, block ${r.blockNumber}. Code is on chain and points at USDT0.`);
    setVerified((x) => ({ ...x, 2: true }));
  }

  // ── step 3: register the demo device ───────────────────────────────────
  async function runRegister() {
    const args = [DEMO_DEVICE_ID, TERMS.price, TERMS.dailyRate, TERMS.graceDays, PROCESSOR, BigInt(s.circuitId), PINNED_HASH];
    say(3, `Registering ${DEMO_DEVICE_SLUG}…`);
    const { request } = await client.simulateContract({ account: address, address: s.registry, abi: registryAbi, functionName: 'registerDevice', args });
    const h = await writeContractAsync({ ...request, chainId: CHAIN_ID });
    save({ txs: { register: h } }); say(3, { text: 'Registration sent', hash: h });
    const r = await client.waitForTransactionReceipt({ hash: h });
    if (r.status !== 'success') throw new Error('The registration reverted on chain. Only gas was spent.');
    const d = await readDevice();
    if (getAddress(d.operator) !== getAddress(address) || d.circuitId !== BigInt(s.circuitId) || d.netlistHash !== PINNED_HASH) throw new Error('Device stored on chain does not match what was sent.');
    save({ deviceId: DEMO_DEVICE_ID });
    say(3, `Registered in block ${r.blockNumber}: ${usdt(d.price)} USDT, ${usdt(d.dailyRate)} USDT/day, ${d.graceDays} grace days, circuit ${d.circuitId}.`);
    setVerified((x) => ({ ...x, 3: true, device: d }));
  }

  async function checkPayment() {
    const d = await readDevice();
    setVerified((x) => ({ ...x, 4: d.totalPaid > 0n, device: d }));
    if (d.totalPaid > 0n) {
      const logs = await client.getLogs({
        address: s.registry, fromBlock: BigInt(s.registryBlock || 0),
        event: registryAbi.find((x) => x.type === 'event' && x.name === 'Paid'),
        args: { deviceId: DEMO_DEVICE_ID },
      }).catch(() => []);
      if (logs[0]) save({ txs: { firstPayment: logs[0].transactionHash } });
      say(4, `Paid so far: ${usdt(d.totalPaid)} USDT.`);
    } else say(4, 'No payment on chain yet.');
  }

  async function run(step, fn) {
    setOpen(null); setBusy(step); setErr((x) => ({ ...x, [step]: null }));
    try { await fn(); } catch (e) { setErr((x) => ({ ...x, [step]: explain(e) })); }
    setBusy(null);
  }

  async function openConfirm(step) {
    setErr((x) => ({ ...x, [step]: null }));
    if (step === 1) {
      try { setQuote(await quoteTapeout()); } catch (e) { return setErr((x) => ({ ...x, 1: explain(e) })); }
    }
    setOpen(step);
  }

  const done = { 1: !!verified[1], 2: !!verified[2], 3: !!verified[3], 4: !!verified[4] };
  const record = useMemo(() => ({
    chainId: 196, network: 'X Layer mainnet',
    status: done[1] && done[2] && done[3] ? 'live' : 'in progress',
    processor: PROCESSOR, usdt0: USDT0, netlistHash: PINNED_HASH,
    circuitId: s.circuitId, registry: s.registry, registryBlock: s.registryBlock,
    demoDevice: s.deviceId ? { slug: DEMO_DEVICE_SLUG, deviceId: s.deviceId, priceUSDT: '5', dailyRateUSDT: '0.10', graceDays: 3 } : null,
    txs: s.txs, liveEval: s.liveEval ? { pass: s.liveEval.pass, total: s.liveEval.total, at: s.liveEval.at } : null,
    updatedAt: new Date().toISOString().slice(0, 19) + 'Z',
  }), [s, done[1], done[2], done[3]]); // eslint-disable-line react-hooks/exhaustive-deps

  const STEPS = [
    {
      n: 1, title: 'Tape out the lockout circuit', enabled: true,
      what: 'Mints the NAND transistors the circuit needs and publishes our netlist as a circuit on the OrderGuard processor.',
      contract: [['Transistors (mint)', quote?.transistors], ['OrderGuard processor (tapeout)', PROCESSOR]],
      cost: quote && [
        quote.need > 0n ? `${quote.need} NAND × ${okb(quote.mintPrice, 4)} + protocol fee ${okb(quote.protocolFee, 5)} = ${okb(quote.mintValue)}` : `Mint: none (you hold ${quote.have} NAND)`,
        `Tape-out fee: ${okb(quote.tapeoutFee, 4)}`,
        `Total: ${okb(quote.total)} + gas (≈ ${okb(quote.gasCost, 6)})`,
        `Wallet balance: ${okb(quote.bal)}`,
      ],
      sigs: quote?.need > 0n ? 2 : 1,
      result: s.circuitId != null && (
        <>Circuit ID <b>{s.circuitId}</b> · netlist hash {done[1] ? 'matches' : 'checking…'} · live eval() {s.liveEval ? `${s.liveEval.pass}/64` : '…'}</>
      ),
      go: () => run(1, runTapeout),
    },
    {
      n: 2, title: 'Deploy FairSwitchRegistry', enabled: done[1],
      what: 'Deploys the registry contract from the compiled bytecode in this repo. It points at USDT0 and holds no funds: payments go straight to the operator.',
      contract: [['New contract (constructor arg USDT0)', USDT0]],
      cost: ['No OKB fee. Gas only (about 1.0M gas, ≈ 0.00002 OKB at today’s price).'],
      sigs: 1,
      result: s.registry && <>Registry <a href={oklink(s.registry)} target="_blank" rel="noreferrer">{shortHex(s.registry)}</a> · block {s.registryBlock}</>,
      go: () => run(2, runDeploy),
    },
    {
      n: 3, title: 'Register the demo device', enabled: done[2],
      what: `Registers “${DEMO_DEVICE_SLUG}”: price 5 USDT, 0.10 USDT per day, 3 grace days, on circuit ${s.circuitId ?? '…'} with the pinned hash. You become its operator, so its payments go to this wallet.`,
      contract: [['FairSwitchRegistry', s.registry]],
      cost: ['No fee. Gas only (≈ 250k gas).'],
      sigs: 1,
      result: done[3] && <>Device <span className="mono">{shortHex(DEMO_DEVICE_ID)}</span> · operator {shortHex(verified.device?.operator)}</>,
      go: () => run(3, runRegister),
    },
  ];

  return (
    <>
      <Header />
      <main id="main" className="op golive">
        <header className="op__head">
          <div className="wrap">
            <p className="op__kicker">maintainer · hidden page</p>
            <h1 className="op__title">Go live on X Layer</h1>
            <p className="op__sub">Four steps. Your wallet signs each one. Each step reads its result back from chain before it shows ✅.</p>
            <WalletButton tone="dark" />
          </div>
        </header>

        <div className="wrap op__body">
          {isConnected && chainId !== CHAIN_ID && (
            <div className="gl__warn" role="alert">
              Your wallet is on another network.
              <button type="button" className="btn btn--ink" disabled={switching} onClick={() => switchChainAsync({ chainId: CHAIN_ID }).catch((e) => setErr((x) => ({ ...x, net: walletErrorMessage(e, 'Your wallet', 'switch') })))}>
                {switching ? 'Switching…' : 'Switch to X Layer (196)'}
              </button>
              {err.net && <p>{err.net}</p>}
            </div>
          )}
          {err.load && <p className="gl__err">Couldn’t re-check the saved record: {err.load}</p>}

          <ol className="gl__steps">
            {STEPS.map((st) => (
              <li key={st.n} className={`gl__step ${done[st.n] ? 'is-done' : ''} ${st.enabled ? '' : 'is-locked'}`}>
                <div className="gl__head">
                  <span className="gl__badge">{done[st.n] ? '✅' : busy === st.n ? '…' : st.n}</span>
                  <h2>{st.title}</h2>
                </div>
                <p className="gl__what">{st.what}</p>
                {st.result && <p className="gl__result">{st.result}</p>}
                {!done[st.n] && (
                  open === st.n ? (
                    <div className="gl__confirm">
                      <p className="micro">Before you sign</p>
                      <dl>
                        <dt>What it does</dt><dd>{st.what}</dd>
                        <dt>Contracts</dt><dd>{st.contract.map(([k, a]) => <span key={k}>{k}: {a ? <a href={oklink(a)} target="_blank" rel="noreferrer" className="mono">{a}</a> : '…'}<br /></span>)}</dd>
                        <dt>Cost</dt><dd>{(st.cost || ['…']).map((c) => <span key={c}>{c}<br /></span>)}</dd>
                        <dt>Signatures</dt><dd>{st.sigs} wallet confirmation{st.sigs > 1 ? 's' : ''}, mainnet.</dd>
                      </dl>
                      <div className="gl__actions">
                        <button type="button" className="btn btn--ink" onClick={st.go}>Sign in wallet</button>
                        <button type="button" className="btn btn--ghost" onClick={() => setOpen(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="btn btn--ink" disabled={!ready || !st.enabled || !!busy} onClick={() => openConfirm(st.n)}>
                      {busy === st.n ? 'Waiting for wallet / chain…' : !st.enabled ? `Finish step ${st.n - 1} first` : !isConnected ? 'Connect wallet first' : 'Review and sign'}
                    </button>
                  )
                )}
                <StepLog lines={log[st.n]} />
                {err[st.n] && <p className="gl__err" role="alert">{err[st.n]}</p>}
              </li>
            ))}

            <li className={`gl__step ${done[4] ? 'is-done' : ''} ${done[3] ? '' : 'is-locked'}`}>
              <div className="gl__head">
                <span className="gl__badge">{done[4] ? '✅' : 4}</span>
                <h2>Make one real payment</h2>
              </div>
              <p className="gl__what">
                Pay a small amount (e.g. 0.20 USDT) through the normal customer page, exactly as a customer would: approve, then pay.
                {!(ADDR.registry && ADDR.circuitId != null) && <> The device page goes live once the record below is committed to <span className="mono">docs/deployments/xlayer-196.json</span> (or the Vercel env vars are set) and the site redeploys.</>}
              </p>
              {verified.device && <p className="gl__result">Paid so far: {usdt(verified.device.totalPaid)} USDT{s.txs.firstPayment && <> · <a href={oklinkTx(s.txs.firstPayment)} target="_blank" rel="noreferrer">first payment</a></>}</p>}
              <div className="gl__actions">
                <Link className="btn btn--ink" to={`/d/${DEMO_DEVICE_SLUG}`} aria-disabled={!done[3]}>Open the device page</Link>
                <button type="button" className="btn btn--ghost" disabled={!done[3] || !!busy} onClick={() => run(4, checkPayment)}>Check payment on chain</button>
              </div>
              <StepLog lines={log[4]} />
              {err[4] && <p className="gl__err" role="alert">{err[4]}</p>}
            </li>
          </ol>

          <section className="gl__record">
            <h2 className="op__h2">Deployment record</h2>
            <p>Send this to the maintainer chat or commit it as <span className="mono">docs/deployments/xlayer-196.json</span>. It contains addresses and tx hashes only, nothing secret.</p>
            <pre className="mono">{JSON.stringify(record, null, 2)}</pre>
            <div className="gl__actions">
              <button type="button" className="btn btn--ink" onClick={() => navigator.clipboard?.writeText(JSON.stringify(record, null, 2))}>Copy JSON</button>
              <button type="button" className="btn btn--ghost" onClick={() => { if (confirm('Forget the steps saved in this browser? On-chain state is not affected.')) { localStorage.removeItem(STORE); location.reload(); } }}>Clear this browser’s record</button>
            </div>
          </section>
        </div>
      </main>
    </>
  );
}

function StepLog({ lines }) {
  if (!lines?.length) return null;
  return (
    <ul className="gl__log" role="list">
      {lines.map((l, i) => (
        <li key={i}>{typeof l === 'string' ? l : <>{l.text}: <a href={oklinkTx(l.hash)} target="_blank" rel="noreferrer" className="mono">{shortHex(l.hash)}</a></>}</li>
      ))}
    </ul>
  );
}
