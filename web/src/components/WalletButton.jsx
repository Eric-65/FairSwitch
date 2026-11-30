import { useAccount, useDisconnect, useSwitchChain } from 'wagmi';
import { CHAIN_ID } from '../config.js';
import { short } from '../lib/format.js';
import { walletErrorMessage } from '../lib/wallets.js';
import { useWalletModal } from './WalletModal.jsx';
import { useToast } from './Toaster.jsx';
import './WalletButton.css';

export default function WalletButton({ tone = 'light' }) {
  const { address, chainId, isConnected, connector } = useAccount();
  const { disconnect } = useDisconnect();
  const { switchChainAsync, isPending } = useSwitchChain();
  const { open, connecting } = useWalletModal();
  const toast = useToast();

  if (!isConnected) {
    return (
      <div className={`wallet wallet--${tone}`}>
        <button className="wallet__btn" onClick={open} disabled={!!connecting}>
          {connecting ? 'Check wallet…' : 'Connect wallet'}
        </button>
        <p className="wallet__hint">{connecting ? `Approve in ${connecting}` : 'OKX Wallet or MetaMask'}</p>
      </div>
    );
  }
  if (chainId !== CHAIN_ID) {
    const doSwitch = async () => {
      try { await switchChainAsync({ chainId: CHAIN_ID }); }
      catch (e) { toast({ tone: 'error', title: 'Network not switched', body: walletErrorMessage(e, connector?.name, 'switch') }); }
    };
    return (
      <div className={`wallet wallet--${tone}`}>
        <button className="wallet__btn wallet__btn--warn" onClick={doSwitch} disabled={isPending}>
          {isPending ? 'Switching…' : 'Switch to X Layer'}
        </button>
        <button className="wallet__btn wallet__btn--ghost" onClick={() => disconnect()}>Disconnect</button>
        <p className="wallet__hint">{connector?.name || 'Your wallet'} is on another network.</p>
      </div>
    );
  }
  return (
    <div className={`wallet wallet--${tone}`}>
      <span className="wallet__addr" title={address}>
        {connector?.icon ? <img src={connector.icon} alt="" width="18" height="18" /> : <span className="live-dot" aria-hidden="true" />}
        {short(address)} <span className="wallet__net">X Layer</span>
      </span>
      <button className="wallet__btn wallet__btn--ghost" onClick={() => disconnect()}>Disconnect</button>
    </div>
  );
}
