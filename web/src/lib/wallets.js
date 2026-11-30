// Wallets the picker always shows, in order. Deep links open this site inside the wallet's
// in-app browser on phones (where the wallet's provider is injected).
const enc = encodeURIComponent;

export const KNOWN_WALLETS = [
  {
    key: 'okx',
    name: 'OKX Wallet',
    monogram: 'OKX',
    rdns: ['com.okex.wallet'],
    legacyId: 'okxLegacy',
    note: 'Recommended for X Layer',
    install: 'https://www.okx.com/web3',
    deeplink: (url) => `okx://wallet/dapp/url?dappUrl=${enc(url)}`,
  },
  {
    key: 'metamask',
    name: 'MetaMask',
    monogram: 'MM',
    rdns: ['io.metamask', 'io.metamask.mobile', 'io.metamask.flask'],
    legacyId: 'metaMask',
    install: 'https://metamask.io/download/',
    deeplink: (url) => `https://metamask.app.link/dapp/${url.replace(/^https?:\/\//, '')}`,
  },
  {
    key: 'phantom',
    name: 'Phantom',
    monogram: 'P',
    rdns: ['app.phantom'],
    legacyId: 'phantom',
    note: 'May not support X Layer',
    install: 'https://phantom.com/download',
    deeplink: (url) => `https://phantom.app/ul/browse/${enc(url)}?ref=${enc(new URL(url).origin)}`,
  },
];

export const KNOWN_RDNS = new Set(KNOWN_WALLETS.flatMap((w) => w.rdns));

export function isMobile() {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

/** Error codes along the whole `cause` chain (wagmi wraps wallet errors). */
function codes(err) {
  const out = [];
  for (let e = err, i = 0; e && i < 6; e = e.cause, i++) if (e.code != null) out.push(e.code);
  return out;
}

/**
 * Turn wallet / RPC errors into a sentence a person can act on.
 * context 'switch': the error came from switching/adding X Layer. wagmi reports a failed
 * wallet_addEthereumChain as "user rejected" even when the wallet simply can't add the chain,
 * so only treat it as a cancel when the wallet itself returned 4001.
 */
export function walletErrorMessage(err, walletName = 'Your wallet', context = 'connect') {
  const all = codes(err);
  const msg = `${err?.shortMessage || err?.message || ''}`;
  const innermost = (() => { let e = err; while (e?.cause) e = e.cause; return e; })();
  const walletCancelled = all.includes(4001) && (context !== 'switch' || innermost?.code === 4001);
  if (walletCancelled || (context !== 'switch' && /user rejected|denied|cancel/i.test(msg))) return 'You cancelled the request in your wallet.';
  if (all.includes(-32002) || /already pending/i.test(msg)) return `${walletName} already has a request open. Open the wallet and finish or close it.`;
  if (/provider not found|ProviderNotFound/i.test(msg)) return `${walletName} isn’t available in this browser.`;
  if (context === 'switch' || all.includes(4902) || /unrecognized chain|chain.*not.*(added|supported)/i.test(msg))  {
    const alt = ['OKX Wallet', 'MetaMask'].filter((n) => n !== walletName).join(' or ');
    return `${walletName} couldn’t switch to X Layer. Add X Layer (chain 196) in the wallet, or try ${alt}.`;
  }
  return msg.split('\n')[0] || 'Something went wrong. Try again.';
}
