import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { usePublicClient } from 'wagmi';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import Header from '../components/Header.jsx';
import FloatingCta from '../components/FloatingCta.jsx';
import StatusWord, { stateFrom } from '../components/StatusWord.jsx';
import Ring from '../components/Ring.jsx';
import Picture from '../components/Picture.jsx';

import TextLink from '../components/TextLink.jsx';
import Footer from '../components/Footer.jsx';
import { useToast } from '../components/Toaster.jsx';
import { useSimDevice } from '../hooks/useSimDevice.js';
import { circuitLive, registryLive } from '../hooks/useChain.js';
import { useLiveDevice, DEFAULT_LIVE_DEVICE } from '../hooks/useLiveDevice.js';
import { ADDR, CHAIN_ID } from '../config.js';
import { processorAbi } from '../lib/abi.js';
import { artifact, hashOf, PINNED_HASH, tamperedNetlist, INPUTS, OUTPUTS } from '../lib/circuit.js';
import { countdown, usdt } from '../lib/format.js';
import './VirtualDevice.css';

const shortHash = (h) => `${h.slice(0, 10)}…${h.slice(-6)}`;

function Bits({ label, names, values, outputs }) {
  return (
    <div className="bits">
      <p className="micro bits__label">{label}</p>
      <ul role="list" className="bits__row">
        {names.map((n, i) => (
          <li key={n} className={`bit ${values[i] ? 'is-on' : ''} ${outputs && i === 1 && values[i] ? 'is-relay' : ''}`}>
            <span className="bit__v num">{values[i]}</span>
            <span className="bit__n">{n.replaceAll('_', ' ').toLowerCase()}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function VirtualDevice() {
  const sim = useSimDevice();
  const toast = useToast();
  const reduce = useReducedMotion();
  const client = usePublicClient({ chainId: CHAIN_ID });
  const [pin, setPin] = useState(null); // { hash, source, bytes }
  const [pinning, setPinning] = useState(false);
  const [swap, setSwap] = useState(null); // { hash } when a modified netlist was offered

  const navigate = useNavigate();
  const { deviceId: param } = useParams();
  const slug = param && param !== 'demo' ? param : DEFAULT_LIVE_DEVICE;
  const liveAvailable = registryLive && circuitLive;
  const [live, setLive] = useState(false);
  const L = useLiveDevice(live, slug);
  const ld = L.data;

  // In live mode everything shown comes from X Layer + local evaluation of the on-chain netlist.
  const running = live ? !!ld : !!pin;
  const simRunning = !live && !!pin;
  const outputs = !running ? [0, 0, 0] : live ? ld.outputs : sim.outputs;
  const [vOwned, vRelay, vWarn] = outputs.map(Boolean);
  const state = !running ? 'off' : stateFrom({ owned: vOwned, relayOn: vRelay, graceWarning: vWarn });
  const light = !running ? 'off' : vRelay ? (vWarn ? 'grace' : vOwned ? 'owned' : 'on') : 'off';
  const paidUntil = live ? Number(ld?.device.paidUntil ?? 0) : sim.deviceLedger.paidUntil;
  const nowS = live ? L.now : sim.now;
  const graceDays = live ? Number(ld?.device.graceDays ?? 0) : sim.terms.graceDays;
  const left = paidUntil - nowS;
  const graceLeft = paidUntil + graceDays * 86400 - nowS;

  function toggleLive(on) {
    setLive(on);
    if (on) { setSwap(null); sim.setTamper(false); }
  }
  const progress = Number((sim.ledger.totalPaid * 1000n) / sim.terms.price) / 10;

  async function downloadAndPin() {
    setPinning(true);
    try {
      let hex = artifact.netlist;
      let source = 'local build (not taped out yet)';
      if (circuitLive && sim.online) {
        hex = await client.readContract({ address: ADDR.processor, abi: processorAbi, functionName: 'netlist', args: [ADDR.circuitId] });
        source = `X Layer · processor ${ADDR.processor.slice(0, 8)}… · circuit #${ADDR.circuitId}`;
      }
      await new Promise((r) => setTimeout(r, reduce ? 0 : 700));
      const hash = hashOf(hex);
      if (hash !== PINNED_HASH) throw new Error('Downloaded netlist does not match the expected hash.');
      setPin({ hash, source, bytes: (hex.length - 2) / 2 });
      toast({ title: 'Circuit pinned', body: `${artifact.gateCount} gates · ${shortHash(hash)}` });
    } catch (e) {
      toast({ tone: 'error', title: 'Could not pin the circuit', body: e.shortMessage || e.message });
    } finally {
      setPinning(false);
    }
  }

  function offerTampered() {
    const hash = hashOf(tamperedNetlist());
    setSwap({ hash });
    sim.setTamper(true); // device refuses the swap and raises its TAMPER input
  }
  function restore() { setSwap(null); sim.setTamper(false); }

  function pay(units) {
    const accepted = sim.pay(units);
    if (accepted === 0n) return toast({ title: 'Already owned', body: 'Nothing left to pay — it’s yours.' });
    toast({ title: `Paid ${usdt(accepted)} USDT (demo)`, body: sim.online ? 'Device updated.' : 'Queued — device is offline.' });
  }

  return (
    <>
      <Header />
      <main id="main" className="vd">
        <div className="wrap">
          <header className="vd__intro">
            <p className="vd__label">
              {live ? <><span className="tag tag--live">live</span> following <span className="mono">{slug}</span> on X Layer</> : <><span className="tag">demo</span> simulated payments · real circuit bytes</>}
            </p>
            <h1 className="vd__title">A machine, <span className="serif">in your browser.</span></h1>
            <label className={`switch vd__live ${liveAvailable ? '' : 'is-off'}`}>
              <input type="checkbox" role="switch" checked={live} disabled={!liveAvailable} onChange={(e) => toggleLive(e.target.checked)} />
              <span className="switch__track" aria-hidden="true"><span className="switch__thumb" /></span>
              <span>Live: follow device on X Layer{!liveAvailable && <small> · available once the device is registered on mainnet</small>}</span>
            </label>
            {live && L.error && <p className="vd__live-err" role="alert">{L.error}</p>}
          </header>

          <div className="vd__grid">
            {/* ── Product card ── */}
            <section className="vd__card" aria-label="Virtual device">
              {/* The room is the machine's output: lit when the relay is on, dark when it's off. */}
              <div className={`vd__studio vd__studio--${light}`}>
                <Picture slot="device-studio" alt="" focus="50% 45%" className="vd__backdrop" sizes="(min-width: 64rem) 45vw, 92vw" />
                <span className="vd__light" aria-hidden="true" />
                <div className={`vd__relay ${outputs[1] ? 'is-on' : ''}`} aria-hidden="true">
                  <span className="vd__relay-arm" />
                </div>
              </div>
              <StatusWord state={swap && !sim.owned ? 'refused' : state} size="md" tone="dark" />
              {live ? (
                <dl className="vd__lcd">
                  <div><dt>circuit</dt><dd>{L.pin ? `pinned ${shortHash(L.pin.hash)} · fetched from X Layer` : L.error ? 'refused' : 'downloading…'}</dd></div>
                  <div><dt>network</dt><dd>X Layer · circuit #{String(ADDR.circuitId)}</dd></div>
                  <div><dt>owned</dt><dd>{ld ? (ld.device.owned ? '1 (on chain)' : '0') : '…'}</dd></div>
                  <div><dt>credit</dt><dd className="num">{!running ? '…' : vOwned ? '∞ owned' : left > 0 ? countdown(left).text : graceLeft > 0 ? `grace ${countdown(graceLeft).text}` : 'expired'}</dd></div>
                  <div><dt>on-chain eval</dt><dd>{L.match == null ? '…' : L.match ? 'status() agrees with local eval' : 'MISMATCH with status()'}</dd></div>
                </dl>
              ) : (
                <dl className="vd__lcd">
                  <div><dt>circuit</dt><dd>{pin ? `pinned ${shortHash(pin.hash)}` : 'not pinned'}</dd></div>
                  <div><dt>network</dt><dd>{sim.online ? 'online' : 'offline — evaluating locally'}</dd></div>
                  <div><dt>nvs owned</dt><dd>{sim.ownedNvs ? '1 (set-only)' : '0'}</dd></div>
                  <div><dt>credit</dt><dd className="num">{!running ? '—' : sim.owned ? '∞ owned' : left > 0 ? countdown(left).text : graceLeft > 0 ? `grace ${countdown(graceLeft).text}` : 'expired'}</dd></div>
                </dl>
              )}
              <AnimatePresence>
                {swap && (
                  <motion.div className="vd__alert" role="alert"
                    initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                    <strong>Hash mismatch — netlist refused.</strong>
                    <span>Expected <span className="mono">{shortHash(PINNED_HASH)}</span>, got <span className="mono">{shortHash(swap.hash)}</span>. TAMPER = 1{sim.owned ? ', but OWNED keeps the relay on.' : ', relay locked.'}</span>
                  </motion.div>
                )}
              </AnimatePresence>
              {running && (
                <>
                  <Bits label={live ? 'inputs (from registry.inputBits)' : 'inputs'} names={INPUTS} values={live ? ld.bits : sim.bits} />
                  <Bits label="outputs" names={OUTPUTS} values={outputs} outputs />
                </>
              )}
            </section>

            {/* ── Steps ── */}
            <ol role="list" className="vd__steps">
              <li className={`vstep ${live ? 'is-locked' : ''}`}>
                <p className="vstep__no micro">{'{01}'}</p>
                <h2 className="vstep__title">Download &amp; pin circuit —</h2>
                <p className="vstep__desc">The device fetches the netlist once, checks keccak256 against the pinned hash, and keeps its own copy.</p>
                <button className="btn btn--signal" onClick={downloadAndPin} disabled={live || pinning || !!pin || (circuitLive && !sim.online)}>
                  {pin ? 'Pinned ✓' : pinning ? 'Downloading…' : 'Download & pin'}
                </button>
                {pin && <p className="vstep__note mono">{pin.bytes} bytes · {pin.source}</p>}
              </li>

              <li className={`vstep ${!simRunning ? 'is-locked' : ''}`}>
                <p className="vstep__no micro">{'{02}'}</p>
                <h2 className="vstep__title">Run offline —</h2>
                <p className="vstep__desc">Cut the network. The gates keep running on the device; payments made now arrive when it reconnects.</p>
                <label className="switch">
                  <input type="checkbox" role="switch" checked={!sim.online} disabled={!simRunning} onChange={(e) => sim.setOnline(!e.target.checked)} />
                  <span className="switch__track" aria-hidden="true"><span className="switch__thumb" /></span>
                  <span>{sim.online ? 'Online' : 'Offline'}</span>
                </label>
                {sim.pending > 0n && <p className="vstep__note">{usdt(sim.pending)} USDT waiting to sync</p>}
              </li>

              <li className={`vstep ${!simRunning ? 'is-locked' : ''}`}>
                <p className="vstep__no micro">{'{03}'}</p>
                <h2 className="vstep__title">Pay &amp; fast-forward —</h2>
                <p className="vstep__desc">Price {usdt(sim.terms.price, 0)} USDT · {usdt(sim.terms.dailyRate, 0)} USDT/day · {sim.terms.graceDays} grace days.</p>
                <div className="vstep__btns">
                  <button className="btn" disabled={!simRunning} onClick={() => pay(sim.terms.dailyRate)}>Pay 1 day</button>
                  <button className="btn" disabled={!simRunning} onClick={() => pay(sim.terms.dailyRate * 7n)}>Pay 7 days</button>
                  <button className="btn btn--signal" disabled={!simRunning} onClick={() => pay(sim.terms.price)}>Pay it off</button>
                </div>
                <div className="progress" role="progressbar" aria-label="Ownership" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
                  <span style={{ width: `${progress}%` }} />
                </div>
                <p className="vstep__note num">{usdt(sim.ledger.totalPaid)} / {usdt(sim.terms.price)} USDT toward ownership</p>
                <label className="slider">
                  <span className="micro">Time · day {sim.dayOffset.toFixed(1)}</span>
                  <input type="range" min="0" max="45" step="0.25" value={sim.dayOffset} disabled={!simRunning}
                    onChange={(e) => sim.setDayOffset(Number(e.target.value))} aria-valuetext={`day ${sim.dayOffset}`} />
                  <span className="slider__marks" aria-hidden="true"><span>active</span><span>grace</span><span>locked</span></span>
                </label>
              </li>

              <li className={`vstep ${!simRunning ? 'is-locked' : ''}`}>
                <p className="vstep__no micro">{'{04}'}</p>
                <h2 className="vstep__title">Tamper test —</h2>
                <p className="vstep__desc">Swap in a netlist with one wire moved. Its hash won’t match, so the device refuses it and raises TAMPER.</p>
                {swap ? (
                  <button className="btn" onClick={restore}>Restore original</button>
                ) : (
                  <button className="btn btn--alert" disabled={!simRunning} onClick={offerTampered}>Swap in modified netlist</button>
                )}
              </li>
            </ol>
          </div>

          <div className="vd__foot">
            <button className="btn btn--ghost" onClick={() => { sim.reset(); restore(); }}>Reset simulation</button>
            <TextLink to="/circuit">view circuit</TextLink>
            <TextLink to="/d/demo">device status page</TextLink>
            <p className="vd__honest"><Ring size={0.8} /> Payments here are simulated in your browser. The circuit bytes and evaluator are the real ones — the same bytes that get taped out on X Layer.</p>
          </div>
        </div>
      </main>
      <Footer />
      {live ? (
        <FloatingCta onClick={() => navigate(`/d/${slug}`)}>Pay on X Layer</FloatingCta>
      ) : (
        <FloatingCta onClick={() => (running ? pay(sim.terms.dailyRate) : downloadAndPin())}>
          {running ? 'Pay with USDT' : 'Start device'}
        </FloatingCta>
      )}
    </>
  );
}
