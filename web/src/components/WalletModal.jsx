import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useAccount, useConnect, useConnectors, useDisconnect, useSwitchChain } from 'wagmi';
import { CHAIN_ID } from '../config.js';
import { KNOWN_WALLETS, KNOWN_RDNS, HIDDEN_RDNS, XLAYER_NETWORK, isMobile, walletErrorMessage, withTimeout } from '../lib/wallets.js';
import { useToast } from './Toaster.jsx';
import { PixelChevron } from './Pixel.jsx';
import Ring from './Ring.jsx';
import './WalletModal.css';

const Ctx = createContext({ open: () => {}, close: () => {}, connecting: null });
export const useWalletModal = () => useContext(Ctx);

export function WalletModalProvider({ children }) {
  const [isOpen, setOpen] = useState(false);
  const [connecting, setConnecting] = useState(null);
  const rows = useWalletRows();
  const connectTo = useConnectFlow();
  const close = useCallback(() => setOpen(false), []);
  // One wallet in this browser (e.g. inside OKX Wallet's or MetaMask's app browser):
  // "Connect wallet" connects to it straight away. Otherwise show the picker.
  const open = useCallback(async () => {
    const detected = [...rows.known, ...rows.others].filter((r) => r.connector);
    if (detected.length !== 1) return setOpen(true);
    setConnecting(detected[0].name);
    const err = await connectTo(detected[0]);
    setConnecting(null);
    if (err && !err.cancelled) setOpen(true);
  }, [rows, connectTo]);
  const value = useMemo(() => ({ open, close, connecting }), [open, close, connecting]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <AnimatePresence>{isOpen && <WalletModal onClose={close} rows={rows} connectTo={connectTo} />}</AnimatePresence>
    </Ctx.Provider>
  );
}

/** Resolve which connectors actually have a wallet behind them in this browser. */
function useAvailability(connectors) {
  const [ready, setReady] = useState({});
  useEffect(() => {
    let live = true;
    // WalletConnect is never "detected" here, and probing it would load its SDK on every page.
    const local = connectors.filter((c) => c.id !== 'walletConnect');
    const check = () => Promise.all(local.map(async (c) => {
      try { return [c.uid, !!(await c.getProvider())]; } catch { return [c.uid, false]; }
    })).then((pairs) => { if (live) setReady(Object.fromEntries(pairs)); });
    check();
    // Some in-app wallet browsers inject their provider after the page starts; look again.
    const timers = [300, 1000, 2500].map((ms) => setTimeout(check, ms));
    window.addEventListener('ethereum#initialized', check);
    window.addEventListener('load', check);
    return () => {
      live = false;
      timers.forEach(clearTimeout);
      window.removeEventListener('ethereum#initialized', check);
      window.removeEventListener('load', check);
    };
  }, [connectors]);
  return ready;
}

/** Known wallets (OKX, MetaMask) plus any other injected wallets, each with its connector if present. */
function useWalletRows() {
  const connectors = useConnectors();
  const avail = useAvailability(connectors);
  return useMemo(() => {
    const byId = new Map(connectors.map((c) => [c.id, c]));
    const known = KNOWN_WALLETS.map((w) => {
      const eip6963 = w.rdns.map((r) => byId.get(r)).find(Boolean);
      const legacy = byId.get(w.legacyId);
      const connector = eip6963 || (legacy && avail[legacy.uid] ? legacy : null);
      return { ...w, connector, icon: eip6963?.icon };
    });
    const others = connectors
      .filter((c) => c.type === 'injected' && !KNOWN_RDNS.has(c.id) && !HIDDEN_RDNS.has(c.id) && c.id !== 'injected' && !KNOWN_WALLETS.some((w) => w.legacyId === c.id))
      .map((c) => ({ key: c.uid, name: c.name, monogram: c.name.slice(0, 2).toUpperCase(), connector: c, icon: c.icon }));
    const generic = byId.get('injected');
    const anyDetected = known.some((w) => w.connector) || others.length > 0;
    const genericIsHidden = typeof window !== 'undefined' && !!window.ethereum?.isPhantom;
    if (generic && avail[generic.uid] && !anyDetected && !genericIsHidden) {
      others.push({ key: 'injected', name: 'Browser wallet', monogram: 'W', connector: generic, note: 'Detected in this browser' });
    }
    const wcConnector = connectors.find((c) => c.id === 'walletConnect');
    const wc = wcConnector ? {
      key: 'wc', name: 'WalletConnect', monogram: 'WC', connector: wcConnector, isWc: true,
      note: isMobile() ? 'Stay in this browser, approve in your wallet app' : 'Scan a QR code with OKX Wallet or MetaMask',
    } : null;
    return { known, others, wc };
  }, [connectors, avail]);
}

/**
 * Connect, then ask for X Layer as its own step so a slow or hidden "Add network" prompt
 * (common in mobile wallets) never leaves anything stuck. Resolves to null once connected,
 * or to { message, cancelled } if the connection itself failed.
 */
function useConnectFlow() {
  const { connectAsync } = useConnect();
  const { disconnectAsync } = useDisconnect();
  const { switchChainAsync } = useSwitchChain();
  const { isConnected } = useAccount();
  const toast = useToast();
  return useCallback(async (row, onConnected) => {
    let res;
    try {
      if (isConnected) await disconnectAsync();
      if (row.isWc) toast({ key: 'chain', tone: 'pending', title: 'WalletConnect', body: isMobile() ? 'Pick your wallet app, approve there, then come back to this tab.' : 'Scan the QR code with OKX Wallet or MetaMask on your phone.' });
      // WalletConnect waits for a QR scan or a trip to the wallet app, so give it longer.
      res = await withTimeout(connectAsync({ connector: row.connector }), row.isWc ? 300_000 : 60_000);
    } catch (e) {
      const message = walletErrorMessage(e, row.name);
      const cancelled = /cancel|reject/i.test(message) && !/X Layer/.test(message);
      if (!onConnected) toast({ key: 'chain', tone: cancelled ? undefined : 'error', title: cancelled ? 'Connection cancelled' : 'Couldn’t connect', body: message });
      return { message, cancelled };
    }
    onConnected?.();
    if (res.chainId === CHAIN_ID) { toast({ key: 'chain', title: `Connected with ${row.name}`, body: 'You’re on X Layer.' }); return null; }
    toast({ key: 'chain', tone: 'pending', title: `Approve X Layer in ${row.name}`, body: 'Your wallet should ask to add or switch to X Layer. If nothing appears, open the wallet app.' });
    try {
      await withTimeout(switchChainAsync({ chainId: CHAIN_ID, connector: row.connector }), 90_000);
      toast({ key: 'chain', title: `Connected with ${row.name}`, body: 'You’re on X Layer.' });
    } catch (e) {
      toast({ key: 'chain', tone: 'error', title: 'Not on X Layer yet', body: walletErrorMessage(e, row.name, 'switch'), ttl: 12000 });
    }
    return null;
  }, [isConnected, connectAsync, disconnectAsync, switchChainAsync, toast]);
}

function Icon({ src, monogram }) {
  if (src) return <img className="wm__icon" src={src} alt="" width="40" height="40" />;
  return <span className="wm__icon wm__icon--mono" aria-hidden="true">{monogram}</span>;
}

function WalletModal({ onClose, rows, connectTo }) {
  const reduce = useReducedMotion();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const panelRef = useRef(null);
  const mobile = isMobile();
  const here = typeof window !== 'undefined' ? window.location.href : '';

  // Esc closes; focus the panel on open; restore focus on close.
  useEffect(() => {
    const prev = document.activeElement;
    panelRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.documentElement.classList.add('modal-open');
    return () => {
      window.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('modal-open');
      prev?.focus?.();
    };
  }, [onClose]);

  async function connect(row) {
    // WalletConnect shows its own QR / wallet list; step out of the way and report via toasts.
    if (row.isWc) { onClose(); connectTo(row); return; }
    setBusy(row.key); setError(null);
    const err = await connectTo(row, () => { setBusy(null); onClose(); });
    if (err) { setError(err.message); setBusy(null); }
  }

  function Row({ row }) {
    const detected = !!row.connector;
    const label = row.isWc ? (mobile ? 'Connect' : 'QR code')
      : detected ? (busy === row.key ? 'Check wallet…' : 'Detected') : mobile ? 'Open in app' : 'Install';
    const inner = (
      <>
        <Icon src={row.icon} monogram={row.monogram} />
        <span className="wm__name">
          {row.name}
          {row.note && <small>{row.note}</small>}
        </span>
        <span className={`wm__status ${detected ? 'is-detected' : ''}`}>{label}</span>
        <PixelChevron />
      </>
    );
    if (detected) {
      return (
        <button type="button" className="wm__row" onClick={() => connect(row)} disabled={!!busy}>
          {inner}
        </button>
      );
    }
    if (!row.install) return null;
    const href = mobile && row.deeplink ? row.deeplink(here) : row.install;
    return (
      <a className="wm__row" href={href} target={mobile ? undefined : '_blank'} rel="noreferrer">
        {inner}
      </a>
    );
  }

  return (
    <motion.div
      className="wm"
      role="presentation"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        ref={panelRef}
        className="wm__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wm-title"
        tabIndex={-1}
        initial={reduce ? { opacity: 0 } : { y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={reduce ? { opacity: 0 } : { y: 40, opacity: 0 }}
        transition={{ duration: 0.3, ease: [0.2, 0.7, 0.2, 1] }}
      >
        <div className="wm__head">
          <h2 id="wm-title" className="wm__title">Connect a wallet</h2>
          <button type="button" className="wm__close" onClick={onClose} aria-label="Close">
            <span /><span />
          </button>
        </div>
        <p className="wm__lede">
          FairSwitch runs on <strong>X Layer</strong>. Payments are in USDT.
          {mobile && (rows.wc
            ? ' On a phone, open FairSwitch in your wallet app, or use WalletConnect.'
            : ' On a phone, open FairSwitch inside your wallet app to connect.')}
        </p>

        <ul role="list" className="wm__list">
          {rows.known.map((r) => <li key={r.key}><Row row={r} /></li>)}
          {rows.wc && <li><Row row={rows.wc} /></li>}
        </ul>

        {rows.others.length > 0 && (
          <>
            <p className="wm__sub micro">Also detected</p>
            <ul role="list" className="wm__list">
              {rows.others.map((r) => <li key={r.key}><Row row={r} /></li>)}
            </ul>
          </>
        )}

        {error && <p className="wm__error" role="alert">{error}</p>}

        <details className="wm__net">
          <summary>Add X Layer to your wallet by hand</summary>
          <dl>
            {XLAYER_NETWORK.map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd className="mono">{v}</dd></div>
            ))}
          </dl>
          <p>MetaMask: Settings → Networks → Add a network → Add a network manually.</p>
        </details>

        <p className="wm__foot"><Ring size={0.8} /> FairSwitch never asks for your seed phrase or private key.</p>
      </motion.div>
    </motion.div>
  );
}

export default WalletModal;
