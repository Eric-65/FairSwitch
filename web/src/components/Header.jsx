import { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { NavLink, useLocation } from 'react-router-dom';
import Wordmark from './Wordmark.jsx';
import { PixelChevron } from './Pixel.jsx';
import WalletButton from './WalletButton.jsx';
import './Header.css';

const ROWS = [
  { to: '/', label: 'Home' },
  { to: '/device/demo', label: 'Virtual device' },
  { to: '/d/demo', label: 'Device status' },
  { to: '/operator', label: 'Operator' },
  { to: '/circuit', label: 'Circuit' },
];

// Reads the background behind the header so the scrolled band matches it (light or dark).
function toneBelow(y) {
  let el = document.elementFromPoint(Math.round(window.innerWidth / 2), y);
  while (el && el !== document.documentElement) {
    const c = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
    if (c && (c.length < 4 || Number(c[3]) > 0.5)) {
      const [r, g, b] = c.map(Number);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140 ? 'light' : 'dark';
    }
    el = el.parentElement;
  }
  return null;
}

export default function Header({ hideWordmark = false, tone = 'auto' }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [autoTone, setAutoTone] = useState('dark');
  const headerRef = useRef(null);
  const id = useId();
  const reduce = useReducedMotion();
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      setScrolled(window.scrollY > 12);
      const h = headerRef.current;
      if (tone !== 'auto' || !h) return;
      h.style.visibility = 'hidden'; // look through the header itself
      const t = toneBelow(Math.max(0, h.getBoundingClientRect().bottom - 4));
      h.style.visibility = '';
      if (t) setAutoTone(t);
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', on, { passive: true });
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, [tone]);
  useEffect(() => {
    document.documentElement.classList.toggle('menu-open', open);
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <header ref={headerRef} className={`site-header site-header--${tone === 'auto' ? autoTone : tone} ${scrolled && !open ? 'is-scrolled' : ''}`}>
        <div className={`site-header__mark ${hideWordmark && !open ? 'is-hidden' : ''}`}>
          <Wordmark />
        </div>
        <button
          className={`menu-btn ${open ? 'is-open' : ''}`}
          aria-expanded={open}
          aria-controls={id}
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((o) => !o)}
        >
          <span /><span />
        </button>
      </header>

      <AnimatePresence>
        {open && (
          <motion.nav
            id={id}
            className="menu"
            aria-label="Main"
            initial={reduce ? { opacity: 0 } : { clipPath: 'circle(0% at calc(100% - 3.5rem) 2.5rem)' }}
            animate={reduce ? { opacity: 1 } : { clipPath: 'circle(150% at calc(100% - 3.5rem) 2.5rem)' }}
            exit={reduce ? { opacity: 0 } : { clipPath: 'circle(0% at calc(100% - 3.5rem) 2.5rem)' }}
            transition={{ duration: reduce ? 0.15 : 0.55, ease: [0.65, 0, 0.35, 1] }}
          >
            <ul role="list" className="menu__rows">
              {ROWS.map((r, i) => (
                <motion.li
                  key={r.to}
                  initial={reduce ? false : { opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: reduce ? 0 : 0.18 + i * 0.04, duration: 0.4 }}
                >
                  <NavLink to={r.to} className="menu__row" end>
                    <span>{r.label}</span>
                    <PixelChevron />
                  </NavLink>
                </motion.li>
              ))}
            </ul>
            <div className="menu__foot">
              <WalletButton tone="dark" />
              <p className="menu__note">USDT on X Layer · rules on TapeOut</p>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </>
  );
}
