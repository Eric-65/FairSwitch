import { createConfig, http, fallback } from 'wagmi';
import { injected } from '@wagmi/core';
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
  injected({ target: 'phantom' }),
  injected(), // any other injected wallet (window.ethereum), e.g. a wallet's in-app browser
];

export const wagmiConfig = createConfig({
  chains: [xLayer],
  connectors,
  multiInjectedProviderDiscovery: true,
  transports: {
    [xLayer.id]: fallback([http('https://rpc.xlayer.tech'), http('https://xlayerrpc.okx.com')]),
  },
});
