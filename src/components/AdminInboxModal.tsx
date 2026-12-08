import React, { useEffect, useState } from 'react';
import { Inbox, RefreshCw, Trash2, X } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';

export const AdminInboxModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { messages, loadAdminMessages, removeAdminMessage } = usePortfolio();
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    setLoading(true);
    try {
      await loadAdminMessages();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Contact Inbox"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/40 backdrop-blur-sm p-4 sm:p-6"
    >
      <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] overflow-hidden shadow-[0_24px_64px_rgba(44,30,22,0.16)]">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#E3DACD] bg-[#FBF8F3]">
          <div className="flex items-center gap-2.5">
            <Inbox className="w-4 h-4 text-[#2C1E16]" />
            <h2 className="text-base font-semibold text-[#2C1E16]">Portfolio Contact Inbox</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refresh()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#726155] hover:text-[#2C1E16] hover:border-[#2C1E16]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close inbox"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#726155] hover:text-[#2C1E16]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-[#FBF8F3]">
          {loading ? (
            <p className="text-sm text-[#726155]">Loading inquiries...</p>
          ) : messages.length === 0 ? (
            <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-10 text-center">
              <p className="text-sm text-[#726155]">No contact inquiries received yet.</p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#2C1E16]">{msg.subject}</h3>
                    <p className="text-xs text-[#8A786B] mt-0.5">
                      {msg.name} · {msg.email} · {msg.createdAtLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeAdminMessage(msg.id)}
                    aria-label={`Delete message from ${msg.name}`}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-[#E3DACD] text-[#8A786B] hover:text-rose-800 hover:border-rose-300 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-sm text-[#5A4A3F] leading-relaxed whitespace-pre-line">
                  {msg.message}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
