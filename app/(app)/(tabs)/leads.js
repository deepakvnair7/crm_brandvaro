import React from 'react';
import { LeadBrowser } from '../../../src/views/LeadBrowser';
import { useSession } from '../../../src/lib/session';

export default function LeadsTab() {
  const { user } = useSession();
  // Telecallers start on the leads that need them most; everyone else sees the newest first.
  const initial = user.role === 'telecaller' ? { open: '1', sort: 'newest' } : { sort: 'newest' };
  return <LeadBrowser large title={user.role === 'telecaller' ? 'My leads' : 'Lead inbox'} initial={initial} />;
}
