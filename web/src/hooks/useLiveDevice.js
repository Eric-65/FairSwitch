// "Live" mode for the virtual device: follow a device registered on X Layer.
// The netlist is fetched from the TapeOut processor (not the bundled copy), checked against the
// pinned hash, and evaluated locally with the device's real input bits from the registry.
// The registry's own status() (which calls the processor's eval()) is read alongside for comparison.
import { useEffect, useState } from 'react';
import { usePublicClient } from 'wagmi';
import { ADDR, CHAIN_ID } from '../config.js';
import { processorAbi, registryAbi } from '../lib/abi.js';
import { hashOf, PINNED_HASH, loadCircuit, evaluateWithSignals } from '../lib/circuit.js';
import { toDeviceId } from '../lib/device.js';

export const DEFAULT_LIVE_DEVICE = 'fairswitch-demo-001';

export function useLiveDevice(enabled, slug = DEFAULT_LIVE_DEVICE) {
  const client = usePublicClient({ chainId: CHAIN_ID });
  const [pin, setPin] = useState(null);   // { circuit, hash, bytes }
  const [data, setData] = useState(null); // { device, bits, outputs, chain, at }
  const [error, setError] = useState(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  // 1. Download + pin the netlist from chain (once).
  useEffect(() => {
    if (!enabled || pin) return;
    let live = true;
    (async () => {
      try {
        const hex = await client.readContract({ address: ADDR.processor, abi: processorAbi, functionName: 'netlist', args: [ADDR.circuitId] });
        const hash = hashOf(hex);
        if (hash !== PINNED_HASH) throw new Error(`netlist(${ADDR.circuitId}) hash ${hash.slice(0, 10)}… does not match the pinned hash: refusing to run it.`);
        if (live) setPin({ circuit: loadCircuit(hex), hash, bytes: (hex.length - 2) / 2 });
      } catch (e) { if (live) setError(e.shortMessage || e.message); }
    })();
    return () => { live = false; };
  }, [enabled, pin, client]);

  // 2. Follow the device: read its inputs from the registry, evaluate locally, compare with status().
  useEffect(() => {
    if (!enabled || !pin) return;
    const deviceId = toDeviceId(slug);
    let live = true;
    const read = async () => {
      try {
        const base = { address: ADDR.registry, abi: registryAbi, args: [deviceId] };
        const [device, packed, chain] = await Promise.all([
          client.readContract({ ...base, functionName: 'getDevice' }),
          client.readContract({ ...base, functionName: 'inputBits' }),
          client.readContract({ ...base, functionName: 'status' }),
        ]);
        const bits = [0, 1, 2, 3, 4, 5].map((i) => (Number(packed) >> i) & 1);
        const { outputs } = evaluateWithSignals(pin.circuit, bits);
        if (live) { setData({ device, bits, outputs, chain: chain.map(Number), at: Date.now() }); setError(null); }
      } catch (e) {
        if (live) setError(/UnknownDevice/.test(e.message) ? `Device “${slug}” is not registered on X Layer yet.` : e.shortMessage || e.message);
      }
    };
    read();
    const t = setInterval(read, 15_000);
    return () => { live = false; clearInterval(t); };
  }, [enabled, pin, slug, client]);

  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, [enabled]);

  return { pin, data, error, now, match: data ? data.outputs.every((v, i) => v === data.chain[i]) : null };
}
