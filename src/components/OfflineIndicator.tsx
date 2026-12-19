import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  lang?: 'ta' | 'en';
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ lang = 'en' }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-950 px-3.5 py-2 text-xs font-semibold text-amber-100 shadow-lg">
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
      <span>
        {lang === 'ta'
          ? 'இணையம் இல்லை (Offline) — இணைப்பு வந்ததும் மீண்டும் முயற்சிக்கவும்'
          : 'You are offline — reconnect to send files to the shop'}
      </span>
    </div>
  );
};
