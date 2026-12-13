import React, { useState } from 'react';
import { PhoneCall, Plus, Trash2 } from 'lucide-react';
import type { FamilyMember } from '../types/trustx';

interface FamilyCirclePanelProps {
  members: FamilyMember[];
  onAddMember: (payload: {
    name: string;
    relationship: string;
    trustedPhone: string;
    verificationCodeword: string;
    voiceProfileNote: string;
  }) => Promise<void>;
  onDeleteMember: (memberId: number) => Promise<void>;
}

export const FamilyCirclePanel: React.FC<FamilyCirclePanelProps> = ({
  members,
  onAddMember,
  onDeleteMember,
}) => {
  const [memberName, setMemberName] = useState('');
  const [memberRel, setMemberRel] = useState('');
  const [memberPhone, setMemberPhone] = useState('');
  const [memberCodeword, setMemberCodeword] = useState('');
  const [memberNote, setMemberNote] = useState('');
  const [savingMember, setSavingMember] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMember(true);
    try {
      await onAddMember({
        name: memberName,
        relationship: memberRel,
        trustedPhone: memberPhone,
        verificationCodeword: memberCodeword,
        voiceProfileNote: memberNote,
      });
      setMemberName('');
      setMemberRel('');
      setMemberPhone('');
      setMemberCodeword('');
      setMemberNote('');
    } finally {
      setSavingMember(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 lg:col-span-7 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-white">Protected Family Circle</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Verified callback numbers and private challenge codewords for out-of-band identity verification.
          </p>
        </div>

        {members.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-6 text-center text-sm text-slate-400">
            No family members registered yet. Add a trusted relative using the form.
          </div>
        ) : (
          <div className="space-y-3">
            {members.map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {m.avatarUrl ? (
                    <img
                      src={m.avatarUrl}
                      alt={m.name}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 rounded-xl object-cover border border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 font-display text-sm font-semibold text-cyan-300 shrink-0">
                      {m.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white">
                      {m.name} <span className="text-xs font-normal text-slate-400">· {m.relationship}</span>
                    </div>
                    <div className="mt-1 text-xs font-mono text-cyan-300 break-words">
                      Trusted Phone: {m.trustedPhone} · Codeword: {m.verificationCodeword}
                    </div>
                    {m.voiceProfileNote && (
                      <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">{m.voiceProfileNote}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                  <a
                    href={`tel:${m.trustedPhone.replace(/[^+\d]/g, '')}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-800/70 bg-cyan-950/40 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-900/50 min-h-[40px]"
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    Call
                  </a>
                  <button
                    type="button"
                    onClick={() => onDeleteMember(m.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-rose-300 hover:bg-rose-950/40 min-h-[40px]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 lg:col-span-5 space-y-4 self-start"
      >
        <h3 className="text-base font-semibold text-white flex items-center gap-2">
          <Plus className="h-4 w-4 text-cyan-400" />
          Add Family Member
        </h3>
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
          <input
            type="text"
            required
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            placeholder="e.g., David Chen"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Relationship</label>
            <input
              type="text"
              required
              value={memberRel}
              onChange={(e) => setMemberRel(e.target.value)}
              placeholder="Brother"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Codeword</label>
            <input
              type="text"
              required
              value={memberCodeword}
              onChange={(e) => setMemberCodeword(e.target.value)}
              placeholder="Maple-Ridge-72"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">Verified Callback Phone</label>
          <input
            type="text"
            required
            value={memberPhone}
            onChange={(e) => setMemberPhone(e.target.value)}
            placeholder="+1 (555) 489-1120"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">Voice / Verification Note</label>
          <textarea
            rows={2}
            value={memberNote}
            onChange={(e) => setMemberNote(e.target.value)}
            placeholder="Optional baseline speech cues or callback rule"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={savingMember}
          className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60 transition-colors min-h-[44px]"
        >
          {savingMember ? 'Saving...' : 'Save to Family Circle'}
        </button>
      </form>
    </div>
  );
};
