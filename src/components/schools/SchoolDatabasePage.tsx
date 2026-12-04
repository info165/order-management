import React, { useEffect, useMemo, useState } from 'react';
import {
  Target,
  Search,
  PhoneCall,
  PhoneOff,
  ThumbsUp,
  ThumbsDown,
  HelpCircle,
  X,
  RefreshCw,
  MapPin,
  User,
  Mail,
  Phone,
  StickyNote,
  UserCheck,
  ChevronDown,
  CheckSquare,
  Square,
  Users,
  Lock,
  Calendar,
  ExternalLink
} from 'lucide-react';
import { SchoolLead, UserProfile, LeadContactStatus, LeadInterestStatus, Agent } from '../../types';
import {
  subscribeToRealtimeSchoolLeads,
  updateSchoolLead,
  updateSchoolLeadInternalNotes,
  assignSchoolLeads,
  importSchoolLeads,
  getAgents
} from '../../services/dataService';
import { buildGoogleCalendarUrl } from '../../utils/googleCalendar';

interface SchoolDatabasePageProps {
  currentUser: UserProfile;
}

const CONTACT_LABEL: Record<LeadContactStatus, string> = {
  NOT_CONTACTED: 'Not Contacted',
  CONTACTED: 'Contacted'
};

const INTEREST_LABEL: Record<LeadInterestStatus, string> = {
  UNKNOWN: 'Unknown',
  INTERESTED: 'Interested',
  NOT_INTERESTED: 'Not Interested'
};

export const SchoolDatabasePage: React.FC<SchoolDatabasePageProps> = ({ currentUser }) => {
  const canEdit = currentUser.role === 'SUPER_ADMIN';
  const canImport = currentUser.role === 'SUPER_ADMIN';
  const canAssign = currentUser.role === 'SUPER_ADMIN';

  const [leads, setLeads] = useState<SchoolLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);

  // Bulk "Assign to Partner" - a Partner can only ever see the exact leads
  // selected here, never the rest of the 491-school database.
  const [agents, setAgents] = useState<Agent[]>([]);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showAssignPicker, setShowAssignPicker] = useState(false);
  const [assignAgentId, setAssignAgentId] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'JNV' | 'KV'>('ALL');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [districtFilter, setDistrictFilter] = useState('ALL');
  const [contactFilter, setContactFilter] = useState<'ALL' | LeadContactStatus>('ALL');
  const [interestFilter, setInterestFilter] = useState<'ALL' | LeadInterestStatus>('ALL');

  const [selectedLead, setSelectedLead] = useState<SchoolLead | null>(null);
  const [editContactStatus, setEditContactStatus] = useState<LeadContactStatus>('NOT_CONTACTED');
  const [editContactedDate, setEditContactedDate] = useState('');
  const [editInterestStatus, setEditInterestStatus] = useState<LeadInterestStatus>('UNKNOWN');
  const [editNotes, setEditNotes] = useState('');
  const [editAgentName, setEditAgentName] = useState('');
  const [editFollowUpDate, setEditFollowUpDate] = useState('');
  const [editInternalNotes, setEditInternalNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsubscribe = subscribeToRealtimeSchoolLeads((data) => {
      setLeads(data);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!canAssign) return;
    getAgents().then(setAgents).catch(() => {});
  }, [canAssign]);

  const regions = useMemo(() => Array.from(new Set(leads.map(l => l.region))).sort(), [leads]);
  const states = useMemo(
    () =>
      Array.from(
        new Set(leads.filter(l => regionFilter === 'ALL' || l.region === regionFilter).map(l => l.state))
      ).sort(),
    [leads, regionFilter]
  );
  const districts = useMemo(
    () =>
      Array.from(
        new Set(
          leads
            .filter(l => (regionFilter === 'ALL' || l.region === regionFilter) && (stateFilter === 'ALL' || l.state === stateFilter))
            .map(l => l.district)
            .filter((d): d is string => !!d)
        )
      ).sort(),
    [leads, regionFilter, stateFilter]
  );

  const filteredLeads = useMemo(() => {
    const term = search.trim().toLowerCase();
    return leads.filter(l => {
      if (regionFilter !== 'ALL' && l.region !== regionFilter) return false;
      if (typeFilter !== 'ALL' && l.schoolType !== typeFilter) return false;
      if (stateFilter !== 'ALL' && l.state !== stateFilter) return false;
      if (districtFilter !== 'ALL' && l.district !== districtFilter) return false;
      if (contactFilter !== 'ALL' && l.contactStatus !== contactFilter) return false;
      if (interestFilter !== 'ALL' && l.interestStatus !== interestFilter) return false;
      if (term) {
        const hay = `${l.schoolName} ${l.principalName || ''} ${l.district || ''} ${l.agentName || ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [leads, search, regionFilter, typeFilter, stateFilter, districtFilter, contactFilter, interestFilter]);

  const stats = useMemo(() => {
    const total = leads.length;
    const contacted = leads.filter(l => l.contactStatus === 'CONTACTED').length;
    const interested = leads.filter(l => l.interestStatus === 'INTERESTED').length;
    const notContacted = total - contacted;
    return { total, contacted, interested, notContacted };
  }, [leads]);

  const openLead = (lead: SchoolLead) => {
    setSelectedLead(lead);
    setEditContactStatus(lead.contactStatus);
    setEditContactedDate(lead.contactedDate || '');
    setEditInterestStatus(lead.interestStatus);
    setEditNotes(lead.notes || '');
    setEditAgentName(lead.agentName || '');
    setEditFollowUpDate(lead.followUpDate || '');
    setEditInternalNotes(lead.internalNotes || '');
    setSaveError(null);
  };

  const closeLead = () => setSelectedLead(null);

  const handleSave = async () => {
    if (!selectedLead) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      await updateSchoolLead(
        selectedLead.leadId,
        {
          contactStatus: editContactStatus,
          contactedDate: editContactedDate || undefined,
          interestStatus: editInterestStatus,
          notes: editNotes.trim() || undefined,
          agentName: editAgentName.trim() || undefined,
          followUpDate: editFollowUpDate || undefined
        },
        currentUser
      );
      // Internal notes are a separate, Admin-only write (never sent to a
      // Partner's update, and skipped entirely if this viewer can't see the
      // field in the first place).
      if (canEdit && editInternalNotes.trim() !== (selectedLead.internalNotes || '').trim()) {
        await updateSchoolLeadInternalNotes(selectedLead.leadId, editInternalNotes.trim(), currentUser);
      }
      closeLead();
    } catch (err: any) {
      setSaveError(err.message || 'Could not save. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const toggleSelected = (leadId: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(leadId)) next.delete(leadId);
      else next.add(leadId);
      return next;
    });
  };

  const handleOpenAssignPicker = () => {
    setAssignAgentId('');
    setAssignError(null);
    setShowAssignPicker(true);
  };

  const handleConfirmAssign = async (unassign: boolean) => {
    if (selectedIds.size === 0) return;
    setIsAssigning(true);
    setAssignError(null);
    try {
      if (unassign) {
        await assignSchoolLeads(Array.from(selectedIds), null, currentUser);
      } else {
        const agent = agents.find(a => a.agentId === assignAgentId);
        if (!agent) {
          setAssignError('Please pick a partner.');
          setIsAssigning(false);
          return;
        }
        await assignSchoolLeads(Array.from(selectedIds), { agentId: agent.agentId, agentName: agent.name }, currentUser);
      }
      setShowAssignPicker(false);
      setSelectMode(false);
      setSelectedIds(new Set());
    } catch (err: any) {
      setAssignError(err.message || 'Could not save. Please try again.');
    } finally {
      setIsAssigning(false);
    }
  };

  const handleImport = async () => {
    setIsImporting(true);
    setImportMessage(null);
    try {
      const result = await importSchoolLeads(currentUser);
      setImportMessage(`Added ${result.added} new school(s). ${result.alreadyPresent} already existed and were left untouched.`);
    } catch (err: any) {
      setImportMessage(`Import failed: ${err.message || 'please try again.'}`);
    } finally {
      setIsImporting(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setRegionFilter('ALL');
    setTypeFilter('ALL');
    setStateFilter('ALL');
    setDistrictFilter('ALL');
    setContactFilter('ALL');
    setInterestFilter('ALL');
  };

  return (
    <div className="space-y-5">
      {/* Premium header - compact */}
      <div className="relative overflow-hidden rounded-lg bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 border border-slate-800 shadow-md p-2.5">
        <div className="absolute -right-10 -top-10 w-32 h-32 rounded-full bg-amber-500/10 blur-2xl" />
        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-6.5 h-6.5 rounded-md bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-sm shrink-0">
              <Target className="w-3.5 h-3.5 text-slate-950" />
            </div>
            <h1 className="text-white font-bold text-xs tracking-tight">
              School Database <span className="text-slate-400 font-medium">· JNV &amp; KV Outreach Tracker</span>
            </h1>
          </div>

          {canImport && (
            <div className="flex flex-col items-start sm:items-end gap-1">
              <button
                type="button"
                onClick={handleImport}
                disabled={isImporting}
                title="Safely adds any new schools from the starter data - never overwrites a school you've already updated"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[10.5px] font-bold transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isImporting ? 'animate-spin' : ''}`} />
                {isImporting ? 'Importing...' : 'Import / Sync'}
              </button>
              {importMessage && <p className="text-[10px] text-amber-300 max-w-xs text-right">{importMessage}</p>}
            </div>
          )}
        </div>

        {/* Stat tiles */}
        <div className="relative grid grid-cols-4 gap-1.5 mt-2">
          {[
            { label: 'Total', value: stats.total, color: 'from-slate-700 to-slate-800', text: 'text-white' },
            { label: 'Contacted', value: stats.contacted, color: 'from-emerald-600 to-emerald-700', text: 'text-white' },
            { label: 'Interested', value: stats.interested, color: 'from-amber-500 to-amber-600', text: 'text-slate-950' },
            { label: 'Not Contacted', value: stats.notContacted, color: 'from-slate-600 to-slate-700', text: 'text-white' }
          ].map(tile => (
            <div key={tile.label} className={`bg-gradient-to-br ${tile.color} rounded-md px-2 py-1 shadow-sm flex items-center justify-between gap-1`}>
              <span className={`text-[9px] font-bold uppercase tracking-wide opacity-80 ${tile.text}`}>{tile.label}</span>
              <span className={`text-sm font-extrabold ${tile.text}`}>{tile.value}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-[160px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search school, principal, agent..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="shrink-0 px-3 py-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 text-xs font-semibold transition-colors"
          >
            Reset
          </button>
          {canAssign && (
            <button
              type="button"
              onClick={() => {
                setSelectMode(m => !m);
                setSelectedIds(new Set());
              }}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors ${
                selectMode ? 'bg-indigo-600 text-white' : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {selectMode ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
              {selectMode ? 'Selecting' : 'Select Schools'}
            </button>
          )}
        </div>

        {selectMode && (
          <div className="flex flex-wrap items-center gap-2 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2">
            <span className="text-xs font-bold text-indigo-800">{selectedIds.size} selected</span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set(filteredLeads.map(l => l.leadId)))}
              className="text-[11px] font-semibold text-indigo-700 hover:underline"
            >
              Select all {filteredLeads.length} shown
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-[11px] font-semibold text-indigo-700 hover:underline"
            >
              Clear
            </button>
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={handleOpenAssignPicker}
                disabled={selectedIds.size === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold disabled:opacity-40 transition-colors"
              >
                <Users className="w-3.5 h-3.5" />
                Assign to Partner
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {/* Type toggle */}
          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-xs font-bold">
            {(['ALL', 'JNV', 'KV'] as const).map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 transition-colors ${
                  typeFilter === t ? 'bg-amber-500 text-slate-950' : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {t === 'ALL' ? 'All Types' : t}
              </button>
            ))}
          </div>

          <SelectChip label="Region" value={regionFilter} onChange={setRegionFilter} options={regions} />
          <SelectChip label="State" value={stateFilter} onChange={setStateFilter} options={states} />
          <SelectChip label="District" value={districtFilter} onChange={setDistrictFilter} options={districts} />

          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-xs font-bold">
            {(['ALL', 'NOT_CONTACTED', 'CONTACTED'] as const).map(c => (
              <button
                key={c}
                type="button"
                onClick={() => setContactFilter(c)}
                className={`px-3 py-1.5 transition-colors ${
                  contactFilter === c ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {c === 'ALL' ? 'Any Contact' : CONTACT_LABEL[c]}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-xs font-bold">
            {(['ALL', 'INTERESTED', 'NOT_INTERESTED', 'UNKNOWN'] as const).map(i => (
              <button
                key={i}
                type="button"
                onClick={() => setInterestFilter(i)}
                className={`px-3 py-1.5 transition-colors ${
                  interestFilter === i ? 'bg-sky-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {i === 'ALL' ? 'Any Interest' : INTEREST_LABEL[i]}
              </button>
            ))}
          </div>
        </div>

        <p className="text-[11px] text-slate-400 font-medium">
          Showing {filteredLeads.length} of {leads.length} schools
        </p>
      </div>

      {/* Card grid */}
      {loading ? (
        <div className="text-center py-16 text-slate-400 text-sm">Loading School Database...</div>
      ) : leads.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-xl border border-dashed border-slate-300">
          <Target className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-slate-500 text-sm font-semibold">No schools in the database yet.</p>
          {canImport && (
            <p className="text-slate-400 text-xs mt-1">Click "Import / Sync Starter Data" above to load the starter list.</p>
          )}
        </div>
      ) : filteredLeads.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-xl border border-dashed border-slate-300">
          <p className="text-slate-500 text-sm font-semibold">No schools match these filters.</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs table-fixed">
              <colgroup>
                {selectMode && <col className="w-9" />}
                <col style={{ width: '26%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '12%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '12%' }} />
                <col style={{ width: '14%' }} />
              </colgroup>
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  {selectMode && <th className="px-3 py-2.5" />}
                  <th className="text-left px-3 py-2.5 font-bold text-slate-500 uppercase tracking-wide text-[10px]">School</th>
                  <th className="text-left px-3 py-2.5 font-bold text-slate-500 uppercase tracking-wide text-[10px]">Type</th>
                  <th className="text-left px-3 py-2.5 font-bold text-slate-500 uppercase tracking-wide text-[10px]">Region</th>
                  <th className="text-left px-3 py-2.5 font-bold text-slate-500 uppercase tracking-wide text-[10px]">Contacted</th>
                  <th className="text-left px-3 py-2.5 font-bold text-slate-500 uppercase tracking-wide text-[10px]">Interested</th>
                  <th className="text-left px-3 py-2.5 font-bold text-slate-500 uppercase tracking-wide text-[10px]">Follow-up</th>
                  <th className="text-left px-3 py-2.5 font-bold text-slate-500 uppercase tracking-wide text-[10px]">Agent / Partner</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeads.map(lead => {
                  const isJnv = lead.schoolType === 'JNV';
                  const selected = selectedIds.has(lead.leadId);
                  return (
                    <tr
                      key={lead.leadId}
                      onClick={() => (selectMode ? toggleSelected(lead.leadId) : openLead(lead))}
                      className={`cursor-pointer transition-colors ${selected ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
                    >
                      {selectMode && (
                        <td className="px-3 py-2.5">
                          <span
                            className={`w-4.5 h-4.5 rounded-full border flex items-center justify-center shrink-0 ${
                              selected ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-300'
                            }`}
                          >
                            {selected && <CheckSquare className="w-3 h-3" />}
                          </span>
                        </td>
                      )}
                      <td className="px-3 py-2.5 max-w-[260px]">
                        <div className="font-bold text-slate-900 leading-snug break-words">{lead.schoolName}</div>
                        <div className="text-[10.5px] text-slate-400 font-medium truncate">
                          {lead.state}
                          {lead.district ? `, ${lead.district}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wide ring-1 ${
                            isJnv
                              ? 'bg-gradient-to-r from-sky-50 to-sky-100 text-sky-700 ring-sky-200'
                              : 'bg-gradient-to-r from-purple-50 to-purple-100 text-purple-700 ring-purple-200'
                          }`}
                        >
                          {lead.schoolType}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-500">
                          <MapPin className="w-3 h-3 text-slate-400" /> {lead.region}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-full ring-1 whitespace-nowrap ${
                            lead.contactStatus === 'CONTACTED'
                              ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                              : 'bg-slate-50 text-slate-500 ring-slate-200'
                          }`}
                        >
                          {lead.contactStatus === 'CONTACTED' ? (
                            <PhoneCall className="w-2.5 h-2.5" />
                          ) : (
                            <PhoneOff className="w-2.5 h-2.5" />
                          )}
                          {CONTACT_LABEL[lead.contactStatus]}
                        </span>
                        {lead.contactedDate && (
                          <div className="text-[10px] text-slate-400 font-medium mt-1">
                            {new Date(lead.contactedDate + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-full ring-1 whitespace-nowrap ${
                            lead.interestStatus === 'INTERESTED'
                              ? 'bg-amber-50 text-amber-800 ring-amber-200'
                              : lead.interestStatus === 'NOT_INTERESTED'
                              ? 'bg-rose-50 text-rose-700 ring-rose-200'
                              : 'bg-slate-50 text-slate-500 ring-slate-200'
                          }`}
                        >
                          {lead.interestStatus === 'INTERESTED' ? (
                            <ThumbsUp className="w-2.5 h-2.5" />
                          ) : lead.interestStatus === 'NOT_INTERESTED' ? (
                            <ThumbsDown className="w-2.5 h-2.5" />
                          ) : (
                            <HelpCircle className="w-2.5 h-2.5" />
                          )}
                          {INTEREST_LABEL[lead.interestStatus]}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        {lead.followUpDate ? (
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-full ring-1 whitespace-nowrap ${
                              lead.followUpDate < new Date().toISOString().slice(0, 10)
                                ? 'bg-rose-50 text-rose-700 ring-rose-200'
                                : 'bg-sky-50 text-sky-700 ring-sky-200'
                            }`}
                          >
                            <Calendar className="w-2.5 h-2.5" />
                            {new Date(lead.followUpDate + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </span>
                        ) : (
                          <span className="text-slate-300 text-[10.5px] font-medium">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {lead.agentName && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-full bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 whitespace-nowrap">
                              <UserCheck className="w-2.5 h-2.5" /> {lead.agentName}
                            </span>
                          )}
                          {lead.assignedAgentName && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-full bg-gradient-to-r from-violet-600 to-violet-700 text-white shadow-sm whitespace-nowrap">
                              <Users className="w-2.5 h-2.5" /> {lead.assignedAgentName}
                            </span>
                          )}
                          {!lead.agentName && !lead.assignedAgentName && (
                            <span className="text-slate-300 text-[10.5px] font-medium">—</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Assign-to-Partner picker */}
      {showAssignPicker && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">Assign {selectedIds.size} school(s)</h3>
              <button type="button" onClick={() => setShowAssignPicker(false)} className="text-slate-400 hover:text-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              The chosen partner will see only these {selectedIds.size} schools in their own portal, and can fill in
              Contacted / Interested / Notes / Agent Name on them.
            </p>
            <div>
              <label className="block text-slate-600 font-bold text-xs mb-1.5">Partner</label>
              <select
                value={assignAgentId}
                onChange={(e) => setAssignAgentId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="">Select a partner...</option>
                {agents.map(a => (
                  <option key={a.agentId} value={a.agentId}>
                    {a.name} {a.agentCode ? `(${a.agentCode})` : ''}
                  </option>
                ))}
              </select>
            </div>
            {assignError && <p className="text-rose-600 text-xs font-semibold">{assignError}</p>}
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleConfirmAssign(true)}
                disabled={isAssigning}
                className="text-[11px] font-bold text-rose-600 hover:underline disabled:opacity-40"
              >
                Unassign instead
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAssignPicker(false)}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold text-xs hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmAssign(false)}
                  disabled={isAssigning || !assignAgentId}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs disabled:opacity-40 transition-colors"
                >
                  {isAssigning ? 'Saving...' : 'Assign'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit modal */}
      {selectedLead && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-gradient-to-br from-slate-900 to-slate-800 px-5 py-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span
                  className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded uppercase mb-1 ${
                    selectedLead.schoolType === 'JNV' ? 'bg-sky-500/20 text-sky-300' : 'bg-purple-500/20 text-purple-300'
                  }`}
                >
                  {selectedLead.schoolType}
                </span>
                <h3 className="text-white font-bold text-sm leading-snug break-words">{selectedLead.schoolName}</h3>
                <p className="text-slate-400 text-[11px] mt-0.5">
                  {selectedLead.region} · {selectedLead.state}
                  {selectedLead.district ? ` · ${selectedLead.district}` : ''}
                </p>
                {selectedLead.assignedAgentName && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 mt-1.5">
                    <Users className="w-2.5 h-2.5" /> Shared with {selectedLead.assignedAgentName}
                  </span>
                )}
              </div>
              <button type="button" onClick={closeLead} className="text-slate-400 hover:text-white shrink-0">
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs max-h-[70vh] overflow-y-auto">
              {(selectedLead.principalName || selectedLead.contactNumber || selectedLead.email) && (
                <div className="bg-slate-50 rounded-lg border border-slate-200 p-3 space-y-1.5">
                  {selectedLead.principalName && (
                    <div className="flex items-center gap-1.5 text-slate-700">
                      <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-semibold">{selectedLead.principalName}</span>
                    </div>
                  )}
                  {selectedLead.contactNumber && (
                    <div className="flex items-center gap-1.5 text-slate-700">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-mono">{selectedLead.contactNumber}</span>
                    </div>
                  )}
                  {selectedLead.email && (
                    <div className="flex items-center gap-1.5 text-slate-700 break-all">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{selectedLead.email}</span>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-slate-600 font-bold mb-1.5">Contacted?</label>
                <div className="grid grid-cols-2 gap-2">
                  <ToggleButton
                    active={editContactStatus === 'NOT_CONTACTED'}
                    onClick={() => setEditContactStatus('NOT_CONTACTED')}
                    icon={<PhoneOff className="w-3.5 h-3.5" />}
                    label="Not Contacted"
                    activeClass="bg-slate-700 text-white border-slate-700"
                    disabled={!canEdit}
                  />
                  <ToggleButton
                    active={editContactStatus === 'CONTACTED'}
                    onClick={() => setEditContactStatus('CONTACTED')}
                    icon={<PhoneCall className="w-3.5 h-3.5" />}
                    label="Contacted"
                    activeClass="bg-emerald-600 text-white border-emerald-600"
                    disabled={!canEdit}
                  />
                </div>
                <div className="mt-2">
                  <label className="block text-slate-500 font-semibold text-[10.5px] mb-1">Date Contacted</label>
                  <input
                    type="date"
                    value={editContactedDate}
                    onChange={(e) => setEditContactedDate(e.target.value)}
                    disabled={!canEdit}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-medium disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 font-bold mb-1.5">Interested?</label>
                <div className="grid grid-cols-3 gap-2">
                  <ToggleButton
                    active={editInterestStatus === 'UNKNOWN'}
                    onClick={() => setEditInterestStatus('UNKNOWN')}
                    icon={<HelpCircle className="w-3.5 h-3.5" />}
                    label="Unknown"
                    activeClass="bg-slate-500 text-white border-slate-500"
                    disabled={!canEdit}
                  />
                  <ToggleButton
                    active={editInterestStatus === 'INTERESTED'}
                    onClick={() => setEditInterestStatus('INTERESTED')}
                    icon={<ThumbsUp className="w-3.5 h-3.5" />}
                    label="Yes"
                    activeClass="bg-amber-500 text-slate-950 border-amber-500"
                    disabled={!canEdit}
                  />
                  <ToggleButton
                    active={editInterestStatus === 'NOT_INTERESTED'}
                    onClick={() => setEditInterestStatus('NOT_INTERESTED')}
                    icon={<ThumbsDown className="w-3.5 h-3.5" />}
                    label="No"
                    activeClass="bg-rose-600 text-white border-rose-600"
                    disabled={!canEdit}
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 font-bold mb-1.5 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-slate-400" /> Agent Name
                </label>
                <input
                  type="text"
                  value={editAgentName}
                  onChange={(e) => setEditAgentName(e.target.value)}
                  disabled={!canEdit}
                  placeholder="Who's working this lead?"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-medium disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-bold mb-1.5 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" /> Follow-up Date
                </label>
                <input
                  type="date"
                  value={editFollowUpDate}
                  onChange={(e) => setEditFollowUpDate(e.target.value)}
                  disabled={!canEdit}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-medium disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                {editFollowUpDate && (
                  <a
                    href={buildGoogleCalendarUrl({
                      title: `Follow up: ${selectedLead.schoolName}`,
                      date: editFollowUpDate,
                      details: `Follow-up call for ${selectedLead.schoolName} (${selectedLead.schoolType}, ${selectedLead.region}).`,
                      location: `${selectedLead.state}${selectedLead.district ? `, ${selectedLead.district}` : ''}`
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 via-blue-600 to-blue-700 text-white text-xs font-bold shadow-md shadow-blue-500/25 ring-1 ring-blue-700/20 hover:shadow-lg hover:shadow-blue-500/35 hover:-translate-y-0.5 transition-all duration-200"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Add to Google Calendar
                    <ExternalLink className="w-3 h-3 opacity-70" />
                  </a>
                )}
              </div>

              <div>
                <label className="block text-slate-600 font-bold mb-1.5 flex items-center gap-1.5">
                  <StickyNote className="w-3.5 h-3.5 text-slate-400" /> Additional Notes
                </label>
                <textarea
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  disabled={!canEdit}
                  rows={3}
                  placeholder="Call notes, best time to reach, follow-up date..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-medium resize-none disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>

              {canEdit && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <label className="block text-slate-600 font-bold mb-1.5 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-slate-400" /> Internal Notes
                    <span className="text-[10px] font-semibold text-slate-400 normal-case">(Admin only - never shown to the partner)</span>
                  </label>
                  <textarea
                    value={editInternalNotes}
                    onChange={(e) => setEditInternalNotes(e.target.value)}
                    rows={2}
                    placeholder="Private notes only you can see..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-medium resize-none focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
              )}

              {saveError && <p className="text-rose-600 font-semibold">{saveError}</p>}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={closeLead}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold hover:bg-white transition-colors"
              >
                Cancel
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold shadow-sm disabled:opacity-50 transition-colors"
                >
                  {isSaving ? 'Saving...' : 'Save'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const SelectChip: React.FC<{ label: string; value: string; onChange: (v: string) => void; options: string[] }> = ({
  label,
  value,
  onChange,
  options
}) => (
  <div className="relative">
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="appearance-none pl-3 pr-7 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 cursor-pointer focus:outline-none focus:ring-1 focus:ring-amber-500"
    >
      <option value="ALL">All {label}s</option>
      {options.map(opt => (
        <option key={opt} value={opt}>
          {opt}
        </option>
      ))}
    </select>
    <ChevronDown className="w-3 h-3 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
  </div>
);

const ToggleButton: React.FC<{
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  activeClass: string;
  disabled?: boolean;
}> = ({ active, onClick, icon, label, activeClass, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg border text-[11px] font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
      active ? activeClass : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
    }`}
  >
    {icon}
    {label}
  </button>
);
