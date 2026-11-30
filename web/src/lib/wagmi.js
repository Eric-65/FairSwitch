import { createConfig, http, fallback } from 'wagmi';
import { injected } from '@wagmi/core';
import { walletConnect } from 'wagmi/connectors';
import { defineChain } from 'viem';

export const xLayer = defineChain({
  id: 196,
  name: 'X Layer',
  nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'] } },
  blockExplorers: { default: { name: 'OKLink', url: 'https://www.oklink.com/x-layer' } },
});

// Legacy (pre-EIP-6963) injections. Wallets that announce themselves via EIP-6963 are added
// automatically by wagmi (multiInjectedProviderDiscovery) with their own name + icon; the
// wallet picker prefers those and falls back to these.
export const connectors = [
  injected({ target: { id: 'okxLegacy', name: 'OKX Wallet', provider: (w) => w?.okxwallet } }),
  injected({ target: 'metaMask' }),
  injected(), // any other injected wallet (window.ethereum), e.g. a wallet's in-app browser
];

// WalletConnect: connect a phone wallet from a desktop browser (QR code) or from a phone browser
// without a built-in wallet. Needs a project ID from cloud.reown.com; hidden when it's not set.
export const WC_PROJECT_ID = import.meta.env.VITE_WC_PROJECT_ID || null;
// wagmi's WalletConnect connector loads its SDK (~230 kB gzipped) and opens a relay socket on
// every page load. Defer that until someone picks WalletConnect, unless they used it last time
// (so their session reconnects).
function lazy(factory) {
  return (config) => {
    const c = factory(config);
    let ready = false;
    const usedLast = () => { try { return /walletConnect/.test(localStorage.getItem('wagmi.recentConnectorId') || ''); } catch { return false; } };
    return {
      ...c,
      async setup() { if (usedLast()) { ready = true; return c.setup.call(this); } },
      // wagmi's auto-reconnect asks every connector; don't wake WalletConnect just to say no.
      async isAuthorized() { return ready || usedLast() ? c.isAuthorized.call(this) : false; },
      async getProvider(args) { return ready || usedLast() ? c.getProvider.call(this, args) : undefined; },
      async connect(args) {
        if (!ready) { ready = true; await c.setup.call(this); }
        return c.connect.call(this, args);
      },
    };
  };
}

if (WC_PROJECT_ID) {
  connectors.push(lazy(walletConnect({
    projectId: WC_PROJECT_ID,
    showQrModal: true,
    qrModalOptions: { themeMode: 'dark', themeVariables: { '--wcm-z-index': '200', '--wcm-accent-color': '#ff4f00' } },
    metadata: {
      name: 'FairSwitch',
      description: 'Pay-as-you-go machines that unlock for good once paid off.',
      url: typeof window !== 'undefined' ? window.location.origin : 'https://fairswitch-pi.vercel.app',
      icons: [typeof window !== 'undefined' ? `${window.location.origin}/favicon.svg` : ''],
    },
  })));
}

export const wagmiConfig = createConfig({
  chains: [xLayer],
  connectors,
  multiInjectedProviderDiscovery: true,
  transports: {
    [xLayer.id]: fallback([http('https://rpc.xlayer.tech'), http('https://xlayerrpc.okx.com')]),
  },
});
