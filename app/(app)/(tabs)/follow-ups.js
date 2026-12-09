import React from 'react';
import { FollowupBoard } from '../../../src/views/FollowupBoard';
import { useSession } from '../../../src/lib/session';

export default function FollowupsTab() {
  const { user } = useSession();
  return <FollowupBoard large title={user.role === 'telecaller' ? 'My follow-ups' : 'Follow-ups'} />;
}
