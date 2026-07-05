import React from 'react';
import { SearchSession } from '../types';
import { History, Calendar, FileText, Tag, Trash2, CheckCircle2 } from 'lucide-react';

interface RecentSearchesProps {
  sessions: SearchSession[];
  onClearHistory: () => void;
  className?: string;
}

export default function RecentSearches({
  sessions,
  onClearHistory,
  className = '',
}: RecentSearchesProps) {
  if (sessions.length === 0) {
    return null;
  }

  return (
    <div className={`glass-panel rounded-3xl p-6 shadow-2xl relative overflow-hidden transition-all duration-300 ${className}`}>
      <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/[0.02] rounded-full blur-3xl pointer-events-none"></div>

      <div className="flex flex-col gap-5">
        {/* Component Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-500/10 rounded-xl text-indigo-400 border border-indigo-500/10">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-md font-semibold font-display text-slate-100">
                Recent Searches (سجل البحث الأخير)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Displays the last 5 search sessions saved locally
              </p>
            </div>
          </div>

          <button
            onClick={onClearHistory}
            className="text-slate-400 hover:text-rose-400 p-2 rounded-xl hover:bg-rose-500/10 border border-transparent hover:border-rose-500/10 transition-all flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
            title="مسح السجل كاملاً"
          >
            <Trash2 className="w-4 h-4" />
            <span className="hidden sm:inline">Clear History</span>
          </button>
        </div>

        {/* Sessions list */}
        <div className="flex flex-col gap-3.5">
          {sessions.map((session) => (
            <div
              key={session.id}
              className="p-4 rounded-2xl bg-black/35 border border-white/5 hover:border-white/10 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 group"
            >
              <div className="flex flex-col gap-2.5 flex-1">
                {/* Top line: Date and Match Count */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="flex items-center gap-1.5 text-slate-300 bg-white/5 py-1 px-2.5 rounded-lg border border-white/5 font-mono">
                    <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                    <span>{session.date}</span>
                  </div>

                  <div className={`flex items-center gap-1.5 font-bold py-1 px-2.5 rounded-lg border ${
                    session.matchCount > 0
                      ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/10'
                      : 'bg-rose-500/10 text-rose-300 border-rose-500/10'
                  }`}>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{session.matchCount} Match(es)</span>
                  </div>
                </div>

                {/* Filenames */}
                <div className="flex items-start gap-2 text-xs">
                  <FileText className="w-4 h-4 text-slate-400 mt-0.5 flex-shrink-0" />
                  <div className="flex-1">
                    <span className="text-slate-400 font-semibold font-display">Files analyzed: </span>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {session.filenames.map((name, index) => (
                        <span
                          key={index}
                          className="px-2 py-0.5 rounded-md bg-black/40 text-slate-300 font-mono text-[11px] border border-white/5 max-w-xs truncate"
                          title={name}
                        >
                          {name}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Keywords searched */}
                <div className="flex items-start gap-2 text-xs">
                  <Tag className="w-4 h-4 text-slate-400 mt-0.5 flex-shrink-0" />
                  <div className="flex-1">
                    <span className="text-slate-400 font-semibold font-display">Keywords list: </span>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {session.keywords.length > 0 ? (
                        session.keywords.map((kw, index) => (
                          <span
                            key={index}
                            className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-200 font-mono text-[11px] border border-indigo-500/10"
                          >
                            {kw}
                          </span>
                        ))
                      ) : (
                        <span className="text-slate-500 italic">None</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
