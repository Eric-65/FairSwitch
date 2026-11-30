import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useAccount, useConnect, useConnectors, useDisconnect, useSwitchChain } from 'wagmi';
import { CHAIN_ID } from '../config.js';
import { KNOWN_WALLETS, KNOWN_RDNS, HIDDEN_RDNS, isMobile, walletErrorMessage } from '../lib/wallets.js';
import { PixelChevron } from './Pixel.jsx';
import Ring from './Ring.jsx';
import './WalletModal.css';

const Ctx = createContext({ open: () => {}, close: () => {} });
export const useWalletModal = () => useContext(Ctx);

export function WalletModalProvider({ children }) {
  const [isOpen, setOpen] = useState(false);
  const value = useMemo(() => ({ open: () => setOpen(true), close: () => setOpen(false) }), []);
  return (
    <Ctx.Provider value={value}>
      {children}
      <AnimatePresence>{isOpen && <WalletModal onClose={value.close} />}</AnimatePresence>
    </Ctx.Provider>
  );
}

/** Resolve which connectors actually have a wallet behind them in this browser. */
function useAvailability(connectors) {
  const [ready, setReady] = useState({});
  useEffect(() => {
    let live = true;
    Promise.all(connectors.map(async (c) => {
      try { return [c.uid, !!(await c.getProvider())]; } catch { return [c.uid, false]; }
    })).then((pairs) => { if (live) setReady(Object.fromEntries(pairs)); });
    return () => { live = false; };
  }, [connectors]);
  return ready;
}

function Icon({ src, monogram }) {
  if (src) return <img className="wm__icon" src={src} alt="" width="40" height="40" />;
  return <span className="wm__icon wm__icon--mono" aria-hidden="true">{monogram}</span>;
}

function WalletModal({ onClose }) {
  const reduce = useReducedMotion();
  const connectors = useConnectors();
  const avail = useAvailability(connectors);
  const { connectAsync } = useConnect();
  const { disconnectAsync } = useDisconnect();
  const { switchChainAsync } = useSwitchChain();
  const { isConnected } = useAccount();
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

  const rows = useMemo(() => {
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
    return { known, others };
  }, [connectors, avail]);

  async function connect(row) {
    setBusy(row.key); setError(null);
    try {
      if (isConnected) await disconnectAsync();
      const res = await connectAsync({ connector: row.connector });
      if (res.chainId !== CHAIN_ID) {
        try { await switchChainAsync({ chainId: CHAIN_ID, connector: row.connector }); }
        catch (e) { setError(walletErrorMessage(e, row.name, 'switch')); setBusy(null); return; }
      }
      onClose();
    } catch (e) {
      setError(walletErrorMessage(e, row.name));
    } finally {
      setBusy(null);
    }
  }

  function Row({ row }) {
    const detected = !!row.connector;
    const label = detected ? (busy === row.key ? 'Connecting…' : 'Detected') : mobile ? 'Open in app' : 'Install';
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
          {mobile && ' On a phone, open FairSwitch inside your wallet app to connect.'}
        </p>

        <ul role="list" className="wm__list">
          {rows.known.map((r) => <li key={r.key}><Row row={r} /></li>)}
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

        <p className="wm__foot"><Ring size={0.8} /> FairSwitch never asks for your seed phrase or private key.</p>
      </motion.div>
    </motion.div>
  );
}

export default WalletModal;
